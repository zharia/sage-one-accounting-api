# Roadmap

Spec §26. Dependencies are strict for the SDK production-release chain. M009 is an adapter workstream built on the accepted M006 SDK baseline; it may develop in parallel with M008, but its production release remains gated by M008 and its own security acceptance.

```text
M001 Project foundation          (accepted 2026-11-21)
   |
   v
M002 Sage API discovery          (accepted 2026-11-21 — 162 services, 622 endpoints catalogued)
   |
   v
M003 Core SDK infrastructure     (accepted 2026-11-21)
   |
   +------------------+
   v                  v
M004 Foundational    M005 Commercial transactions
accounting domains   (accepted 2026-11-21)
(accepted 2026-11-21)
   |                  |
   +--------+---------+
            v
M006 Banking, reporting, advanced domains
(accepted 2026-11-21 — 162 services / 622 operations implemented)
            |
            +--------------------------------------+
            |                                      |
            v                                      v
M008 Quality and production assurance        M009 Sage Accounting MCP Service
(in progress; WP008.4 live verification      (planned; may begin in parallel
and residual reconciliation remain)          against SDK beta with evidence labels)
            |                                      |
            v                                      v
M007 Production readiness                    M009-S01 → S02 → S03 → S04 → S05
(1.0 SDK release)                             (MCP package; remote production
            |                                  gated by M008 + M009 security)
            +------------------+-------------------+
                               v
                    Future integration/platform work
                    (subject to separate approval)
```

## Release progression

| Milestone | User-visible outcome |
|---|---|
| M001 | Repository, toolchain, docs and CI exist; package not yet useful |
| M002 | Verified contract + coverage matrix (no SDK yet) |
| M003 | First usable client (config/auth/transport/errors) |
| M004–M006 | Expanding endpoint coverage; full discovered API surface implemented |
| M008 | Quality, operational resilience, release integrity and live API evidence |
| M007 | Production-ready SDK and stable `1.0.0` release |
| M009 | Independently packaged MCP server exposing curated, secured accounting capabilities |

## Current status

- **M001–M006:** accepted (2026-11-21).
- **M008:** in progress. WP008.1–008.3, WP008.2R, WP008.5 and WP008.6 are recorded complete; WP008.4 live verification remains gated on dedicated owner sandbox credentials (TD-006). See [M008 specification](./milestones/M008-production-quality-control.md).
- **M007:** SDK production release; follows M008.
- **M009:** all five sprints complete (S05 closed 2026-12-05): independent package, stdio + Streamable HTTP transports, curated capabilities, security/acceptance suite, controlled mutations, deployment docs and release preflight. The package stays **private** (not published). Production release remains gated by M008 live verification (WP008.4), SDK compatibility and M009 security acceptance. See [M009 specification](./milestones/M009-sage-accounting-mcp.md) and the [M009-S05 release review](./sprints/M009-S05-remote-release.md).

## M009 sprint sequence

| Sprint | Scope | Dependency |
|---|---|---|
| [M009-S01](./sprints/M009-S01-mcp-foundation.md) | Architecture, package boundary, official MCP SDK, stdio foundation | M006 accepted |
| [M009-S02](./sprints/M009-S02-read-only-capabilities.md) | Curated read-only tools and resources | S01 |
| [M009-S03](./sprints/M009-S03-security-isolation.md) | Identity, authorization, tenant/company isolation, audit | S01; required before deployable capabilities |
| [M009-S04](./sprints/M009-S04-controlled-mutations.md) | Prepare/authorize/commit/verify mutations | S02 + S03 + relevant M008 live evidence |
| [M009-S05](./sprints/M009-S05-remote-release.md) | Streamable HTTP, deployment, consumer test and independent release | S03; production gated by M008 |

## Risk register (top)

| Risk | Milestone | Mitigation |
|---|---|---|
| Authentication mechanism differs from assumptions | M002 / M008 | Interface-first design; live confirmation remains explicit |
| Machine-readable Sage spec unavailable; help-page retrieval fragile | M002 / M008 | Archive snapshots, scripted retrieval, diffing and explicit unknowns |
| Decimal/wire format surprises | M008 | ADR-012 and round-trip/property tests; revisit on live contradictory evidence |
| SDK live compatibility not demonstrated | M008 / M009 | Dedicated sandbox, live test evidence and no fixture-to-live overclaim |
| MCP tool context leaks company data across tenants | M009 | Trusted server-side principal/company binding and adversarial isolation tests |
| MCP mutation outcome is ambiguous | M009 | No blind retry; operation state machine and `outcome_unknown` recovery |
| Workspace changes disrupt SDK package | M009 | Keep SDK at root; independent package tests and packed consumer verification |
| Scope creep before foundations are solid | all | Explicit sprint gates, capability curation and technical-debt register |
