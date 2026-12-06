# MCP security model (M009-S03, extended M009-S04, remote mode M009-S05)

Status: **implemented** for local stdio mode and for the remote Streamable
HTTP mode (ADR-022). Remote mode is enabled only through the controls in
[`deployment.md`](deployment.md); nothing here describes a hosted
multi-tenant, multi-company deployment (single company per deployment by
design). Evidence is `fixture-verified`.

This document covers the server-enforced identity, authorization, tenant
isolation, credential handling, audit and request-limit model of
`@bytemoney/sage-one-accounting-mcp`. It is the security counterpart to
[`architecture.md`](architecture.md) (lifecycle, registration) and
[`capabilities.md`](capabilities.md) (tool/resource catalogue, error codes).

## Threat model

Deployment assumption, local mode: **local single-operator stdio process**.
The host process (and therefore its operator) is trusted; the model provider
and any tool caller are untrusted. Remote mode (`SecurityMode =
"remote-http"`) adds the untrusted network: the same guard rules apply, and
the transport additionally authenticates every request server-side and binds
each session to principal, tenant and company
([`deployment.md`](deployment.md), ADR-022). `SecurityMode` admits exactly
these two values — anything else fails resolution.

| Attack | Mitigation | Test |
|---|---|---|
| Model forges a `companyId` tool argument to read another company | Company ID is never an input: Zod strict schemas reject unknown fields before the handler; company context comes only from the server-side security context | `tests/security/isolation.test.ts` — forged-argument cases never reach the SDK or guard |
| Cross-tenant/cross-company read via a mismatched client | Guard compares the client's bound `config.companyId` to the trusted context binding and the allowed-company list; mismatch → `AUTHORIZATION_ERROR` (`company_binding_mismatch`) | `tests/security/isolation.test.ts` — cross-pairing contexts and clients |
| Privilege escalation: read-scoped principal executes a mutation | `CAPABILITY_PERMISSIONS` registry is fail-closed; unregistered capability → `unknown_capability`, scope not in `context.scopes` → `scope_not_granted`. The mutation tools (`customers.prepare_update`, `customers.commit_update`) require `write`; `operations.get` is `read`. A prepared operation additionally re-checks its principal/tenant/company **binding** server-side at commit (`operation_binding`) | `tests/security/authorization-matrix.test.ts` (registry vs registration drift), `tests/security/mutation-adversarial.test.ts` (scope + binding denial, replay, payload substitution) |
| Missing/expired identity | `security` missing → `NOT_CONFIGURED`; `expiresAt` past the injected clock → `AUTHENTICATION_ERROR` (`ContextExpiredError`), both before any SDK call | `tests/security/context-resolution.test.ts` |
| Secret leakage through tool results, errors, logs or audit | `CredentialMaterial` has `#private` fields; `toJSON`/`toString` → `[REDACTED]`; every error message passes SDK `sanitizeErrorMessage` + bare `key=value` secret-pair redaction; audit events are payload-free; stderr sink wraps `RedactingLogger` | `tests/security/adversarial.test.ts` (secret-leakage sweep), `tests/security/credentials.test.ts`, `tests/security/audit.test.ts` |
| Resource flooding / huge responses | Sliding-window rate limiter (default 120 req/60 s → `RATE_LIMITED` with `retryAfterSeconds`), per-invocation timeout (30 s → `TIMEOUT`), output byte bound (1 000 000 → `OUTPUT_TOO_LARGE`) | `tests/security/limits.test.ts` |
| Two principals interleaving on one process | Each server instance owns one guard (limiter + deps); contexts resolve once at startup from trusted env — local mode has no per-session context (TD-017), while remote sessions add a per-session bound context (M009-S05) | `tests/security/isolation.test.ts` cross-context cases |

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

Rate limiting is per guard instance (per process) — TD-014. Remote mode
slices one shared limiter **per principal** through `CapabilityDeps.rateLimiter`
(per-principal half of TD-014), on top of the gate's pre-auth bucket;
cross-process coordination remains TD-009.

## Remote-mode controls (M009-S05)

Remote Streamable HTTP is enabled only through the gate
(`packages/mcp-server/src/http/gate.ts`, ADR-022). The local model above
still holds — and is *not* a hosted multi-tenant design: one company per
deployment, principals from a server-side file only.

| Attack | Mitigation | Test |
|---|---|---|
| Unauthenticated remote request reaches a capability | Bearer authentication runs before dispatch; missing/unknown token → `401` + `WWW-Authenticate`, no capability, no audit event | `tests/http/gate.test.ts` "authentication" |
| DNS rebinding / cross-origin browser call | `Host` and `Origin` allowlists on every request → `403` (spec MUST) | `tests/http/gate.test.ts` "deployment controls" |
| Session fixation | Client-supplied session id is never adopted; ids are server-minted | `tests/http/gate.test.ts`, `tests/http/session-registry.test.ts` |
| Session reuse across principals/tenants/companies | Session binds salted token fingerprint + principal + tenant + company; mismatch → `403` | `tests/http/session-registry.test.ts` (all three mismatch axes) |
| Identity/tenant supplied by the model or client | Request proves token possession only; principal, tenant, company, scopes come from `SAGE_MCP_REMOTE_PRINCIPALS_FILE` (fail-closed load, company must equal `SAGE_COMPANY_ID`) | `tests/http/gate.test.ts`, `tests/security/*` |
| Request flood / oversized body / slow exchange | Global pre-auth rate bucket (`429`), body bound (`413`), content-type check (`415`), response timeout (`504`), per-principal throttling | `tests/http/gate.test.ts` |
| Downgrade to local authority when the remote context is absent | Factory reads only `remoteSecurityContextFromAuth`; missing context → every capability denies `NOT_CONFIGURED` (never a local fallback) | `tests/http/gate.test.ts` |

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
  (unknown ids answer `OPERATION_NOT_FOUND`); a durable store was **not**
  delivered by M009-S05 (remote transport scope only) and stays open in
  `milestones/technical-debt.md`.
