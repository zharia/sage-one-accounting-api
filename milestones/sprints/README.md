# Sprints

Sprints split milestones into shippable slices (spec §22).

## Rules

- IDs: M00X-S0Y (e.g. M001-S01). Stable, never reused.
- A sprint belongs to exactly one milestone and cannot outlive its acceptance.
- Every sprint has: objective, included tasks, task dependencies, Definition of Done, verification requirements, completion report.
- Do not overwrite completed sprint specs — append amendments.
- Sprint acceptance feeds the parent milestone's acceptance criteria.

## Template

Use [sprint-template.md](./sprint-template.md).

## Sprints

| Sprint | Milestone | State |
|---|---|---|
| [M009-S01](./M009-S01-mcp-foundation.md) | M009 | complete |
| [M009-S02](./M009-S02-read-only-capabilities.md) | M009 | complete |
| [M009-S03](./M009-S03-security-isolation.md) | M009 | complete |
| [M009-S04](./M009-S04-controlled-mutations.md) | M009 | complete |
| [M009-S05](./M009-S05-remote-release.md) | M009 | complete |
| [M010-S01](./M010-S01-enforced-quality-gates.md) | M010 | planned |
| [M010-S02](./M010-S02-generator-reproducibility.md) | M010 | planned |
| [M010-S03](./M010-S03-documentation-truth-and-coverage.md) | M010 | planned |
| [M010-S04](./M010-S04-integrated-assurance-and-closeout.md) | M010 | planned |

All five M009 sprints carry completion reports. Milestone acceptance and any
production release remain gated by M008 (WP008.4) and M009 §13 — see the
release-review table in the M009-S05 completion report.
