# MCP security model (M009-S03, extended M009-S04)

Status: **implemented** (local stdio mode only). Remote HTTP/Streamable
transport remains disabled until M009-S05; nothing here describes a hosted
multi-tenant deployment.

This document covers the server-enforced identity, authorization, tenant
isolation, credential handling, audit and request-limit model of
`@bytemoney/sage-one-accounting-mcp`. It is the security counterpart to
[`architecture.md`](architecture.md) (lifecycle, registration) and
[`capabilities.md`](capabilities.md) (tool/resource catalogue, error codes).

## Threat model

Deployment assumption: **local single-operator stdio process**. The host
process (and therefore its operator) is trusted; the model provider and any
tool caller are untrusted. `SecurityMode` currently admits exactly one value,
`"local-single-operator"` — there is no hosted mode to reason about yet.

| Attack | Mitigation | Test |
|---|---|---|
| Model forges a `companyId` tool argument to read another company | Company ID is never an input: Zod strict schemas reject unknown fields before the handler; company context comes only from the server-side security context | `tests/security/isolation.test.ts` — forged-argument cases never reach the SDK or guard |
| Cross-tenant/cross-company read via a mismatched client | Guard compares the client's bound `config.companyId` to the trusted context binding and the allowed-company list; mismatch → `AUTHORIZATION_ERROR` (`company_binding_mismatch`) | `tests/security/isolation.test.ts` — cross-pairing contexts and clients |
| Privilege escalation: read-scoped principal executes a mutation | `CAPABILITY_PERMISSIONS` registry is fail-closed; unregistered capability → `unknown_capability`, scope not in `context.scopes` → `scope_not_granted`. The mutation tools (`customers.prepare_update`, `customers.commit_update`) require `write`; `operations.get` is `read`. A prepared operation additionally re-checks its principal/tenant/company **binding** server-side at commit (`operation_binding`) | `tests/security/authorization-matrix.test.ts` (registry vs registration drift), `tests/security/mutation-adversarial.test.ts` (scope + binding denial, replay, payload substitution) |
| Missing/expired identity | `security` missing → `NOT_CONFIGURED`; `expiresAt` past the injected clock → `AUTHENTICATION_ERROR` (`ContextExpiredError`), both before any SDK call | `tests/security/context-resolution.test.ts` |
| Secret leakage through tool results, errors, logs or audit | `CredentialMaterial` has `#private` fields; `toJSON`/`toString` → `[REDACTED]`; every error message passes SDK `sanitizeErrorMessage` + bare `key=value` secret-pair redaction; audit events are payload-free; stderr sink wraps `RedactingLogger` | `tests/security/adversarial.test.ts` (secret-leakage sweep), `tests/security/credentials.test.ts`, `tests/security/audit.test.ts` |
| Resource flooding / huge responses | Sliding-window rate limiter (default 120 req/60 s → `RATE_LIMITED` with `retryAfterSeconds`), per-invocation timeout (30 s → `TIMEOUT`), output byte bound (1 000 000 → `OUTPUT_TOO_LARGE`) | `tests/security/limits.test.ts` |
| Two principals interleaving on one process | Each server instance owns one guard (limiter + deps); contexts resolve once at startup from trusted env — there is no per-session context yet (see debt TD-017) | `tests/security/isolation.test.ts` cross-context cases |

## Trusted context resolution

`resolveSecurityContext(config)` builds the `SecurityContext` before the SDK
client is constructed (`run-stdio.ts` order: security → client → audit sink).
The context carries:

- **principal** — `{ id, ... }`, from `SAGE_MCP_PRINCIPAL_ID` (default
  `local-operator`);
- **tenant** — `{ id }`, derived in local mode (single tenant);
- **binding** — `{ companyId, source }` where `source` is
  `server-environment` for env-resolved contexts; the *binding* is the
  authority for which company this process may touch;
- **allowedCompanyIds** — from `SAGE_COMPANY_ID` (required, positive
  integer; local mode binds exactly one company);
- **scopes** — `read`, `write`, or both (`SAGE_MCP_SCOPES`, comma-separated
  subset);
- **expiresAt** — optional (`SAGE_MCP_CONTEXT_TTL_SECONDS`, positive
  integer); when set the guard denies every capability with
  `AUTHENTICATION_ERROR` once `clock.now()` passes it.

A model-provided company ID is never an authorization source — it is not
even a valid input. Env-resolution problems are reported on stderr as
variable **names and rules only**; if no context resolves, the process
still starts but every capability denies `NOT_CONFIGURED`
(`security_context_missing`) — fail closed, never a degraded context.

## Authorization flow (capability guard)

`registerCapabilities` creates one guard per server;
`guard.runTool(op, run)` / `guard.readResource(uri, run)` wrap every
capability. Precheck order — first failure wins, each branch produces a safe
pre-sanitised payload:

1. **security context missing** → `NOT_CONFIGURED` (`security_context_missing`)
2. **context expired** → `AUTHENTICATION_ERROR` (`security_context_expired`)
3. **capability unregistered** → `AUTHORIZATION_ERROR` (`unknown_capability`)
4. **scope not granted** → `AUTHORIZATION_ERROR` (`permission_denied`)
5. **rate limited** → `RATE_LIMITED` (with `retryAfterSeconds`)
6. **client missing** → `NOT_CONFIGURED` (`client_missing`)
7. **company binding mismatch** (client `config.companyId` undefined,
   ≠ `context.binding.companyId`, or not in `allowedCompanyIds`) →
   `AUTHORIZATION_ERROR` (`company_binding_mismatch`)

Every attempt — allowed, denied or errored — emits exactly one audit event.

## Permission registry

`CAPABILITY_PERMISSIONS` (`src/security/permissions.ts`) is the single
source of truth: every registered tool and resource URI maps to a
`PermissionScope` (`read` | `write`). The M009-S04 controlled-mutation tools
(`customers.prepare_update`, `customers.commit_update`) are registered with
`scope: "write"` and are executable only for a write-scoped context;
`operations.get` is `read` (it only ever issues read-only requests). The four
S03 pre-registered names that had no documented Sage behaviour
(`customers.prepare_create`, `customers.commit_create`,
`invoices.prepare_draft`, `invoices.commit_draft`) were **removed** in S04 —
reasons in [`mutations.md`](mutations.md), "Selection and exclusions". The
authorization-matrix test fails if the registry and the actual registrations
drift apart.

Beyond scope, a prepared operation carries its own server-side authorization
(`mutations.md`): principal/tenant/company copied from the trusted context at
prepare time and re-checked at commit and status read — tool arguments supply
only the operation id, and the stored payload must still match its recorded
SHA-256 hash or the commit fails with `OPERATION_INTEGRITY_ERROR`.

## Credentials

- Resolution is server-side only (`CredentialProvider`, local env-backed
  implementation). No secret is returned to a tool caller by any code path.
- `CredentialMaterial` exposes the secret through exactly one method
  (`toClientAuth()`); fields are true `#private`, `toJSON`/`toString` render
  `[REDACTED]`, and no enumerable keys exist — spreading or serialising the
  object yields `{}`/`[REDACTED]`, never material.
- Never logged: the audit event schema has no payload field at all, and the
  stderr sink runs through `RedactingLogger`.

## Audit

One fixed 13-key, payload-free event per capability attempt:
`at, correlationId, mode, principalId, tenantId, companyId, capability,
kind, scope, outcome, reason, errorCode, durationMs`. `outcome` ∈
`allowed | denied | error`; IDs that could not be resolved render as
`"unresolved"` rather than being omitted. Sinks: `NOOP_AUDIT_SINK`,
`createLoggerAuditSink(logger)`, `createStderrAuditSink()` (redacting
stderr JSON lines — the stdio default). The sink is pluggable but there is
no durable store yet (debt TD-015).

Mutation state-transition events (M009-S04) add three optional keys —
`operationId`, `operationState`, `operationType` — and still carry **no
payload**: accounting values appear only in the prepare preview returned to
the caller, never in the audit trail. Transitions share the invocation's
`correlationId` with the guard's tool event. New reasons:
`operation_binding_mismatch`, `operation_integrity_mismatch`,
`operation_expired`, `outcome_unknown`.

## Request limits

`DEFAULT_REQUEST_LIMITS` (overridable via the `limits` server option):

| Limit | Default | On breach |
|---|---|---|
| `maxRequestsPerWindow` / `windowMs` | 120 / 60 000 ms (sliding window) | `RATE_LIMITED`, `retryable: true`, `retryAfterSeconds` |
| `invocationTimeoutMs` | 30 000 ms | `TIMEOUT` (bounds the guarded call; does not abort the upstream SDK request — TD-016) |
| `maxOutputBytes` | 1 000 000 | `OUTPUT_TOO_LARGE` (serialised-result bound) |

Rate limiting is per guard instance (per process) — TD-014.

## Remote-mode prohibition

Remote Streamable HTTP transport is **disabled** (M009-S05 pending). The
local model above must not be read as a hosted multi-tenant design: there
are no per-session contexts (TD-017), no network authentication layer, and
the single-operator assumption is load-bearing. Accepting remote connections
before S05's session, origin and auth work would invalidate this threat
model.

## Known limitations

- **MCP input-validation denials are not audited.** Zod rejects forged
  arguments before the guard runs, so no audit event is emitted for a
  request that never became a capability invocation (deliberate: the guard
  only observes attempted invocations).
- Audit sink is in-process only; no durable/forwarding store (TD-015).
- Rate limiter is per process, not per principal or per session (TD-014).
- Invocation timeout bounds the guarded call but does not abort the
  upstream HTTP request (TD-016).
- **Prepared operations are in-memory only** (M009-S04): records do not
  survive a process restart, so an `outcome_unknown` record must be
  reconciled in Sage after an unclean exit. Replay remains impossible
  (unknown ids answer `OPERATION_NOT_FOUND`); a durable store is deferred
  to M009-S05 (see `milestones/technical-debt.md`).
