# M010 — Engineering Quality Hardening

- **Project:** Sage One Accounting API — TypeScript SDK
- **Milestone:** M010
- **Status:** planned
- **Priority:** high
- **Predecessor:** M006 accepted; M008 quality baseline established
- **Parallel work:** May proceed alongside M008 residual live verification and M009 MCP development
- **Successor / release dependency:** M007 production release requires M010 acceptance
- **Objective:** Convert the quality-review findings into enforced, reproducible engineering controls and accurate project claims, without reopening completed implementation work or expanding SDK scope.

## 1. Executive summary

The SDK has progressed from broad API implementation towards evidence-led engineering. A review of the completed work identified a small number of concrete quality-control gaps that are appropriate for a focused follow-on milestone:

1. The Vitest coverage thresholds are declared but the mandatory `pnpm verify` pipeline invokes `pnpm test`, not the coverage-enabled command. The thresholds therefore do not currently act as a release gate.
2. Generator regression coverage needs to prove that regeneration is deterministic and preserves the committed generated artefacts. String-presence assertions are insufficient to establish this invariant.
3. Public documentation overstates type completeness. In particular, “622 fully typed” conflates operation-level SDK implementation with completeness of every underlying model field, despite unresolved model/enum references and fallback schemas.
4. The architecture overview still identifies itself as an M001 skeleton and describes decisions as provisional, although the project has progressed through M006 and substantial M008 work.
5. Quality evidence, coverage terminology and milestone records need a final consistency pass so that consumers and future agents can distinguish implementation, model completeness and verification evidence.

M010 is a remediation and assurance milestone, not a new feature milestone. It must preserve the existing architecture, generator authority, package interface and accepted ADRs unless reproducible evidence demonstrates a defect.

## 2. Scope and non-goals

### Included

- Enforce existing coverage thresholds in the mandatory verification path.
- Make coverage output and failure behaviour deterministic and understandable in local and CI execution.
- Add a true generator reproducibility test that runs the generator against a controlled input or the repository's authoritative catalogue and compares the resulting artefacts.
- Ensure the reproducibility check detects drift in all generated outputs, including the generated client and scheduler-facing methods.
- Audit operation-level versus model-field-level typing claims.
- Reconcile README, coverage matrix, known limitations and related API documentation against the machine-readable catalogue and generated source.
- Correct stale architecture status and descriptions.
- Reconcile technical-debt status and milestone references.
- Add tests and documentation checks to prevent recurrence.

### Explicitly excluded

- New Sage API endpoint implementation or domain expansion.
- Reworking the generator's schema semantics absent a separately demonstrated defect.
- Reopening accepted scheduler design or adding cross-process scheduling.
- Completing live Sage verification (WP008.4 remains governed by M008 and TD-006).
- Implementing the M009 MCP server.
- Changing the SDK's public API solely to satisfy documentation wording.
- Lowering coverage thresholds to make the pipeline pass.
- Treating fixture verification as proof of live API compatibility.

## 3. Work packages and sprint sequence

| Sprint | Work package | Outcome |
|---|---|---|
| [M010-S01](../sprints/M010-S01-enforced-quality-gates.md) | WP010.1 — Enforced quality gates | Coverage thresholds become part of `pnpm verify`; failure is demonstrably blocking |
| [M010-S02](../sprints/M010-S02-generator-reproducibility.md) | WP010.2 — Generator reproducibility | Regeneration is tested for complete, deterministic output |
| [M010-S03](../sprints/M010-S03-documentation-truth-and-coverage.md) | WP010.3 — Documentation truth and coverage semantics | Public claims and architecture records match implementation evidence |
| [M010-S04](../sprints/M010-S04-integrated-assurance-and-closeout.md) | WP010.4 — Integrated assurance and closeout | All controls run together; evidence and debt records are reconciled |

Sprints are sequential unless a sprint specification explicitly identifies safe parallel tasks. S01 and S02 may be developed in parallel if they do not edit the same verification scripts or shared fixtures. S03 may proceed independently after the source-of-truth audit is agreed. S04 depends on all preceding sprints.

## 4. Technical constraints

- Preserve Node.js 24+, pnpm, Nix, TypeScript, Vitest and the existing build/test architecture.
- Keep `contracts/sage-api/endpoint-catalogue.json` and the generator's documented inputs authoritative; do not introduce hand-maintained duplicate coverage counts.
- Do not modify generated files manually to make reproducibility tests pass. Fix generator inputs/templates and regenerate.
- Coverage thresholds remain the existing values unless a separately justified and approved ADR changes them: statements 85%, branches 70%, functions 85%, lines 85%.
- Coverage must be calculated over the existing intended source set, with exclusions explicitly documented. Do not game the metric through broad exclusions or trivial tests.
- Do not expose credentials or live accounting data in fixtures, logs, reports or CI artefacts.
- A verification result must identify the level of evidence it establishes. Static, unit, generated-contract, fixture, mocked integration and live evidence are not interchangeable.

## 5. Detailed requirements

### WP010.1 — Enforced quality gates

The mandatory verification command must execute coverage-enabled tests and fail when any configured threshold is missed. The implementation must avoid accidentally running the test suite twice unless the second run serves a documented purpose.

The work must establish:
- The exact command path from `pnpm verify` to coverage threshold evaluation.
- A non-zero exit status when any threshold is violated.
- Useful coverage summary output in local and CI logs.
- Consistent behaviour in the Nix development environment and CI.
- No accidental inclusion of generated, declaration, test or internal files beyond the intended coverage policy.
- A regression test or verification fixture proving that threshold enforcement is active, not merely configured.

### WP010.2 — Generator reproducibility

A reproducibility test must execute the real generator, not just inspect source text for expected method names.

It must:
- Use a controlled, deterministic input set or the repository's authoritative catalogue and snapshots.
- Capture or stage generated outputs without destroying the working tree.
- Compare the complete set of generated artefacts against the committed baseline.
- Fail on missing, extra or changed generated files.
- Include generated client members such as scheduler snapshot and shutdown methods.
- Be repeatable from a clean checkout and independent of network access.
- Clearly distinguish expected generator nondeterminism (which should normally be eliminated) from genuine source changes.

If the full generation process cannot be run offline, isolate a deterministic fixture-driven generator test and separately document the broader regeneration command. Do not claim complete reproducibility if only a subset is compared.

### WP010.3 — Documentation truth and coverage semantics

Establish precise vocabulary and apply it consistently.

At minimum distinguish:
- **Discovered operations:** operations listed in the endpoint catalogue.
- **Implemented operations:** callable SDK service methods.
- **Schema-modelled operations:** request/response schemas exist for the operation.
- **Fixture-verified operations:** recorded fixture tests exercise the operation's route, request and response contract.
- **Live-verified operations:** successful evidence against the live Sage service.
- **Model-field completeness:** the extent to which referenced model fields and nested structures are resolved and specifically typed.

An operation may have a callable method and operation-level schemas while containing a nested model fallback for an unresolved reference. These facts must not be collapsed into an unqualified “fully typed” assertion.

Audit all material claims in README and API documentation, including:
- “622 fully typed” and equivalent statements.
- Claims of 100% validation or contract coverage.
- The 552/56/8/6 documentation-completeness split.
- The current unresolved model/enum reference count and its provenance/date.
- The difference between fixture-verified and live-verified counts.

Retain useful positive coverage claims where evidence supports them. Correct the wording rather than suppressing legitimate implementation progress.

Update `docs/architecture/overview.md` so it describes the current architecture and status, not an M001 skeleton. Confirm layer descriptions against actual source and ADRs; in particular, do not describe retries as an unrestricted transport concern when the central scheduler and mutation retry policy now govern behaviour.

Reconcile conflicting or stale statements in `docs/api/coverage-matrix.md`, `docs/api/known-limitations.md`, README and linked documentation. Where counts can be generated from machine-readable data, prefer generation or automated assertions over manual duplication.

### WP010.4 — Integrated assurance and closeout

Run the mandatory verification path from a clean checkout and capture the exact commands and outcomes. Review the changed controls adversarially:
- Can a threshold failure pass `pnpm verify`?
- Can a generated file drift without the generator check failing?
- Can documentation again claim field-level completeness while unresolved references remain?
- Can a stale architecture status survive the documentation checks?
- Are evidence levels reported without conflation?

Update milestone, sprint and technical-debt records. Record any residual limitation explicitly with an owner/disposition/target milestone.

## 6. Acceptance criteria

M010 is accepted only when all criteria are evidenced:

1. `pnpm verify` runs coverage measurement and enforces all configured thresholds.
2. A deliberate threshold violation has been demonstrated to fail the mandatory verification command; the test is then reverted.
3. Coverage reports are available in CI logs and local output, with intended source inclusion/exclusion documented.
4. A real generator execution is compared against the complete defined generated-artifact set.
5. A deliberate generated-artifact drift has been demonstrated to fail the reproducibility check; the test is then reverted.
6. The generated client and scheduler-facing methods are covered by the reproducibility test.
7. README and API documentation distinguish operation implementation/schema/fixture/live status from model-field completeness.
8. All numeric claims agree with the machine-readable catalogue or explicitly state their source and observation date.
9. Unresolved model/enum reference counts agree across documentation, or any intentional difference is explained.
10. `docs/architecture/overview.md` reflects the current architecture and no longer carries obsolete M001 status language.
11. `pnpm verify` passes from a clean checkout after all changes.
12. Technical debt and roadmap records are reconciled; no new debt is left without a disposition.
13. Completion report includes commits, commands, test outcomes, coverage figures and known residual limitations.

## 7. Verification requirements

Mandatory:
- `pnpm verify`
- Generator reproducibility command/test, runnable offline.
- Explicit negative test of coverage threshold enforcement.
- Explicit negative test of generated-output drift detection.
- Documentation/catalogue reconciliation tests.
- Clean-checkout CI run.

The sprint specifications may add narrower commands. No sprint may waive the full verification requirement at milestone close.

## 8. Dependencies and release gates

- M006 is the accepted implementation baseline.
- M008 supplies the quality-control architecture and evidence taxonomy; M010 does not supersede M008 or claim to complete WP008.4.
- M009 may proceed independently; M010 must not alter its package boundary or security model.
- M007 production release must require both M008 acceptance and M010 acceptance. M010 does not remove M008's live-verification requirement.

## 9. Risks

| Risk | Mitigation |
|---|---|
| Coverage thresholds expose existing shortfalls | Treat as real quality information; add meaningful tests, do not lower thresholds reflexively |
| Generator test mutates the working tree | Run in a temporary worktree/copy and compare complete artefact manifests |
| Regeneration depends on throttled help-site access | Use archived snapshots and deterministic local inputs; network discovery remains separate |
| Documentation reconciliation becomes a manual count exercise | Derive counts from catalogue data and add assertions where practical |
| Corrected typing claims appear to reduce perceived coverage | Explain the distinction between operation coverage and model-field completeness; retain evidenced implementation counts |
| Verification time increases materially | Measure runtime and optimise test execution without removing quality gates |

## 10. Technical debt

- Reassess TD-004: coverage thresholds were configured but are not currently enforced by the mandatory verification script. It must remain open/scheduled until WP010.1 proves enforcement.
- Add no duplicate debt entry for the same issue.
- Any new issue discovered during M010 must be recorded in `milestones/technical-debt.md` with priority, disposition and target.
- Accepted limitations TD-009 and TD-010 are not reopened by this milestone.

## 11. Completion report

Append a dated report here on acceptance. Include:
- Commit references for each sprint.
- Final `pnpm verify` result.
- Coverage percentages and thresholds.
- Generator artefact manifest and reproducibility result.
- Reconciled endpoint/model completeness counts.
- Documentation files updated.
- Residual debt and explicit release implications.
