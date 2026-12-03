# Sprint M009-S03 — Identity, Authorization, Tenant Isolation and Audit

- **Milestone:** M009
- **Status:** completed
- **Dates:** opened 2026-12-03 / closed 2026-12-03

## Sprint objective

Establish server-enforced identity and company context, capability-level authorization, secret handling and auditable access controls before any deployable capability is enabled.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Define principal, tenant, allowed-company and permission contracts independent of MCP tool arguments | M009-S01 | | done |
| 2 | Implement trusted context resolution and server-side company binding | 1 | | done |
| 3 | Implement credential-provider abstraction and local single-operator secret configuration | 1–2 | | done |
| 4 | Implement capability permission registry separating read and write scopes | 1–2 | | done |
| 5 | Implement audit event model and Pino redaction for credentials, tokens, headers and sensitive payloads | 1–3 | | done |
| 6 | Add request limits, timeouts, output bounds and safe error projection | 2–5 | | done |
| 7 | Add adversarial tests for forged company IDs, cross-tenant reads, privilege escalation, missing credentials, expired context and secret leakage | 2–6 | | done |
| 8 | Document local security model, threat model, permissions and remote-mode prohibition pending S05 | 1–7 | | done |

## Task dependencies

- Identity and company context are resolved before SDK client construction or capability invocation.
- A model-provided company ID is never an authorization source.
- Local single-operator mode must be explicit and must not be mistaken for a hosted multi-tenant design.
- Remote HTTP remains disabled until S05 acceptance.

## Definition of Done

- [x] Principal and company context originate from a trusted server-side source.
- [x] Every capability checks explicit permission before execution.
- [x] Cross-tenant and cross-company access attempts are denied.
- [x] Credential resolution is server-side; no secret is returned to a tool caller.
- [x] Logs and errors redact all configured sensitive fields.
- [x] Audit events identify principal, company, capability, outcome and correlation ID without storing unnecessary accounting payloads.
- [x] Rate limits, timeouts and output bounds are enforced.
- [x] Security tests pass and threat model is documented.
- [x] No critical/high security defect remains open.

## Verification requirements

- Automated authorization matrix tests.
- Cross-tenant and cross-company adversarial tests.
- Log-capture tests proving secret and payload redaction.
- Tests for context expiry, forged arguments and denied capabilities.
- Root SDK `pnpm verify` and MCP package verification.

## Completion report

**Closed 2026-12-03** (branch `feat/m009-s01`). All 8 tasks done; DoD 9/9
ticked with the evidence below.

### What landed

- **Contracts** (`src/security/`): `SecurityContext` (principal, tenant,
  company binding + `source`, allowed-company list, scopes, `expiresAt`),
  `PermissionScope`, `CredentialProvider`/`CredentialMaterial` (true
  `#private` fields, single `toClientAuth()` read-back, `[REDACTED]`
  serialisation), `RequestLimits` + sliding-window limiter + output bound.
- **Trusted resolution**: `createLocalSecurityContext()` reads
  `SAGE_COMPANY_ID` (required), `SAGE_MCP_PRINCIPAL_ID`,
  `SAGE_MCP_SCOPES`, `SAGE_MCP_CONTEXT_TTL_SECONDS` — resolved in
  `run-stdio.ts` **before** the SDK client; unresolved → every capability
  denies `NOT_CONFIGURED` (fail closed, never a degraded context).
- **Guard**: one `createCapabilityGuard(deps)` per server inside
  `registerCapabilities`; `guard.runTool` / `guard.readResource` replace
  the old free exports (public-API change). Fail-closed precheck order:
  security missing → expired → unknown capability → scope → rate → client
  missing → company binding mismatch; each branch → stable error code +
  audit `reason`.
- **Permission registry**: `CAPABILITY_PERMISSIONS` maps all 10 tools,
  5 resources and the 4 reserved M009-S04 mutation names (`write`
  scope); drift vs registrations fails the matrix test.
- **Audit**: fixed 13-key payload-free event per attempt
  (`at, correlationId, mode, principalId, tenantId, companyId,
  capability, kind, scope, outcome, reason, errorCode, durationMs`);
  sinks `NOOP` / logger / stderr-JSON (stdio default, redacting).
- **Limits**: 120 req/60 s, 30 s timeout, 1 000 000 output bytes; new
  stable `OUTPUT_TOO_LARGE` code; MCP message hardening adds bare
  `key=value` secret-pair redaction alongside SDK `sanitizeErrorMessage`.
- **Docs**: `docs/mcp/security.md` (threat model table, precheck order,
  permissions, limits, remote-mode prohibition, known limitations);
  README/capabilities/architecture/package README updated; **ADR-020**
  + decision-index row; TD-014…TD-017 raised.

### Adversarial test evidence (75 new tests, `tests/security/`)

| Suite | Covers |
|---|---|
| `context-resolution` | env resolution, missing/invalid `SAGE_COMPANY_ID`, scopes parsing, TTL expiry |
| `authorization-matrix` | every capability × read/write context; unknown capability; registry↔registration drift |
| `isolation` | forged `companyId` arguments (rejected pre-guard, zero SDK calls), cross-context/cross-client pairing → `company_binding_mismatch` |
| `credentials` | `#private` material, `toClientAuth()` sole read-back, `{}`/`[REDACTED]` on spread/serialise |
| `audit` | exact 13-key schema, one event per attempt, payload-free, redaction |
| `limits` | window exhaustion + `retryAfterSeconds`, timeout, output bound, injected-clock sliding |
| `adversarial` | secret-leakage sweep (tool results, errors, audit, stderr lines), privilege escalation, missing credentials, expired context |

Throwaway test secrets only (`sk-live-sweep-…`, `sweep-password-…` etc.);
no real credentials anywhere.

### Verification

- `pnpm verify` (root): **10/10 steps passed** (includes `verify:mcp`).
- `pnpm --filter @bytemoney/sage-one-accounting-mcp run verify`:
  typecheck + build + **18 files / 167 tests passed** (75 security).
- ESLint + Prettier clean on `packages/mcp-server` and all touched docs.

### Deviations / findings

- Resource failures re-throw `new Error(message)` **without `cause`**
  (dropped S02 behaviour): a cause chain would give log printers a path
  back to unsanitised upstream data. Justified inline + eslint-disable.
- New stable error code `OUTPUT_TOO_LARGE` (was not in S02's code table).
- Guard public-API signature change (free functions removed) — pre-1.0,
  recorded in ADR-020 consequences.
- Bare `key=value` redaction added beyond the SDK's query-string patterns.
- **No critical/high security defect open.** Known limitations (input-
  validation denials unaudited) and debt TD-014…TD-017 documented in
  `docs/mcp/security.md` / `milestones/technical-debt.md`.
