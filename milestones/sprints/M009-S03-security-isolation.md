# Sprint M009-S03 — Identity, Authorization, Tenant Isolation and Audit

- **Milestone:** M009
- **Status:** planned
- **Dates:** opened — TBD / closed — TBD

## Sprint objective

Establish server-enforced identity and company context, capability-level authorization, secret handling and auditable access controls before any deployable capability is enabled.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Define principal, tenant, allowed-company and permission contracts independent of MCP tool arguments | M009-S01 | | not-started |
| 2 | Implement trusted context resolution and server-side company binding | 1 | | not-started |
| 3 | Implement credential-provider abstraction and local single-operator secret configuration | 1–2 | | not-started |
| 4 | Implement capability permission registry separating read and write scopes | 1–2 | | not-started |
| 5 | Implement audit event model and Pino redaction for credentials, tokens, headers and sensitive payloads | 1–3 | | not-started |
| 6 | Add request limits, timeouts, output bounds and safe error projection | 2–5 | | not-started |
| 7 | Add adversarial tests for forged company IDs, cross-tenant reads, privilege escalation, missing credentials, expired context and secret leakage | 2–6 | | not-started |
| 8 | Document local security model, threat model, permissions and remote-mode prohibition pending S05 | 1–7 | | not-started |

## Task dependencies

- Identity and company context are resolved before SDK client construction or capability invocation.
- A model-provided company ID is never an authorization source.
- Local single-operator mode must be explicit and must not be mistaken for a hosted multi-tenant design.
- Remote HTTP remains disabled until S05 acceptance.

## Definition of Done

- [ ] Principal and company context originate from a trusted server-side source.
- [ ] Every capability checks explicit permission before execution.
- [ ] Cross-tenant and cross-company access attempts are denied.
- [ ] Credential resolution is server-side; no secret is returned to a tool caller.
- [ ] Logs and errors redact all configured sensitive fields.
- [ ] Audit events identify principal, company, capability, outcome and correlation ID without storing unnecessary accounting payloads.
- [ ] Rate limits, timeouts and output bounds are enforced.
- [ ] Security tests pass and threat model is documented.
- [ ] No critical/high security defect remains open.

## Verification requirements

- Automated authorization matrix tests.
- Cross-tenant and cross-company adversarial tests.
- Log-capture tests proving secret and payload redaction.
- Tests for context expiry, forged arguments and denied capabilities.
- Root SDK `pnpm verify` and MCP package verification.

## Completion report

_Appended on close: threat model, authorization model, adversarial test evidence, redaction evidence, security findings and debt._
