# M010-S04 — Integrated Assurance and Closeout

- **Milestone:** M010
- **Status:** planned
- **Dates:** opened … / closed …

## Sprint objective

Demonstrate that the new quality gates, generator reproducibility controls and documentation claims work together from a clean checkout, then close or explicitly disposition all M010 findings.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Review S01–S03 implementation and acceptance evidence | S01, S02, S03 | | not-started |
| 2 | Execute clean-checkout mandatory verification in the supported Nix/pnpm environment | 1 | | not-started |
| 3 | Re-run coverage and generator negative tests against the final integrated scripts | 1, 2 | | not-started |
| 4 | Perform adversarial review of coverage, generator and documentation failure modes | 1–3 | | not-started |
| 5 | Reconcile technical debt, milestone roadmap, sprint index and README references | 1–4 | | not-started |
| 6 | Append M010 completion report with evidence and release implications | 1–5 | | not-started |

## Task dependencies

- S04 starts only after S01, S02 and S03 have recorded completion evidence.
- Any defect discovered during integrated assurance returns to the relevant sprint or is recorded as new debt with a target.
- Do not mark M010 accepted merely because the happy-path verification command passes; negative-path evidence is mandatory.

## Definition of Done

- [ ] S01–S03 acceptance criteria are met and evidenced.
- [ ] Clean-checkout `pnpm verify` passes.
- [ ] Coverage-threshold negative test fails the mandatory gate as expected.
- [ ] Generator drift negative test fails as expected.
- [ ] Documentation/catalogue consistency checks pass.
- [ ] No stale M010 task state or un-dispositioned M010 debt remains.
- [ ] Roadmap and sprint index show accurate M010 status.
- [ ] Completion report records commit references, commands, outcomes and residual limitations.
- [ ] M010 acceptance is explicitly recorded; M007 release dependency is visible.

## Verification requirements

- Full clean-checkout `pnpm verify`.
- Re-run all negative-path tests.
- Review the final diff for accidental generated-file changes, broad coverage exclusions, unsupported coverage claims or unrelated refactors.
- Confirm no credentials or live financial data are present in fixtures or CI output.

## Completion report

_Append on close: clean-checkout commit, verification logs/results, negative-path evidence, final metrics, debt disposition, deviations and M007 release-gate recommendation._
