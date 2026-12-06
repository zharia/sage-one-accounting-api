# Architecture decision records

Numbered ADRs per spec §21. Index below; files live in `../architecture/adr/`.

| ADR | Title | Status |
|---|---|---|
| [001](../architecture/adr/ADR-001-sdk-architectural-model.md) | SDK architectural model | accepted |
| [002](../architecture/adr/ADR-002-module-packaging-strategy.md) | TypeScript module and packaging strategy | accepted |
| [003](../architecture/adr/ADR-003-api-contract-discovery-generation.md) | API contract discovery and generation | accepted |
| [004](../architecture/adr/ADR-004-domain-type-strategy.md) | Domain type strategy | accepted |
| [005](../architecture/adr/ADR-005-runtime-validation-zod.md) | Runtime validation using Zod | accepted |
| [006](../architecture/adr/ADR-006-http-transport-fetch.md) | HTTP transport using Fetch | accepted |
| [007](../architecture/adr/ADR-007-authentication-architecture.md) | Authentication architecture | accepted |
| [008](../architecture/adr/ADR-008-structured-logging.md) | Structured logging | accepted |
| [009](../architecture/adr/ADR-009-error-hierarchy.md) | Error hierarchy | accepted |
| [010](../architecture/adr/ADR-010-odata-query-builder.md) | OData query builder | accepted |
| [011](../architecture/adr/ADR-011-pagination-strategy.md) | Pagination strategy | accepted |
| [012](../architecture/adr/ADR-012-financial-decimal-handling.md) | Financial decimal handling | accepted |
| [013](../architecture/adr/ADR-013-testing-architecture.md) | Testing architecture | accepted |
| [014](../architecture/adr/ADR-014-build-release-tooling.md) | Build and release tooling | accepted |
| [015](../architecture/adr/ADR-015-api-versioning-compatibility.md) | API versioning and compatibility | accepted |
| [016](../architecture/adr/ADR-016-generator-schema-fidelity.md) | Generator schema fidelity | accepted |
| [017](../architecture/adr/ADR-017-central-request-scheduler.md) | Central request scheduler | accepted (amended by WP008.2R, 2026-11-25) |
| [018](../architecture/adr/ADR-018-vite-plus-evaluation.md) | Vite+ evaluation — retain the discrete toolchain | accepted |
| [019](../architecture/adr/ADR-019-mcp-package-boundary.md) | MCP package boundary, SDK pinning and transport strategy | accepted |
| [020](../architecture/adr/ADR-020-mcp-capability-guard.md) | MCP capability guard — trusted context, fail-closed authorization, audit and limits | accepted |
| [021](../architecture/adr/ADR-021-mcp-controlled-mutations.md) | MCP controlled mutations — prepare/commit lifecycle, server-side authorization, no-blind-retry | accepted |
| [022](../architecture/adr/ADR-022-mcp-streamable-http-transport.md) | MCP Streamable HTTP — gate in front of the shared factory, server-side principals, application sessions | accepted |\n| [023](../architecture/adr/ADR-023-formal-ontology.md) | Formal ontology and evidence-governed semantics | accepted |

All ADRs above are **accepted**. ADRs 001–015 followed M002 contract
discovery and M003 core SDK implementation; 016–017 landed during M008
(WP008.1, WP008.2R); 018 discharges the ADR-014 Vite+ evaluation gate
(WP008.6); 019 establishes the M009 MCP package boundary and official
SDK pinning (M009-S01); 020 records the M009-S03 capability guard
(trusted context, fail-closed authorization, audit and limits); 021
records the M009-S04 controlled-mutation lifecycle (prepare → commit →
verify, server-side binding/integrity, no blind retry); 022 records the
M009-S05 Streamable HTTP transport (official fetch-face handler behind a
host gate, server-side principals, application sessions over
`Sage-Session-Id`).

## ADR format

Context · Problem · Options considered · Decision · Rationale · Consequences · Rejected alternatives · Status · Date.
