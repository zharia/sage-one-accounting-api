# MCP controlled mutations (M009-S04)

> **Status:** implemented in `@bytemoney/sage-one-accounting-mcp` (M009-S04).
> **Evidence level: `fixture-verified`** — every mutation below is backed by a
> captured contract fixture and its Sage help page (access date recorded).
> **`live-verified` = 0** — live verification is gated behind M008/WP008.4 and
> must never be inferred from this document.

This document is the mutation documentation required by
`milestones/sprints/M009-S04-controlled-mutations.md`. It defines the shipped
mutation set, the prepare → validate → authorize → commit → verify lifecycle,
the operation state machine, integrity and authorization rules, recovery from
ambiguous outcomes, retention, and what is deliberately excluded. The
read-only catalogue is [`capabilities.md`](capabilities.md); the shared
identity/authorization model is [`security.md`](security.md).

## Selection and exclusions

| Shipped tool | SDK operation | Route | Evidence |
|---|---|---|---|
| `customers.prepare_update` | `client.customers.save(input)` (`CustomersService.save`) | `POST /Customer/Save` | fixture-verified — `contracts/fixtures/Customer/POST-Customer-Save.json`; help page [POST Customer/Save](https://accounting.sageone.co.za/api/2.0.0/Help/Api/POST-Customer-Save) ("Saves the specified Customer."), accessed 2026-12-04 |
| `customers.commit_update` | same — the single commit call | `POST /Customer/Save` | same as above |
| `operations.get` | read-only `client.customers.get(id)` for re-verification | `GET /Customer/Get/{id}` | fixture-verified — `contracts/fixtures/Customer/GET-Customer-Get-id.json` |

**Why these and not the S03 pre-registered names** (the four reserved names
were removed from the permission registry in S04 with these reasons):

| Removed name | Reason |
|---|---|
| `customers.prepare_create` / `customers.commit_create` | Create-on-absent-`ID` is **undocumented**: the help page and the captured fixture never state what an absent/zero `ID` does (the sample request includes `ID`), and no fixture captures that behaviour. Undocumented means undocumented — not exposed. |
| `invoices.prepare_draft` / `invoices.commit_draft` | No documented invoice "draft" status exists in the API 2.0.0 help pages, and invoice submission is out of scope by default for M009 (milestone spec §7.2). Live evidence is pending WP008.4. |

Every future mutation follows the same bar: confirmed in the Sage help docs
(URL + access date), captured as a fixture, registered with `scope: "write"`,
documented here, and reachable only through this lifecycle.

## Field scope (`customers.prepare_update`)

The input is a **curated, strict subset of the SDK's own
`CustomerSaveRequestSchema`** — picked straight from it, so field names and
types are the Sage wire contract by construction (a compile-time assertion in
`tests/unit/mutation-schemas.test.ts` keeps the pick a subset of
`CustomerSaveRequest`).

- **`ID` is required** (positive integer): this capability only *updates* an
  existing customer; it never creates. `Name` is required because the SDK's
  request schema requires it.
- **In scope:** `Name`, `ContactName`, `Telephone`, `Fax`, `Mobile`, `Email`,
  `WebAddress`, `Active`, `PostalAddress01–05`, `DeliveryAddress01–05`.
- **Out of scope:** monetary fields (`CreditLimit`, discounts), tax fields
  (`TaxReference`, `DefaultTaxTypeId`, `SubjectToDRCVat`), system/read-only
  fields (`Balance`, `Created`, `Modified`, `HasActivity`, `IsObfuscated`),
  category/sales-representative objects, and every other `Customer/Save`
  field.
- The schema is **strict**: unknown fields — money, tax, system fields, or
  smuggled `scopes`/`companyId`/`operationId`/`confirm` arguments — fail MCP
  input validation before any handler runs.
- Field names are Sage's **PascalCase wire names on purpose**: the payload is
  sent verbatim (no camelCase conversion that could silently alter a value),
  never rounded, defaulted or reformatted.

## Lifecycle: prepare → validate → authorize → commit → verify

```text
customers.prepare_update          customers.commit_update           operations.get
────────────────────────         ───────────────────────           ─────────────
parse payload (strict)           read { operationId } only         read { operationId } only
load current state (GET)         1 expiry check                    status + recovery
store `prepared` record          2 binding (principal/tenant/company)
  bound to trusted context       3 operation-type match
round-trip re-validate           4 payload hash integrity
preview → `validated`            5 state must be `validated`
return preview + operation ref   claim: validated→authorized→committing (synchronous)
                                 ONE `POST /Customer/Save` — never retried
                                 4xx/definite → `failed`
                                 ambiguous     → `outcome_unknown`
                                 read-back verification (GET)
                                 → `succeeded` (+ verified/diverged/inconclusive)
```

1. **Prepare** (`customers.prepare_update`, write scope) validates the payload
   against the strict schema, performs one read-only GET to build a
   human-readable **from/to preview**, stores a `prepared` operation record
   bound to the trusted principal/tenant/company, round-trip-validates the
   stored payload against its canonical hash, transitions to `validated`, and
   returns the preview plus a machine-readable operation reference. Nothing is
   written to Sage.
2. **Authorize** happens server-side inside `customers.commit_update`, never
   from tool arguments: the record must belong to the *current* trusted
   principal, tenant and company, must be of the operation type this tool
   commits, must still match its payload hash, and must be unexpired.
3. **Commit** claims the record synchronously
   (`validated → authorized → committing`) *before* the single
   `client.customers.save(...)` call — a second concurrent commit observes
   `committing` and is refused. Exactly one upstream attempt is ever made.
4. **Verify** (post-commit) re-reads the entity with a read-only GET and
   compares every submitted field: `verified`, `diverged` (reported, never
   retried) or `inconclusive`/`contradicted` (see recovery).

### State machine

| From | Allowed transitions |
|---|---|
| `prepared` | `validated`, `expired`, `failed` |
| `validated` | `authorized`, `expired`, `failed` |
| `authorized` | `committing` |
| `committing` | `succeeded`, `failed`, `outcome_unknown` |
| `outcome_unknown` | `succeeded` (read-only re-verification only — **never** back to `committing`) |
| `succeeded` / `failed` / `expired` | none — terminal; this is the local replay barrier |

Rules:

- **Expiry** (`expiresAt`, default 15 minutes, `operationTtlMs`) applies only
  to `prepared`/`validated`. Once claimed, the approval window no longer
  applies — the mutation is already being attempted.
- Every transition is a pure function of one explicit table
  (`src/mutations/state-machine.ts`); an unlisted pair is refused with
  `OPERATION_CONFLICT`.
- **Commit classification:** a Sage error carrying a 4xx status (or a
  clearly pre-send refusal — validation/auth/not-found/rate-limit/conflict)
  is a definitive rejection → `failed`. Timeouts, network drops, 5xx,
  unparseable responses and anything unknown → `outcome_unknown`. This
  classification is deliberately conservative: an uncertain outcome is
  reconciled, never replayed (repository hard rule: no automatic retries of
  financial mutations).

### Operation reference (returned by every mutation tool)

`{ operationId, operationType, state, payloadHash, createdAt, expiresAt,
binding: { principalId, tenantId, companyId }, targetId?, verification?,
failure? }` — identity, state, integrity hash and binding, but **never the
payload itself** (payload data appears only inside the prepare preview).

## Integrity, binding and authorization

- **Payload integrity:** the stored payload is hashed with SHA-256 over
  canonical JSON (recursively key-sorted, `JSON.stringify` value semantics —
  the hash covers exactly the bytes that would go on the wire, so hashing
  never rounds or reformats a value). Commit and re-verification recompute the
  hash; a mismatch fails the record with `OPERATION_INTEGRITY_ERROR` and
  nothing is sent upstream.
- **Binding:** principal/tenant/company are copied from the server-resolved
  `SecurityContext` at prepare time. Commit and `operations.get` re-check them
  against the *current* context; a mismatch is `AUTHORIZATION_ERROR`
  (`operation_binding`). Tool arguments carry only the operation id — never a
  company, scope or payload.
- **Scope:** `customers.prepare_update` and `customers.commit_update`
  require `write`; `operations.get` is `read` (it only ever issues read-only
  requests). Read-scoped contexts can check status but can neither prepare
  nor commit.
- **Annotations:** prepare `{ readOnlyHint: false, destructiveHint: false,
  idempotentHint: false }`; commit `{ readOnlyHint: false, destructiveHint:
  true, idempotentHint: false }`; `operations.get` read-only.

## Recovery from `outcome_unknown`

`operations.get` (read scope) is the only recovery path and is
**verify-without-retry**: it reads the record and, when the outcome is
unknown, issues read-only GETs — the mutation is never repeated.

| Situation | `recovery.action` | What happens |
|---|---|---|
| Unknown outcome **with** a known entity id | `reverified` | A fresh GET that confirms the entity resolves the record to `succeeded`; a definitive not-found or failed read leaves it `outcome_unknown` with `manual_reconciliation` guidance |
| Unknown outcome **without** an entity id (response lost before the id was known) | `manual_reconciliation` | Nothing can be polled safely: check Sage directly (e.g. `customers.list`), then prepare a new operation if needed |
| Approval window elapsed | `expired` | Nothing was sent to Sage; prepare a new operation and review it again |
| Finished normally | `none` | Status only |

The `OUTCOME_UNKNOWN` error message instructs the operator to call
`operations.get` or reconcile manually in Sage — **never** to re-run the
commit. If a commit request itself times out at the MCP layer (the guard's
30 s invocation bound), the same rule applies: check `operations.get`, do not
retry.

## Operation retention (deployment model)

Records live in an **in-memory store, one per server process** — the local
single-operator stdio deployment (`security.md`). Consequences, documented
honestly:

- Replay stays impossible across restarts: operation ids are server UUIDs,
  and a commit for an id the process no longer holds answers
  `OPERATION_NOT_FOUND` — a stale reference can never re-enter `committing`.
- An in-flight or `outcome_unknown` record does **not** survive a restart:
  after an unclean exit the operator must reconcile in Sage before preparing
  anything new.
- The store caps at 1 000 records; terminal and already-expired records are
  evicted oldest-first. `outcome_unknown` records are **never** evicted —
  a full store of them refuses new operations (`store_full`) rather than
  dropping something an operator may still need to reconcile.
- A **durable operation store** is deferred to M009-S05 (remote mode) —
  tracked in `milestones/technical-debt.md`.

## Error codes (additions to `capabilities.md`)

| Code | Raised when | Retryable |
|---|---|---|
| `OPERATION_NOT_FOUND` | operation id unknown to this process (never prepared here, evicted, or lost to a restart) | no |
| `OPERATION_EXPIRED` | approval window elapsed before the commit claimed the record (nothing was sent) | no |
| `OPERATION_CONFLICT` | state conflict: replay of a terminal record, concurrent commit, invalid transition, store full | no |
| `OPERATION_INTEGRITY_ERROR` | stored payload failed hash verification (tampering/corruption; nothing was sent) | no |
| `OUTCOME_UNKNOWN` | upstream response lost or ambiguous — the change may or may not have been applied; reconcile via `operations.get`, never by re-committing | no |

All five are `retryable: false` on purpose: a financial mutation is never
retried automatically.

## Audit

State-transition events carry `operationId`, `operationState` and
`operationType` alongside the fixed event keys — and, like every audit event,
**never the payload**. Transitions share the invocation's `correlationId`
with the guard's tool event, so one commit is reconstructable from the audit
trail: guard event plus `prepared`, `validated`, `authorized`, `committing`,
`succeeded`/`failed`/`outcome_unknown`. New reasons: `operation_binding_mismatch`,
`operation_integrity_mismatch`, `operation_expired`, `outcome_unknown`.

## Verification coverage

- Unit: state-machine table closure + 500 seeded transition pairs, canonical
  hash determinism/value fidelity/tamper evidence, schema subset proof +
  strictness, mutation-client type assertion, store eviction semantics.
- Integration (`mutation-lifecycle`): prepare → commit → verify happy path
  (one save, verbatim payload, full audit chain), diverged read-back, status
  reads, `NOT_CONFIGURED` fail-closed, protocol end-to-end with correlationId
  sharing.
- Security (`mutation-adversarial`): replay, stale id, concurrent second
  commit (gated save — one save total), payload substitution via extra commit
  arguments, tampered store record, cross-company commit, read-scope denials,
  approval-window expiry, lost response → `OUTCOME_UNKNOWN` with exactly one
  upstream attempt, definitive rejection → `failed`, contradicted write
  resolved by read-only re-verification, audit payload hygiene.
- Evidence for all operations remains `fixture-verified`; live verification is
  pending WP008.4.
