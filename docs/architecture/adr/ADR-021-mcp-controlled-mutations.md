# ADR-021: MCP controlled mutations — prepare/commit lifecycle, server-side authorization and no-blind-retry

- **Status:** accepted
- **Date:** 2026-12-04
- **Milestone:** M009-S04

## Context

M009-S02 shipped a read-only capability catalogue and M009-S03 wrapped every
registration in a fail-closed capability guard (`ADR-020`). The milestone's
purpose, however, includes letting an authorized operator *change* accounting
state — starting with customer updates — without the model ever being able to
fire financial mutations speculatively. Sage's `POST /Customer/Save`
(`CustomersService.save`, fixture `contracts/fixtures/Customer/POST-Customer-Save.json`,
help page accessed 2026-12-04) is an ordinary non-idempotent write: a lost
response does not say whether the save applied, and re-sending it can double
apply or resurrect stale data. Repository hard rule: **no automatic retries of
financial mutations**; evidence language stays `fixture-verified` until
WP008.4.

## Problem

How does an MCP tool surface expose exactly one documented mutation with:

1. an explicit human/model review step before anything is written;
2. authorization that cannot be supplied (or forged) through tool arguments;
3. integrity protection against a payload substituted between review and
   commit;
4. a response to an ambiguous upstream outcome that is *never* a blind retry;
5. audit evidence of every state change without leaking payload data?

## Options considered

1. **Direct `customers.save` tool.** One tool, payload in, result out.
   Rejected: no review step, no replay barrier, arguments become the
   authorization surface, and a timeout invites the model to call again —
   exactly the blind-retry hazard the rules ban.
2. **Two-tool prepare/commit with a client-held token.** The client echoes a
   signed token back at commit. Rejected: the token travels through the
   (untrusted) model, so integrity/binding checks would depend on material
   the attacker can observe or replay; server-side state must be the source
   of truth.
3. **Prepare/commit with a server-side operation record (chosen).** Prepare
   validates, previews (one read-only GET), stores a `prepared` record bound
   to the trusted security context, and returns an operation reference.
   Commit re-checks the record server-side and performs the single save.
   Rejected variants inside this option: durable store (needs S05's
   deployment story), outbox/queue (would imply retry semantics).

## Decision

Ship three tools (13 total registered names):

| Tool | Scope | Role |
|---|---|---|
| `customers.prepare_update` | write | strict payload validation, read-only from/to preview, `prepared → validated` record, returns preview + operation reference |
| `customers.commit_update` | write | server-side re-authorization (expiry, principal/tenant/company binding, operation type, payload SHA-256 integrity, state), synchronous claim `validated → authorized → committing`, exactly **one** `client.customers.save(...)`, then read-only verification |
| `operations.get` | read | status and `outcome_unknown` recovery by **read-only re-verification only** |

State machine (closed table, `src/mutations/state-machine.ts`):
`prepared|validated → expired` before the claim; `committing → succeeded |
failed | outcome_unknown`; `outcome_unknown → succeeded` (verify only — never
back to `committing`); `succeeded | failed | expired` terminal = local replay
barrier.

Commit classification: 4xx / clearly pre-send rejections → `failed`;
timeout / network / 5xx / unparseable → `outcome_unknown`, never retried —
the operator reconciles via `operations.get` or Sage directly.

Payload = curated **strict** subset of the SDK's own
`CustomerSaveRequestSchema` (PascalCase wire names verbatim; `ID` required
positive so this capability only updates; money/tax/system fields excluded;
unknown fields rejected). Hash = SHA-256 over canonical JSON
(recursively key-sorted, `JSON.stringify` value semantics — hashing never
rounds or reformats a value).

Records live in an in-memory `OperationStore` per server (cap 1 000;
terminal/expired evicted oldest-first; `outcome_unknown` never evicted →
`store_full`). Unknown operation ids answer `OPERATION_NOT_FOUND`, so a
stale reference can never re-enter `committing` across restarts.

New error codes, all `retryable: false`: `OPERATION_NOT_FOUND`,
`OPERATION_EXPIRED`, `OPERATION_CONFLICT`, `OPERATION_INTEGRITY_ERROR`,
`OUTCOME_UNKNOWN`. Audit gains payload-free `operationId`/`operationState`/
`operationType` keys and reasons `operation_binding_mismatch`,
`operation_integrity_mismatch`, `operation_expired`, `outcome_unknown`;
transitions share the guard's `correlationId`.

## Rationale

- **Review before write** is structural: the only thing the model holds is
  an opaque operation id; the payload it approved is the payload hashed,
  stored and sent.
- **Authorization stays server-side** (ADR-020's principle extended):
  binding is copied from the trusted `SecurityContext` at prepare time and
  re-checked at commit — tool arguments cannot supply company, scope or
  payload (strict schemas reject extras before any handler runs).
- **Exactly-once-by-refusal** implements the no-retry rule as a state
  machine property rather than a convention: a terminal record refuses
  replay, `committing` refuses concurrency, `outcome_unknown` has no edge
  back to `committing`.
- **Conservative classification** prefers a false `outcome_unknown` (manual
  reconciliation) over a false `failed` (inviting a re-send).

## Consequences

- Every mutation is fixture-verified only; live verification pending
  WP008.4 — no behaviour is invented from undocumented Sage semantics
  (create-on-absent-ID and invoice draft were removed from the S03
  pre-registered names for exactly this reason).
- In-memory records do not survive a restart: after an unclean exit an
  `outcome_unknown` record must be reconciled in Sage; a durable store is
  deferred to M009-S05 (technical debt).
- The guard's 30 s invocation timeout does not abort the upstream request:
  a timed-out commit is treated as `outcome_unknown` on the next
  `operations.get`, never retried.
- Adding a new mutation means: confirm help page (URL + access date) →
  fixture → definition + strict schema → registry entry (`write`) → docs in
  `docs/mcp/mutations.md` → adversarial tests.

## Rejected alternatives

- Direct save tool (no lifecycle) — blind-retry and no-review hazards.
- Client-held token/HMAC — moves the integrity boundary into untrusted
  material.
- Automatic retry with idempotency key — Sage 2.0.0 documents no
  idempotency key; retrying is banned by repository rule regardless.
- Exposing the S03 pre-registered `customers.commit_create` /
  `invoices.commit_draft` names — behaviour undocumented (see
  `docs/mcp/mutations.md`, "Selection and exclusions").

## Status

accepted — 2026-12-04 (M009-S04).
