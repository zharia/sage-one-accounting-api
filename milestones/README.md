# Milestones

Development planning lives here (spec §22). Nothing about planning lives elsewhere.

## Contents

| File | Purpose |
|---|---|
| [roadmap.md](./roadmap.md) | Dependencies, current status and release progression M001 → M011 |
| [release-plan.md](./release-plan.md) | SDK versioning and release gates |
| [technical-debt.md](./technical-debt.md) | Tracked debt with priorities and dispositions |
| [milestones/](./milestones/) | Per-milestone specs (objective, scope, tasks, tests, docs, acceptance, risks, debt) |
| [sprints/](./sprints/) | Sprint specs split out of milestones |

## Rules

- Stable identifiers: M001…M011; sprints M00X-S0Y. Never reuse.
- Every milestone carries: objective, scope, prerequisites, deliverables, technical tasks, test requirements, documentation requirements, acceptance criteria, risks, dependencies, outstanding debt.
- **Do not overwrite completed milestone specs.** Append amendments and completion reports.
- M011 is accepted; its ontology is the semantic authority for the captured Sage API v2.0.0 contract. Remaining source gaps are recorded, not guessed.
- Dependencies are hard within the SDK production-release chain. M009 is an explicitly parallel adapter milestone after M006. M010 is an explicitly parallel engineering-quality hardening milestone; M007 requires M008 and M010 acceptance.
- Technical debt is explicit, prioritised, assigned a disposition — never implied.
- Definition of Done for the whole project: spec §27.
