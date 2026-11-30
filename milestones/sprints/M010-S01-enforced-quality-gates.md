# M010-S01 — Enforced Quality Gates

- **Milestone:** M010
- **Status:** planned
- **Dates:** opened … / closed …

## Sprint objective

Make the configured Vitest coverage thresholds an unavoidable part of the mandatory `pnpm verify` command and prove that threshold violations fail the gate.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Trace and document the current `pnpm verify` → `verify.sh` → Vitest execution path | — | | not-started |
| 2 | Change the mandatory test step to execute coverage measurement and enforce configured thresholds | 1 | | not-started |
| 3 | Confirm coverage include/exclude patterns measure the intended production source | 1 | | not-started |
| 4 | Ensure local and CI output expose a readable coverage summary and preserve non-zero failure status | 2 | | not-started |
| 5 | Add an automated regression check or controlled negative test proving thresholds are actually enforced | 2, 4 | | not-started |
| 6 | Reconcile TD-004 disposition and update verification documentation | 2–5 | | not-started |

## Task dependencies

- Task 1 establishes the existing execution path.
- Tasks 2 and 3 may proceed together after the baseline is recorded.
- Task 5 must test the real mandatory entry point, not merely Vitest configuration parsing.
- Task 6 depends on demonstrated behaviour, not intention.

## Definition of Done

- [ ] `pnpm verify` invokes coverage-enabled tests exactly as intended.
- [ ] Statements ≥85%, branches ≥70%, functions ≥85%, lines ≥85% are enforced.
- [ ] A deliberately induced threshold failure returns non-zero through `pnpm verify`; the deliberate failure is removed afterwards.
- [ ] Coverage source inclusion/exclusion is documented and justified.
- [ ] No broad exclusions or trivial tests are introduced to game thresholds.
- [ ] CI and local verification produce intelligible coverage output.
- [ ] TD-004 is marked closed only after enforcement is proven.
- [ ] `pnpm verify` passes after the negative test is reverted.

## Verification requirements

- Run the normal `pnpm verify`.
- Run the controlled threshold-failure test through the same script/entry point used by CI.
- Inspect the generated coverage report and confirm measured files match the intended source set.
- Confirm the exit code is non-zero for threshold failure and zero for the passing baseline.

## Completion report

_Append on close: exact commands, baseline percentages, negative-test result, CI evidence, commit and any residual coverage gap._
