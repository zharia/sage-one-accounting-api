# Sprint M009-S02 — Read-only Accounting Capabilities

- **Milestone:** M009
- **Status:** planned
- **Dates:** opened — TBD / closed — TBD

## Sprint objective

Expose a small, useful, read-only set of Sage accounting capabilities through typed MCP tools and resources, with bounded inputs and outputs.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Build capability-to-SDK-operation matrix with method, schemas, evidence level, pagination and known limitations | M009-S01 | | not-started |
| 2 | Define common Zod input/output schemas, pagination limits, field allowlists and stable tool naming conventions | 1 | | not-started |
| 3 | Implement read-only company and chart-of-accounts capabilities where SDK support is confirmed | 2 | | not-started |
| 4 | Implement customer and supplier list/get capabilities where SDK support is confirmed | 2 | | not-started |
| 5 | Implement invoice list/get capabilities with bounded pagination and safe output projection | 2 | | not-started |
| 6 | Implement trial-balance and profit-and-loss tools only where corresponding SDK operations and schemas are verified | 2 | | not-started |
| 7 | Implement read-only company profile, tax configuration, chart-of-accounts and financial-period resources as supported | 3–6 | | not-started |
| 8 | Add protocol and integration tests using a mocked SDK boundary; test pagination, validation, empty results and upstream errors | 3–7 | | not-started |
| 9 | Document each capability, input/output schema, permission expectation, evidence level and limitations | 1–8 | | not-started |

## Task dependencies

- No tool may be added solely because a similarly named API operation exists. Confirm the SDK method and request/response contract first.
- No arbitrary URL, raw HTTP, arbitrary route, generic OData or unrestricted query tool.
- The capability matrix must state fixture/live evidence distinctly; do not describe fixture-tested operations as live-verified.

## Definition of Done

- [ ] Initial read-only catalogue is curated and approved.
- [ ] Every tool/resource uses validated schemas and typed SDK methods.
- [ ] Lists are paginated and bounded; outputs use explicit field projection.
- [ ] No write-capable method is reachable through the read-only registry.
- [ ] Protocol tests cover discovery, valid/invalid invocation and resource reads.
- [ ] Integration tests cover SDK success and representative failure mapping.
- [ ] Capability-to-operation evidence matrix is maintained.
- [ ] User documentation includes examples and limitations.

## Verification requirements

- MCP package typecheck/build/test.
- Protocol tests for every registered tool and resource.
- Negative tests for invalid filters, oversized page sizes and unsupported fields.
- Tests proving read-only handlers cannot invoke mutation methods.
- Root SDK `pnpm verify`.

## Completion report

_Appended on close: registered capabilities, SDK mapping/evidence, tests, documentation, deviations and debt._
