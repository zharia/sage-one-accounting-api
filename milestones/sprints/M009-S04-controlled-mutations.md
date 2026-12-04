# Sprint M009-S04 — Controlled Accounting Mutations

- **Milestone:** M009
- **Status:** complete
- **Dates:** opened — 2026-12-04 / closed — 2026-12-04

## Sprint objective

Introduce a narrowly scoped mutation workflow that requires server-side authorization and safely handles replay, duplicate prevention and uncertain upstream outcomes.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Select the first mutation use cases using SDK contract and live-verification evidence; exclude unsupported or high-consequence operations | M009-S02, M009-S03, M008 WP008.4 evidence | agent | complete |
| 2 | Define operation state machine: prepared, validated, authorized, committing, succeeded, failed, outcome_unknown, expired | 1 | agent | complete |
| 3 | Implement canonical payload hashing, principal/company binding, expiry and replay protection for prepared operations | 2 | agent | complete |
| 4 | Implement prepare and validate handlers with human-readable preview and machine-readable operation reference | 2–3 | agent | complete |
| 5 | Implement authorization check that is independent of model-supplied arguments and cannot be bypassed by prompt text | 3–4 | agent | complete |
| 6 | Implement commit handler with no blind retry for ambiguous mutations; persist/retain operation state according to documented deployment model | 4–5 | agent | complete |
| 7 | Implement post-commit verification and recovery path for `outcome_unknown` | 6 | agent | complete |
| 8 | Add adversarial tests for replay, payload substitution, cross-company commit, expired approval, concurrent commit and lost response | 3–7 | agent | complete |
| 9 | Document exact mutation semantics, operator responsibilities and unsupported operations | 1–8 | agent | complete |

## Task dependencies

- This sprint cannot begin implementation until S03 security acceptance is complete. *(Satisfied: S03 closed at `82667d2`.)*
- A mutation must be supported by the SDK and have an explicit evidence level. Production mutation exposure additionally requires the underlying operation to meet M008 live-verification requirements. *(Fixture-verified only; live = 0 — TD-019 → WP008.4.)*
- Never assume Sage provides idempotency keys. If upstream idempotency is absent, local deduplication does not eliminate the possibility of an uncertain upstream result. *(Honoured: no idempotency assumed; ambiguous outcomes go to `outcome_unknown`, never a retry.)*
- No payment, journal, bank transaction or invoice submission capability is in scope by default. *(Honoured: only `POST /Customer/Save` is reachable, through the guarded commit.)*

## Definition of Done

- [x] Initial mutation set is narrowly scoped and evidence-backed. — `customers.prepare_update` / `customers.commit_update` (`CustomersService.save`, `POST /Customer/Save`; fixture `contracts/fixtures/Customer/POST-Customer-Save.json`, help https://accounting.sageone.co.za/api/2.0.0/Help/Api/POST-Customer-Save accessed 2026-12-04) + read-scope `operations.get`. Four S03 pre-registered names removed with recorded reasons (create-on-absent-ID undocumented; invoice draft undocumented/out of scope) — `docs/mcp/mutations.md` §Selection and exclusions; `docs/api/known-limitations.md`.
- [x] Prepare/validate/authorize/commit/verify lifecycle is implemented. — `src/mutations/{handlers,runtime,definition,customer-update}.ts`; `src/capabilities/mutation-tools.ts` registers both tools through the shared `CapabilityGuard`. Protocol end-to-end covered in `tests/integration/mutation-lifecycle.test.ts`.
- [x] Operation is bound to principal, tenant, company, operation type, canonical payload hash and expiry. — `OperationRecord.binding` copied from the trusted `SecurityContext`; SHA-256 over canonical JSON (`src/mutations/hash.ts`); `expiresAt` = prepare + 15 min (`operationTtlMs`); commit re-checks binding, type and hash. Unit: `tests/unit/hash.test.ts`, `tests/unit/mutation-schemas.test.ts`.
- [x] Replay and concurrent duplicate commits are prevented locally. — terminal states are a closed replay barrier (`src/mutations/state-machine.ts`); synchronous `validated→authorized→committing` claim; unknown ids → `OPERATION_NOT_FOUND`. Tests: replay/stale-id/concurrent-commit (gated save, one save total) in `tests/security/mutation-adversarial.test.ts`; table closure + 500 seeded pairs in `tests/unit/state-machine.test.ts`.
- [x] Ambiguous upstream outcomes transition to `outcome_unknown`; no blind retry occurs. — 4xx/pre-send rejections → `failed`; timeout/network/5xx/unparseable → `outcome_unknown` (never retried; `OUTCOME_UNKNOWN` is `retryable: false`); `outcome_unknown → succeeded` only via read-only re-verification. Tests: lost response, definitive rejection, contradicted-write recovery in `mutation-adversarial.test.ts`.
- [x] Audit trail records each state transition without sensitive payload leakage. — payload-free `operationId`/`operationState`/`operationType` audit keys; transitions share the guard's `correlationId`; new reasons `operation_binding_mismatch`, `operation_integrity_mismatch`, `operation_expired`, `outcome_unknown`. Tests assert the serialised trail never contains payload values (`mutation-lifecycle`, `mutation-adversarial`).
- [x] Negative and adversarial tests pass. — 225 tests / 25 files green (`pnpm test:mcp`), including `tests/security/mutation-adversarial.test.ts` (replay, payload substitution, tampered record, cross-company commit, expiry, concurrency, lost response, scope denials, audit hygiene).
- [x] Mutation documentation explicitly states limitations and operator approval semantics. — `docs/mcp/mutations.md` (new), plus updates to `docs/mcp/{README,capabilities,security,local-development}.md`; ADR-021 + decision-index; known-limitations rows.

## Verification requirements

- State-machine unit tests and property tests where appropriate. — table-closure tests plus a seeded 500-pair transition sample (deterministic LCG, no `Math.random`); hash determinism/value-fidelity/tamper tests.
- Replay, payload-substitution and concurrent-commit tests. — `tests/security/mutation-adversarial.test.ts`.
- Simulated lost-response and uncertain-outcome recovery tests. — same suite: timeout → `outcome_unknown` with exactly one upstream attempt; recovery via `operations.get` (read-only), manual-reconciliation guidance.
- Dedicated sandbox live tests only where credentials and cleanup safeguards exist. — **not run** (no sandbox credentials; TD-019 → WP008.4). Evidence stays `fixture-verified`.
- Root SDK `pnpm verify` and MCP package verification. — both run on close (see completion report).

## Completion report

**Appended 2026-12-04 — M009-S04 closed.**

### Mutation set and SDK mapping

| MCP tool | Scope | SDK operation | Route | Evidence |
|---|---|---|---|---|
| `customers.prepare_update` | write | `client.customers.save` (preview uses one `customers.get`) | `POST /Customer/Save` | fixture-verified (`POST-Customer-Save.json`; help accessed 2026-12-04) |
| `customers.commit_update` | write | `client.customers.save` — the single, never-retried commit | `POST /Customer/Save` | same |
| `operations.get` | read | `client.customers.get(id)` re-verification only | `GET /Customer/Get/{id}` | fixture-verified (`GET-Customer-Get-id.json`) |

Payload = strict curated subset of the SDK `CustomerSaveRequestSchema`
(PascalCase wire names verbatim; `ID` required positive — update-only;
money/tax/system fields excluded; unknown fields rejected). Excluded names
(`customers.prepare_create`, `customers.commit_create`,
`invoices.prepare_draft`, `invoices.commit_draft`) removed from the
permission registry with reasons in `docs/mcp/mutations.md` and
`docs/api/known-limitations.md`.

### State machine

`prepared → validated → authorized → committing → {succeeded | failed |
outcome_unknown}`; `prepared|validated → expired`; `outcome_unknown →
succeeded` (read-only verify only — no edge back to `committing`);
`succeeded | failed | expired` terminal (local replay barrier). Claim
`validated → authorized → committing` is synchronous before the single
`save` call. Classification: 4xx/pre-send → `failed`; timeout/network/5xx/
unparseable → `outcome_unknown` (never retried).

### Adversarial coverage (all offline, injected clock, no sleeps/network/secrets)

Replay of a terminal operation; stale/unknown operation id; concurrent
second commit (gated save — one save total); payload substitution via extra
commit arguments (strict input, rejected before any handler); tampered
store record (hash mismatch → `failed`, audited payload-free); cross-company
commit (`operation_binding` denial); approval-window expiry at commit and
via status; read-scoped write denials over the protocol; lost response →
`OUTCOME_UNKNOWN` with exactly one upstream attempt; definitive 4xx →
`failed`; contradicted write resolved by read-only re-verification; audit
hygiene (operation context present, payload never).

### Evidence and exclusions

Evidence level: **`fixture-verified`** for every operation above; **live = 0**
until WP008.4 (TD-019). No Sage behaviour was invented: create-on-absent-ID
and invoice-draft semantics are recorded as undocumented in
`docs/api/known-limitations.md` rather than exposed.

### Deviations from the plan

- The four S03 pre-registered write names were **removed** rather than
  implemented (undocumented behaviour) — the sprint allowed selection with
  evidence, and undocumented means undocumented.
- `runTool` callbacks gained an `invocation: { correlationId }` argument so
  guard and state-transition audit events share one correlation id (existing
  `() => …` call sites remain assignable).
- `CustomerUpdateInputSchema` is `.strict()` (matches its doc comment and
  every other input schema): unknown fields are rejected, not stripped.
- A bug found by the new suite and fixed in-sprint: `operations.get` now
  reports the post-recovery record state instead of the pre-recovery
  snapshot.

### Known limitations and debt raised

- TD-018 — in-memory operation store (no durability across restarts) → S05.
- TD-019 — mutation live verification gated on WP008.4.
- TD-020 — guard invocation timeout does not abort the upstream commit;
  timed-out commits rely on `operations.get` guidance (shares root cause
  with TD-016).

### Verification performed on close

- `npx prettier --check` on every changed file — pass.
- `pnpm lint` (eslint + boundary check) — pass.
- `pnpm test:mcp` / `pnpm verify:mcp` — 225 tests / 25 files pass;
  typecheck + build green.
- Root `pnpm verify` — 10/10 steps pass.

### Commits (branch `feat/m009-s01`, never pushed)

1. `e01e32c` feat(mcp): controlled-mutation core for S04 (state machine, store, handlers)
2. `effee85` feat(mcp): register controlled-mutation tools with guard wiring (S04)
3. `114fb1a` test(mcp): adversarial and lifecycle suites for controlled mutations (S04)
4. `630e586` docs(mcp): document controlled mutations lifecycle, guard and exclusions (S04)
5. *(close commit)* docs(sprint): close M009-S04 with completion report
