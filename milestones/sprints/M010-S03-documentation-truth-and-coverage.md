# M010-S03 — Documentation Truth and Coverage Semantics

- **Milestone:** M010
- **Status:** planned
- **Dates:** opened … / closed …

## Sprint objective

Reconcile public-facing claims and technical documentation with the actual SDK implementation, generated schemas, catalogue metadata and verification evidence.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Establish precise definitions for discovered, implemented, schema-modelled, fixture-verified and live-verified operations | — | | not-started |
| 2 | Define and report model-field completeness separately from operation-level coverage | 1 | | not-started |
| 3 | Audit README claims, including “622 fully typed”, 100% validation and contract-test statements | 1, 2 | | not-started |
| 4 | Reconcile coverage matrix counts and documentation completeness split against the machine-readable catalogue | 1, 2 | | not-started |
| 5 | Reconcile unresolved model/enum references and their observation date across known limitations and coverage docs | 2, 4 | | not-started |
| 6 | Rewrite architecture overview status and verify layer descriptions against source and ADRs | — | | not-started |
| 7 | Add lightweight automated documentation/catalogue consistency checks where practical | 3–6 | | not-started |
| 8 | Update links and milestone references affected by M010 | 3–7 | | not-started |

## Task dependencies

- Agree terminology before editing numerical claims.
- The catalogue and snapshots are authoritative for operation counts; generated source and model-extension snapshots are authoritative inputs for model-resolution claims.
- Do not silently change counts to make documents agree. Investigate discrepancies and record the source and observation date.
- Architecture prose must be checked against current code and accepted ADRs; do not replace one stale description with another.

## Definition of Done

- [ ] Operation coverage and model-field completeness are explicitly distinct.
- [ ] README does not imply every nested model property is specifically resolved where fallback schemas remain.
- [ ] Implemented, schema-modelled, fixture-verified and live-verified claims are separately stated.
- [ ] The 552/56/8/6 documentation completeness split is consistent with catalogue data or clearly versioned.
- [ ] Unresolved model/enum counts and snapshot provenance/date agree across documentation.
- [ ] Architecture overview no longer says “M001 skeleton” or that completed decisions remain provisional.
- [ ] Transport, retry and scheduler descriptions agree with ADR-017 and implementation.
- [ ] Documentation assertions prevent key numerical/status drift where practical.
- [ ] No evidence level is promoted without supporting evidence.
- [ ] `pnpm verify` passes.

## Verification requirements

- Run catalogue reconciliation tests.
- Search repository documentation for stale M001 status wording and unqualified “fully typed” claims.
- Validate all changed links and referenced paths.
- Compare every displayed numeric coverage claim with its machine-readable source.
- Run `pnpm verify`.

## Completion report

_Append on close: claims changed, reconciled counts with source/date, documentation paths, automated checks added, commit and remaining caveats._
