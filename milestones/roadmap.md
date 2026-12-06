# Roadmap

Spec §26. Dependencies are strict for the SDK production-release chain. M009 is an adapter workstream built on the accepted M006 SDK baseline; it may develop in parallel with M008 and M010, but its production release remains gated by M008 and its own security acceptance. M010 is an engineering-quality hardening workstream; M007 requires both M008 and M010 acceptance.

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
   +--------+-------------------------------+
   |                    |                   |
   v                    v                   v
M008 Quality and        M009 Sage Accounting MCP  M010 Engineering Quality
production assurance    Service                    Hardening
(in progress; WP008.4   (five sprints complete;    (planned; four sprints)
live verification       private / unpublished)     |
remains)                 |                          |
   |                     |                          |
   +---------------------+--------------------------+
                         |
                         v
                 M007 Production readiness
                 (1.0 SDK release; requires
                  M008 + M010 acceptance)
                         |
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
| M009 | Independently packaged MCP server exposing curated, secured accounting capabilities |
| M010 | Enforced quality gates, reproducible code generation and accurate implementation/coverage claims |
| M007 | Production-ready SDK and stable `1.0.0` release |

## M011 — Formal ontology and semantic assurance

M011 — Formal ontology and semantic assurance — is **accepted and merged to main** (2026-12-06; [PR #19](https://github.com/zharia/sage-one-accounting-api/pull/19), merge commit [f3664ab](https://github.com/zharia/sage-one-accounting-api/commit/f3664ab)). The accepted ontology covers 25 supporting concepts, 162 services, 622 operations, 226 resource models, 23 enumerations, 2,711 properties and 125 API schema records. It includes 44 endpoint-response-derived models and two models recovered from public ResourceModel field tables, with explicit provenance. The remaining references are intentionally unresolved: three operation-schema references across BankAccountTransactionListingDetail and TransactionListingDetail, and four resource-property references (BankAccountTransactionListingDetail, TransactionListingDetail, HttpContent, HttpMethod). These are source-recovery exceptions, not permission to invent schemas. Revisit only when primary evidence becomes available. The ontology is scoped to captured public Sage One Accounting API v2.0.0; it is not a universal accounting ontology. M011 does not establish live compatibility, which remains M008 WP008.4. See [M011 specification](./milestones/M011-formal-ontology.md), [ontology guide](../docs/ontology/README.md) and [ADR-023](../docs/architecture/adr/ADR-023-formal-ontology.md).

## Current status

- **M001–M006:** accepted (2026-11-21).
- **M008:** in progress. WP008.1–008.3, WP008.2R, WP008.5 and WP008.6 are recorded complete; WP008.4 live verification remains gated on dedicated owner sandbox credentials (TD-006). See [M008 specification](./milestones/M008-production-quality-control.md).
- **M009:** all five sprints complete (S05 closed 2026-12-05): independent package, stdio + Streamable HTTP transports, curated capabilities, security/acceptance suite, controlled mutations, deployment docs and release preflight. The package stays **private and unpublished**. M009 implementation is complete; validate its live integration only within M008 WP008.4 and retain the existing production/security gates. See [M009 specification](./milestones/M009-sage-accounting-mcp.md) and the [M009-S05 release review](./sprints/M009-S05-remote-release.md).
- **M010:** planned and next engineering workstream. Four sprints address mandatory coverage enforcement, full generator reproducibility, documentation truth and integrated assurance. It does not replace M008 live verification. M007 requires M010 acceptance. See [M010 specification](./milestones/M010-engineering-quality-hardening.md).
- **M011:** accepted (2026-12-06; PR #19 merged to main). No further ontology expansion is scheduled without new primary evidence.
- **M007:** SDK production release; follows acceptance of M008 and M010.

## M009 sprint sequence

| Sprint | Scope | Dependency |
|---|---|---|
| [M009-S01](./sprints/M009-S01-mcp-foundation.md) | Architecture, package boundary, official MCP SDK, stdio foundation | M006 accepted |
| [M009-S02](./sprints/M009-S02-read-only-capabilities.md) | Curated read-only tools and resources | S01 |
| [M009-S03](./sprints/M009-S03-security-isolation.md) | Identity, authorization, tenant/company isolation, audit | S01; required before deployable capabilities |
| [M009-S04](./sprints/M009-S04-controlled-mutations.md) | Prepare/authorize/commit/verify mutations | S02 + S03 + relevant M008 live evidence |
| [M009-S05](./sprints/M009-S05-remote-release.md) | Streamable HTTP, deployment, consumer test and independent release | S03; production gated by M008 |

## M010 sprint sequence

| Sprint | Scope | Dependency |
|---|---|---|
| [M010-S01](./sprints/M010-S01-enforced-quality-gates.md) | Enforce coverage thresholds in mandatory verification | M006 baseline |
| [M010-S02](./sprints/M010-S02-generator-reproducibility.md) | Execute generator and compare complete deterministic artefacts | M006 generator baseline |
| [M010-S03](./sprints/M010-S03-documentation-truth-and-coverage.md) | Reconcile typing claims, evidence levels, coverage counts and architecture docs | Source-of-truth audit |
| [M010-S04](./sprints/M010-S04-integrated-assurance-and-closeout.md) | Clean-checkout integration, negative-path tests and closeout | S01 + S02 + S03 |

## Recommended execution sequence

The project has completed its broad implementation, MCP adapter and formal ontology foundations. The remaining work is evidence and release assurance, not another round of speculative feature expansion.

1. **M008 WP008.4 — live Sage verification (critical blocker).** Obtain a dedicated owner-controlled sandbox/test company and credentials. Extend the opt-in live suite beyond authentication/company listing to a controlled, non-destructive read workflow and a carefully bounded customer/invoice lifecycle where the live API semantics permit it. Verify request/response shape, identifiers, pagination/filtering, tax/totals and error handling. Do not assume customer creation or invoice draft semantics that the public API does not document. Any mutation must have explicit preconditions, unique test data, cleanup/reconciliation, and a recorded outcome. No production-account experimentation.
2. **M010 S01–S04 — engineering quality hardening.** Enforce the existing coverage thresholds in pnpm verify (85% statements, 70% branches, 85% functions, 85% lines); prove enforcement with a negative test. Execute the real generator and compare the complete generated artefact set deterministically; prove drift detection with a negative test. Reconcile documentation claims and complete integrated clean-checkout assurance. Do not lower thresholds or hand-edit generated outputs to obtain a pass.
3. **M011 — retain the accepted ontology; source recovery only.** The four model-property references and three operation-schema references remain explicit unknowns. Revisit only when Sage primary documentation or controlled live evidence supports resolution. Do not invent nested structures, framework types or business semantics. Do not broaden the ontology beyond the captured API contract.
4. **M009 — validate integration evidence under M008.** M009's five implementation sprints are complete, but its package remains private/unpublished. Exercise only supported capabilities against the sandbox where WP008.4 prerequisites and safety controls allow; preserve fixture/live evidence distinctions and mutation safeguards.
5. **M007 — production release.** Begin only after M008 and M010 are formally accepted, release gates and technical debt are reviewed, package-consumer verification succeeds, and stable release evidence is recorded. M011 acceptance alone does not authorise a 1.0 release.

### Live verification workflow boundary

The current live smoke harness proves only the narrow authentication and company-listing path. It must not be described as customer/invoice lifecycle verification. Customer creation semantics for POST Customer/Save and an invoice draft lifecycle are currently undocumented; tests and MCP capabilities must not encode guessed behaviour. Start with read-only workflows and add mutation tests only where the API contract, sandbox and recovery procedure justify them.
## Risk register (top)

| Risk | Milestone | Mitigation |
|---|---|---|
| Authentication mechanism differs from assumptions | M002 / M008 | Interface-first design; live confirmation remains explicit |
| Machine-readable Sage spec unavailable; help-page retrieval fragile | M002 / M008 | Archive snapshots, scripted retrieval, diffing and explicit unknowns |
| Decimal/wire format surprises | M008 | ADR-012 and round-trip/property tests; revisit on live contradictory evidence |
| SDK live compatibility not demonstrated | M008 / M009 | Dedicated sandbox, live test evidence and no fixture-to-live overclaim |
| Coverage thresholds expose existing test shortfalls | M010 | Add meaningful tests; do not lower thresholds to manufacture a green build |
| Generator test is incomplete or mutates source tree | M010 | Isolated offline generation, complete manifest comparison and negative tests |
| Public typing claims overstate nested model precision | M010 | Separate operation coverage from model-field completeness; derive counts from source data |
| MCP tool context leaks company data across tenants | M009 | Trusted server-side principal/company binding and adversarial isolation tests |
| MCP mutation outcome is ambiguous | M009 | No blind retry; operation state machine and `outcome_unknown` recovery |
| Workspace changes disrupt SDK package | M009 | Keep SDK at root; independent package tests and packed consumer verification |
| Scope creep before foundations are solid | all | Explicit sprint gates, capability curation and technical-debt register |
