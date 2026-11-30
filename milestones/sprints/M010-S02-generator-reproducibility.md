# M010-S02 — Generator Reproducibility

- **Milestone:** M010
- **Status:** planned
- **Dates:** opened … / closed …

## Sprint objective

Replace superficial generated-source assertions with an offline, deterministic test that executes the real generator and detects any drift across the complete defined generated-artifact set.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Inventory generator entry points, authoritative inputs and every generated output path | — | | not-started |
| 2 | Define a deterministic fixture/snapshot input set that requires no network access | 1 | | not-started |
| 3 | Implement isolated generation into a temporary directory or worktree | 1, 2 | | not-started |
| 4 | Compare complete generated output manifest and file contents with committed baseline | 3 | | not-started |
| 5 | Include generated client methods and scheduler surface (including snapshot/shutdown) in the comparison | 1, 4 | | not-started |
| 6 | Add negative test proving deliberate generated-file drift is detected | 4, 5 | | not-started |
| 7 | Document the reproducible local command and separate it from network discovery | 2–6 | | not-started |

## Task dependencies

- The output inventory must precede implementation of the comparator.
- The deterministic input set must be independent of Sage help-site availability and throttling.
- The test must invoke the actual generator entry point; source-text grep alone is not acceptable.
- The negative test must fail on changed, missing and unexpected generated artefacts, then restore the baseline.

## Definition of Done

- [ ] Every generated output path is inventoried.
- [ ] Test runs offline from a clean checkout.
- [ ] Generator executes into an isolated destination and cannot overwrite developer work.
- [ ] Comparison detects content differences, missing files and unexpected files.
- [ ] Generated client scheduler methods are covered.
- [ ] Two consecutive runs produce byte-identical outputs.
- [ ] Deliberate output drift causes a non-zero test result.
- [ ] Existing generation workflow remains usable and documented.
- [ ] `pnpm verify` passes.

## Verification requirements

- Run the deterministic generator test twice consecutively.
- Compare output manifests and file hashes between runs.
- Perform controlled drift, deletion and unexpected-file negative cases.
- Confirm the repository working tree is unchanged by the test.
- Run `pnpm verify`.

## Completion report

_Append on close: generator entry point, input snapshot, output manifest, hash/repeatability result, negative-test evidence, commit and known limitations._
