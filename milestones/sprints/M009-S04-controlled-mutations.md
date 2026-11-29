# Sprint M009-S04 — Controlled Accounting Mutations

- **Milestone:** M009
- **Status:** planned
- **Dates:** opened — TBD / closed — TBD

## Sprint objective

Introduce a narrowly scoped mutation workflow that requires server-side authorization and safely handles replay, duplicate prevention and uncertain upstream outcomes.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Select the first mutation use cases using SDK contract and live-verification evidence; exclude unsupported or high-consequence operations | M009-S02, M009-S03, M008 WP008.4 evidence | | not-started |
| 2 | Define operation state machine: prepared, validated, authorized, committing, succeeded, failed, outcome_unknown, expired | 1 | | not-started |
| 3 | Implement canonical payload hashing, principal/company binding, expiry and replay protection for prepared operations | 2 | | not-started |
| 4 | Implement prepare and validate handlers with human-readable preview and machine-readable operation reference | 2–3 | | not-started |
| 5 | Implement authorization check that is independent of model-supplied arguments and cannot be bypassed by prompt text | 3–4 | | not-started |
| 6 | Implement commit handler with no blind retry for ambiguous mutations; persist/retain operation state according to documented deployment model | 4–5 | | not-started |
| 7 | Implement post-commit verification and recovery path for `outcome_unknown` | 6 | | not-started |
| 8 | Add adversarial tests for replay, payload substitution, cross-company commit, expired approval, concurrent commit and lost response | 3–7 | | not-started |
| 9 | Document exact mutation semantics, operator responsibilities and unsupported operations | 1–8 | | not-started |

## Task dependencies

- This sprint cannot begin implementation until S03 security acceptance is complete.
- A mutation must be supported by the SDK and have an explicit evidence level. Production mutation exposure additionally requires the underlying operation to meet M008 live-verification requirements.
- Never assume Sage provides idempotency keys. If upstream idempotency is absent, local deduplication does not eliminate the possibility of an uncertain upstream result.
- No payment, journal, bank transaction or invoice submission capability is in scope by default.

## Definition of Done

- [ ] Initial mutation set is narrowly scoped and evidence-backed.
- [ ] Prepare/validate/authorize/commit/verify lifecycle is implemented.
- [ ] Operation is bound to principal, tenant, company, operation type, canonical payload hash and expiry.
- [ ] Replay and concurrent duplicate commits are prevented locally.
- [ ] Ambiguous upstream outcomes transition to `outcome_unknown`; no blind retry occurs.
- [ ] Audit trail records each state transition without sensitive payload leakage.
- [ ] Negative and adversarial tests pass.
- [ ] Mutation documentation explicitly states limitations and operator approval semantics.

## Verification requirements

- State-machine unit tests and property tests where appropriate.
- Replay, payload-substitution and concurrent-commit tests.
- Simulated lost-response and uncertain-outcome recovery tests.
- Dedicated sandbox live tests only where credentials and cleanup safeguards exist.
- Root SDK `pnpm verify` and MCP package verification.

## Completion report

_Appended on close: mutation catalogue, evidence, state-machine results, sandbox evidence, known limitations and debt._
