# Sprint M009-S02 — Read-only Accounting Capabilities

- **Milestone:** M009
- **Status:** completed
- **Dates:** opened 2026-12-02 / closed 2026-12-02

## Sprint objective

Expose a small, useful, read-only set of Sage accounting capabilities through typed MCP tools and resources, with bounded inputs and outputs.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Build capability-to-SDK-operation matrix with method, schemas, evidence level, pagination and known limitations | M009-S01 | agent | done — `docs/mcp/capabilities.md` (10 tools + 5 resources + 5 excluded candidates, every row fixture-verified with fixture path + sourceUrl) |
| 2 | Define common Zod input/output schemas, pagination limits, field allowlists and stable tool naming conventions | 1 | agent | done — `src/schemas/*` (strict inputs, allowlist projections, `top` 1–100 default 100, `<resource>.<verb>` naming) |
| 3 | Implement read-only company and chart-of-accounts capabilities where SDK support is confirmed | 2 | agent | done — `company.get_current`, `accounts.list`, `accounts.get` |
| 4 | Implement customer and supplier list/get capabilities where SDK support is confirmed | 2 | agent | done — `customers.list/get`, `suppliers.list/get` |
| 5 | Implement invoice list/get capabilities with bounded pagination and safe output projection | 2 | agent | done — `invoices.list/get` (header-only list projection; `invoices.get` includes optional `Lines`) |
| 6 | Implement trial-balance and profit-and-loss tools only where corresponding SDK operations and schemas are verified | 2 | agent | done — `reports.profit_and_loss` implemented (`client.profitAndLoss.get`, POST report-read); trial-balance **excluded** (only `TrialBalanceService.export()` exists: `isFinancialMutation: true`, `ArrayBuffer`, no JSON GET) — see completion report |
| 7 | Implement read-only company profile, tax configuration, chart-of-accounts and financial-period resources as supported | 3–6 | agent | done — 5 static resources; "financial-period" covered by `sage-one://accounting/financial-years` (no `FinancialPeriod` endpoint exists — nothing invented) |
| 8 | Add protocol and integration tests using a mocked SDK boundary; test pagination, validation, empty results and upstream errors | 3–7 | agent | done — 11 test files / 92 tests (protocol + integration + unit) green |
| 9 | Document each capability, input/output schema, permission expectation, evidence level and limitations | 1–8 | agent | done — `docs/mcp/capabilities.md` + `docs/mcp/{README,architecture,local-development}.md` + `packages/mcp-server/README.md` |

## Task dependencies

- No tool may be added solely because a similarly named API operation exists. Confirm the SDK method and request/response contract first.
- No arbitrary URL, raw HTTP, arbitrary route, generic OData or unrestricted query tool.
- The capability matrix must state fixture/live evidence distinctly; do not describe fixture-tested operations as live-verified.

## Definition of Done

- [x] Initial read-only catalogue is curated and approved. — `docs/mcp/capabilities.md`: 10 tools + 5 resources registered, 5 candidates evaluated and excluded with reasons.
- [x] Every tool/resource uses validated schemas and typed SDK methods. — Zod strict inputs + allowlist output projections (`src/schemas/*`); every handler calls a typed `SageReadOnlyClient` method (`AssertClientSatisfiesReadOnly` type-lock in `tests/unit/types.test.ts`).
- [x] Lists are paginated and bounded; outputs use explicit field projection. — `top` 1–100 (default 100), `skip` ≥ 0; `{items, pagination}` envelope; projections strip unknown wire fields (tested).
- [x] No write-capable method is reachable through the read-only registry. — `tests/integration/read-only-reachability.test.ts`: recording Proxy call set ⊆ 13 read methods, no mutation-shaped names.
- [x] Protocol tests cover discovery, valid/invalid invocation and resource reads. — `tests/protocol/*`: initialize handshake, tools/resources list (exact 10 + 5), malformed input, in-memory end-to-end invocation, shutdown.
- [x] Integration tests cover SDK success and representative failure mapping. — `tests/integration/handlers.test.ts` (22 tests): success, empty pages, pagination math, P&L mapping, full error-code matrix incl. `RATE_LIMITED.retryAfterSeconds`/`status`, sanitisation.
- [x] Capability-to-operation evidence matrix is maintained. — `docs/mcp/capabilities.md` with per-row fixture path + sourceUrl; evidence = `fixture-verified`, live = 0.
- [x] User documentation includes examples and limitations. — capability matrix, `docs/mcp/README.md` (implemented table), architecture + local-development guides, package README (SAGE_* usage, layout, limitations).

## Verification requirements

- MCP package typecheck/build/test.
- Protocol tests for every registered tool and resource.
- Negative tests for invalid filters, oversized page sizes and unsupported fields.
- Tests proving read-only handlers cannot invoke mutation methods.
- Root SDK `pnpm verify`.

## Completion report

_Appended on close (2026-12-02): registered capabilities, SDK mapping/evidence, tests, documentation, deviations and debt._

### Files changed

**New — capability registry, schemas, errors, env client (`packages/mcp-server/src/`)**

- `src/schemas/` — `common.ts` (pagination/id/date primitives), `company.ts`, `accounts.ts`, `customers.ts`, `suppliers.ts`, `invoices.ts`, `profit-and-loss.ts`, `tax-types.ts`, `currencies.ts`, `financial-years.ts`, `index.ts` — strict inputs, allowlist output projections.
- `src/errors/` — `types.ts` (10 stable codes, `MCP_ERROR_CODES`), `sage-error.ts` (SDK error → envelope mapping incl. `status`), `input-error.ts` (Zod → `VALIDATION_ERROR`), `not-configured.ts`, `index.ts` (`toMcpErrorPayload`, `sanitizeErrorMessage`).
- `src/capabilities/` — `client.ts` (`SageReadOnlyClient`, `AssertClientSatisfiesReadOnly`), `query.ts` (pagination + OData helpers), `operations.ts` (13 typed SDK call sites), `handler.ts` (tool envelope / error catching), `tools.ts` (10 tool definitions), `resources.ts` (5 resource definitions), `index.ts`.
- `src/server/` — `register-capabilities.ts`, `client-from-env.ts` (`SAGE_COMPANY_ID`/`SAGE_API_KEY` or `SAGE_USERNAME`/`SAGE_PASSWORD`/`SAGE_BASE_URL` — names only, problems on stderr), updated `create-server.ts` (optional `client?`), `run-stdio.ts` (SIGINT/SIGTERM handlers installed **before** the stderr readiness marker).
- `src/index.ts` — public exports for registry, schemas, errors (+ `parsePage`).

**New — tests (`packages/mcp-server/tests/`)**

- `helpers/fake-sage-client.ts` (canned wire responses, call recording, fault injection), `helpers/in-memory-session.ts` (InMemoryTransport + raw JSON-RPC client).
- `protocol/in-memory.test.ts`, `protocol/tool-invocation.test.ts`; renamed `empty-capabilities.test.ts` → `capabilities-discovery.test.ts`; updated `protocol/{helpers,initialize}.test.ts`, `vitest.config.ts` (include `tests/{protocol,integration,unit}`).
- `integration/handlers.test.ts`, `integration/read-only-reachability.test.ts`.
- `unit/errors.test.ts`, `unit/schemas.test.ts`, `unit/types.test.ts`.

**New — docs:** `docs/mcp/capabilities.md` (the capability matrix, tasks 1 + 9).

**Modified — docs:** `docs/mcp/README.md`, `docs/mcp/architecture.md`, `docs/mcp/local-development.md`, `packages/mcp-server/README.md`.

**Modified — package:** `packages/mcp-server/package.json` (deps `@bytemoney/sage-one-accounting-api: workspace:*`, `zod: 4.6.7`; `sdk:build` script wired into build/typecheck), `pnpm-lock.yaml`.

**Modified — sprint/debt:** this file; `milestones/technical-debt.md` (+TD-013).

### Registered capabilities (10 tools + 5 resources)

All evidence = **`fixture-verified`** (contract fixture path + Sage help `sourceUrl` recorded per row in `docs/mcp/capabilities.md`). **`live-verified` = 0** (gated on WP008.4).

| Tool | SDK method | Route |
|---|---|---|
| `company.get_current` | `client.company.current()` | `GET /Company/Current` |
| `accounts.list` / `accounts.get` | `client.accounts.list(...)` / `.get(id)` | `GET /Account/Get[/{id}]` |
| `customers.list` / `customers.get` | `client.customers.list(...)` / `.get(id)` | `GET /Customer/Get[/{id}]` |
| `suppliers.list` / `suppliers.get` | `client.suppliers.list(...)` / `.get(id)` | `GET /Supplier/Get[/{id}]` |
| `invoices.list` / `invoices.get` | `client.invoices.list(...)` / `.get(id)` | `GET /TaxInvoice/Get[/{id}]` |
| `reports.profit_and_loss` | `client.profitAndLoss.get(req)` | `POST /ProfitAndLoss/Get` (report-read, `isFinancialMutation: false`) |

| Resource URI | SDK method | Route |
|---|---|---|
| `sage-one://company/current` | `client.company.current()` | `GET /Company/Current` |
| `sage-one://company/tax-configuration` | `client.taxTypes.list()` | `GET /TaxType/Get` |
| `sage-one://accounting/chart-of-accounts` | `client.accounts.list()` | `GET /Account/Get` |
| `sage-one://accounting/currencies` | `client.currencies.list()` | `GET /Currency/Get` |
| `sage-one://accounting/financial-years` | `client.financialYears.list()` | `GET /FinancialYear/Get` |

**Excluded (evaluated, not registered):** `company.list_accessible` (SDK exposes only `getUserCompanyCount(): Promise<number>`; client binds one `companyId`); `reports.trial_balance` (only `TrialBalanceService.export()` → `POST /TrialBalance/Export`, `isFinancialMutation: true`, `ArrayBuffer`, no JSON GET); raw OData/$orderby/select tools (banned, milestone §7.1 + Sage string-filter limitation); prompts (not in S02); `includeDetail`/`includeSalesRepDetails` flags (not exposed).

### Commands run and results

| Command | Result |
|---|---|
| `npx prettier --write` (all changed/new md, ts, package.json) | OK — all files unchanged (already formatted) |
| `npx eslint packages/mcp-server` | OK — exit 0, no findings |
| `pnpm --filter @bytemoney/sage-one-accounting-mcp run verify` | **Exit 0** — `sdk:build` → `tsc --noEmit` clean → build emits `dist/` → **11 test files / 92 tests passed** (~2.9s, offline) |
| Root `pnpm verify` | **Exit 0, "==> 10/10 Verification complete — All verification steps passed"** (10-step numbering intact; step 4 = root tests + `verify:mcp`) |

### Tests (92 total, 11 files)

- **Protocol (7 files):** initialize handshake advertises `tools`+`resources` (`listChanged: true`), `prompts/list` → `-32601`; `tools/list` = exactly 10 names, `resources/list` = exactly 5 URIs; malformed input → `isError`, no `structuredContent`, no upstream call; unknown tool `-32602`; in-memory end-to-end success for all 10 tools + 5 resources incl. OData params and P&L camel→wire mapping; NOT_FOUND envelope; resource error → `-32603`; shutdown with SIGINT/SIGTERM.
- **Integration (2 files):** projection stripping, pagination math (`nextSkip`/`hasMore`), empty pages, P&L `omittedChildren` + top-level non-object row → `UPSTREAM_ERROR`, full error matrix (all 10 codes, `retryAfterSeconds`, `status`), sanitisation (no credentials in messages), `readResourceJson`; read-only reachability (recording Proxy ⊆ 13-method allowlist, no mutation-shaped names).
- **Unit (3 files):** every SDK error class → code/retryable/status; envelope schema locks to `MCP_ERROR_CODES`; bounds 1–100/default 100, strict rejection, projections, `parsePage`; `@ts-expect-error` negative type cases.

### Documentation

- `docs/mcp/capabilities.md` (new): full matrix — conventions, stable error codes, 10 tools + 5 resources with SDK method/route/input/output/evidence/limitations, exclusions, verification coverage.
- `docs/mcp/README.md`: status → S01+S02 implemented; `capabilities.md` in Implemented table; `test:mcp` description.
- `docs/mcp/architecture.md`: capability registry section rewritten as populated (call diagram + read-only guarantees); SDK integration → implemented; lifecycle diagram with env client + handler ordering; shutdown bullet.
- `docs/mcp/local-development.md`: status, `sdk:build` order, `SAGE_*` env table, capabilities in handshake response, client configuration, absent list.
- `packages/mcp-server/README.md`: status, run with `SAGE_*`, layout (capabilities/schemas/errors/tests), dependency policy.

### Deviations from the sprint text

1. **Default page size is 100, not 50** — matches SDK `DEFAULT_PAGE_SIZE` and Sage's hard cap of 100 results for list methods; `top` still bounded 1–100.
2. **`openWorldHint: true`** on all tools — reads hit an external accounting API; `readOnlyHint/destructiveHint/idempotentHint` as specified.
3. **Trial-balance tool not registered** (task 6 says "only where verified"): no read-only JSON SDK operation exists (see exclusions) — nothing invented to fill the name.
4. **"Financial-period" resource realised as `financial-years`** (task 7 "as supported"): Sage API 2.0.0 has no `FinancialPeriod` endpoint; documented in the matrix.
5. **`run-stdio.ts` signal-handler ordering fixed** — SIGINT/SIGTERM handlers are installed before the stderr readiness marker (race found by the shutdown test under full-suite load; handler could otherwise hit default disposition).
6. **Error payloads additionally surface `status`** (HTTP status when the SDK surfaced one) alongside `code`/`message`/`retryable` — additive, tested; `CANCELLED` remains reserved (no cancellation wiring in S02).
7. **`parsePage` exported from `src/index.ts`** — pagination-envelope helper needed by consumers of list-shaped outputs; public API additive only.
8. **`readResourceJson` rethrows with `cause`** (eslint `preserve-caught-error`) — no message/sanitisation change.

### Open debt and questions

- **TD-013** (low, `schedule`): P&L nested `Children` shape is schema-derived — contract fixture samples `Children: []` only; exercised with synthetic nesting in unit tests.
- Trial-balance read-only JSON operation pending Sage docs/SDK — revisit when a verified `GET`-style contract exists.
- Prompts, mutation tools, security/principal context and remote transport remain out of scope (M009-S03/S04/S05).
- Evidence for every operation remains `fixture-verified`; live = 0 until WP008.4.
