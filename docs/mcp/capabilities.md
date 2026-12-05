# MCP capability matrix — tools and resources (M009-S02/S04)

> **Status:** implemented in `@bytemoney/sage-one-accounting-mcp` (M009-S02
> read-only catalogue; M009-S04 controlled mutations — see
> [`mutations.md`](mutations.md)).
> **Evidence level of every entry below: `fixture-verified`.** 622/622 catalogue
> endpoints have captured contract fixtures (synthetic Sage help-page samples,
> `sourceUrl` recorded per fixture). **`live-verified` = 0** — live verification
> is gated behind M008/WP008.4 and must never be inferred from this document.

This document is the capability-to-SDK-operation matrix required by
`milestones/sprints/M009-S02-read-only-capabilities.md` (task 1) and the
capability documentation required by task 9. Every registered tool and resource
is listed with its SDK method, wire route, schemas, pagination bounds,
evidence and known limitations. Candidates that were evaluated and **excluded**
are listed with reasons.

Scope boundary: the ten read tools and five resources below are **read-only**;
the three controlled-mutation tools (`customers.prepare_update`,
`customers.commit_update`, `operations.get`) are documented in
[`mutations.md`](mutations.md) (prepare → validate → authorize → commit →
verify, never a blind retry). Identity/authorization context wrapping every
call is implemented (M009-S03, [`security.md`](security.md)); the remote
(Streamable HTTP) transport (M009-S05) serves the identical registry
([`deployment.md`](deployment.md)).

## Conventions (apply to every capability)

| Concern | Rule |
|---|---|
| Tool naming | `<resource>.<verb>` lowercase (`accounts.list`, `reports.profit_and_loss`) |
| Annotations | read tools and `operations.get`: `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, `openWorldHint: true`. The two mutation tools carry distinct annotations (`mutations.md`: prepare non-readOnly/non-destructive/non-idempotent; commit destructive/non-idempotent) |
| Inputs | Zod **strict** objects — unknown fields fail MCP input validation before any upstream request; no raw OData, no arbitrary route/URL/HTTP input ever |
| Pagination input | `top` integer 1–100 (default 100), `skip` integer ≥ 0 (default 0). Max 100 because Sage hard-caps list results at 100 ("A maximum of 100 results will be returned for list methods, regardless of the parameter sent through", `docs/api/known-limitations.md`); default 100 matches the SDK's own `DEFAULT_PAGE_SIZE` (`src/types/index.ts`) |
| Filter input | only `active?: boolean` on accounts/customers/suppliers, expressed as the exact-match OData term `Active eq true|false`. Sage does not support `$filter`/`$orderby` on string values, so no other filter is offered |
| Outputs | per-entity Zod **allowlist projections** — parsing strips every wire field not listed, so raw upstream payloads are never leaked; unknown/extra fields are dropped, nulls preserved |
| Financial values | amounts, dates and identifiers pass through verbatim (never rounded, reformatted or parsed into money types) |
| Success result | `content[0].text` = pretty JSON; `structuredContent` = the parsed output object (primary contract, mirrors the advertised `outputSchema`) |
| Failure result | tools never throw across the protocol boundary: `isError: true`, `content[0].text` = sanitised message, `structuredContent` = `{ ok: false, error: { code, message, retryable, … } }` (stable codes below) |
| Evidence language | `fixture-verified` (contract fixture + documented route), never "live" |

### Stable error codes (`structuredContent.error.code`)

| Code | Raised when | Retryable |
|---|---|---|
| `VALIDATION_ERROR` | input rejected by the tool's Zod schema, or an unsupported field request raised before any upstream call | no |
| `AUTHENTICATION_ERROR` | SDK `SageAuthenticationError` (401) | no |
| `AUTHORIZATION_ERROR` | SDK `SageAuthorizationError` (403) | no |
| `NOT_FOUND` | SDK `SageNotFoundError` | no |
| `RATE_LIMITED` | SDK `SageRateLimitError` (includes `retryAfterSeconds` when the SDK surfaced one) | yes |
| `UPSTREAM_ERROR` | SDK `SageApiError`/`SageConflictError`/`SageResponseError`/`SageNetworkError`, or an upstream response that failed response-projection | yes / no respectively |
| `TIMEOUT` | SDK `SageTimeoutError` | yes |
| `CANCELLED` | reserved for request cancellation (no cancellation wiring in S02) | no |
| `NOT_CONFIGURED` | the server was started without Sage credentials (no client), or no trusted security context was resolved | no |
| `OUTPUT_TOO_LARGE` | the serialised result exceeded `maxOutputBytes` (default 1 000 000) | no |
| `INTERNAL_ERROR` | configuration or unknown failures (generic message only; never a stack or raw payload) | no |
| `OPERATION_NOT_FOUND` | operation id unknown to this process (never prepared here, evicted, or lost to a restart) — M009-S04 | no |
| `OPERATION_EXPIRED` | approval window elapsed before the commit claimed the record (nothing was sent) — M009-S04 | no |
| `OPERATION_CONFLICT` | state conflict: replay of a terminal record, concurrent commit, invalid transition, store full — M009-S04 | no |
| `OPERATION_INTEGRITY_ERROR` | stored operation payload failed hash verification (nothing was sent) — M009-S04 | no |
| `OUTCOME_UNKNOWN` | upstream response lost or ambiguous; reconcile via `operations.get`, never by re-committing — M009-S04 | no |

Tool results additionally carry guard-side denials raised **before** any
upstream call: `AUTHENTICATION_ERROR` (expired security context),
`AUTHORIZATION_ERROR` (unregistered capability, scope not granted, company
binding mismatch) and `RATE_LIMITED` (request window exhausted, with
`retryAfterSeconds`) — see [`security.md`](security.md) for the precheck
order and audit reasons.

All messages pass through the SDK's `sanitizeErrorMessage` plus bare
`key=value` secret-pair redaction (`password=`, `token=`, `apikey=` …);
stacks are never included, and resource errors are re-thrown without a
`cause` so no unsanitised upstream data can be logged from a cause chain.

**Resource reads have no `isError` channel in MCP** (it exists only for tool
results): a failed `resources/read` surfaces as a JSON-RPC error whose message
is the same sanitised text. Stable codes therefore apply to tool results;
this is an MCP protocol limitation, not an omission.

## Tools (13 registered — 10 read-only below, 3 mutations in [`mutations.md`](mutations.md))

### `company.get_current`

| | |
|---|---|
| SDK method | `client.company.current(options?)` |
| Route | `GET /Company/Current` |
| Input | none (strict empty object) |
| Output schema | `CompanyProfileSchema` — allowlist projection of `CompanySchema` (`ID`, `Name`, `Email`, `CurrencySymbol`, `CurrencyId`, `Country`, `CountryId`, `Status`, `RegistrationNumber`, `TaxNumber`, address and financial-year-start fields) |
| Evidence | fixture-verified — `contracts/fixtures/Company/GET-Company-Current.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Company-Current) |
| Limitations | returns the company the configured credentials are bound to (one `companyId` per client); no cross-company listing (see exclusions) |

### `accounts.list`

| | |
|---|---|
| SDK method | `client.accounts.list({ odata: { $top, $skip, $filter? } })` |
| Route | `GET /Account/Get` |
| Input | `top` (1–100, default 100), `skip` (≥ 0), `active?: boolean` (server-side `Active eq`) |
| Output schema | `{ items: AccountSchema[], pagination }` — `AccountSchema` projects `ID`, `Name`, `Active`, `Balance`, `Description`, `ReportingGroupId`, `AccountType`, `UnallocatedAccount`, `IsTaxLocked`, `DefaultTaxTypeId`, `Created`, `Modified` |
| Evidence | fixture-verified — `contracts/fixtures/Account/GET-Account-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Account-Get) |
| Limitations | only the boolean `Active` filter is expressible (Sage rejects string `$filter`); `select`/`$orderby` are not exposed |

### `accounts.get`

| | |
|---|---|
| SDK method | `client.accounts.get(id)` |
| Route | `GET /Account/Get/{id}` |
| Input | `id` (positive integer) |
| Output schema | `AccountSchema` (same projection as `accounts.list`) |
| Evidence | fixture-verified — `contracts/fixtures/Account/GET-Account-Get-id.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Account-Get-id) |
| Limitations | none beyond the shared projection rules |

### `customers.list`

| | |
|---|---|
| SDK method | `client.customers.list({ odata: { $top, $skip, $filter? } })` |
| Route | `GET /Customer/Get` |
| Input | `top` (1–100, default 100), `skip` (≥ 0), `active?: boolean` |
| Output schema | `{ items: CustomerSchema[], pagination }` — `CustomerSchema` projects `ID`, `Name`, `TaxReference`, `ContactName`, `Telephone`, `Mobile`, `Email`, `WebAddress`, `Active`, `Balance`, `CreditLimit`, `CurrencyId`, `CurrencySymbol`, `CityId`, `Created`, `Modified` |
| Evidence | fixture-verified — `contracts/fixtures/Customer/GET-Customer-Get_includeSalesRepDetails.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Customer-Get_includeSalesRepDetails) |
| Limitations | `includeSalesRepDetails` is not exposed (display detail not needed for the read-only contract) |

### `customers.get`

| | |
|---|---|
| SDK method | `client.customers.get(id)` |
| Route | `GET /Customer/Get/{id}` |
| Input | `id` (positive integer) |
| Output schema | `CustomerSchema` (same projection as `customers.list`) |
| Evidence | fixture-verified — `contracts/fixtures/Customer/GET-Customer-Get-id.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Customer-Get-id) |

### `suppliers.list`

| | |
|---|---|
| SDK method | `client.suppliers.list({ odata: { $top, $skip, $filter? } })` |
| Route | `GET /Supplier/Get` |
| Input | `top` (1–100, default 100), `skip` (≥ 0), `active?: boolean` |
| Output schema | `{ items: SupplierSchema[], pagination }` — `SupplierSchema` projects `ID`, `Name`, `TaxReference`, `ContactName`, `Telephone`, `Mobile`, `Email`, `WebAddress`, `Active`, `Balance`, `CreditLimit`, `CurrencyId`, `CurrencySymbol`, `Created`, `Modified` |
| Evidence | fixture-verified — `contracts/fixtures/Supplier/GET-Supplier-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Supplier-Get) |

### `suppliers.get`

| | |
|---|---|
| SDK method | `client.suppliers.get(id)` |
| Route | `GET /Supplier/Get/{id}` |
| Input | `id` (positive integer) |
| Output schema | `SupplierSchema` (same projection as `suppliers.list`) |
| Evidence | fixture-verified — `contracts/fixtures/Supplier/GET-Supplier-Get-id.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Supplier-Get-id) |

### `invoices.list`

| | |
|---|---|
| SDK method | `client.invoices.list({ odata: { $top, $skip } })` (`invoices` is the SDK alias of `taxInvoices`) |
| Route | `GET /TaxInvoice/Get` |
| Input | `top` (1–100, default 100), `skip` (≥ 0) |
| Output schema | `{ items: InvoiceSchema[], pagination }` — header-only projection (`ID`, `DocumentNumber`, `Date`, `DueDate`, `Reference`, `Status`, `StatusId`, `Paid`, `Inclusive`, `Discount`, `Exclusive`, `Tax`, `Rounding`, `Total`, `AmountDue`, `CustomerId`, `CustomerName`, `UID`, `Printed`, `Created`, `Modified`) |
| Evidence | fixture-verified — `contracts/fixtures/TaxInvoice/GET-TaxInvoice-Get_includeDetail_includeCustomerDetails.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-TaxInvoice-Get_includeDetail_includeCustomerDetails) |
| Limitations | **no server-side filter** — the invoice wire model has no `Active` (or other safe filterable) field, so no filter can be expressed faithfully; `includeDetail`/`includeCustomerDetails` are not exposed on the list (lines are available via `invoices.get`) |

### `invoices.get`

| | |
|---|---|
| SDK method | `client.invoices.get(id)` |
| Route | `GET /TaxInvoice/Get/{id}` |
| Input | `id` (positive integer) |
| Output schema | `InvoiceDetailSchema` = `InvoiceSchema` + optional `Lines: InvoiceLineSchema[]` (line projections: `ID`, `Description`, `Quantity`, `UnitPriceExclusive`, `UnitPriceInclusive`, `TaxPercentage`, `DiscountPercentage`, `Exclusive`, `Discount`, `Tax`, `Total`, `Comments`, `LineNumber`… amounts verbatim) |
| Evidence | fixture-verified — `contracts/fixtures/TaxInvoice/GET-TaxInvoice-Get-id.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-TaxInvoice-Get-id) |
| Limitations | `Lines` is optional: present only when Sage returns line data for the document |

### `reports.profit_and_loss`

| | |
|---|---|
| SDK method | `client.profitAndLoss.get(request)` |
| Route | `POST /ProfitAndLoss/Get` — a **report retrieval** POST: the SDK marks it as a read (`isFinancialMutation` is false); it changes nothing |
| Input | `ProfitAndLossInputSchema` (strict): `fromDate`, `toDate` (required, Sage wire date strings), `usePurchases?`, `displayReportingGroupDetail?`, `comparative?`, `budgetId?`, `showVariance?` — mapped to the wire `ProfitAndLossStatementRequestModel` fields `FromDate`/`ToDate`/`UsePurchases`/`DisplayReportingGroupDetail`/`Comparative`/`BudgetId`/`ShowVariance` |
| Output schema | `{ rows: ProfitAndLossRowSchema[], omittedChildren: number }` — level fields are an explicit allowlist (`ID`, `Description`, `Category`, `CategoryId`, `AccountTypeId`, `ReportingLevelType`, `AccountCategoryId`, `AccountCategoryOrder`, `AccountNumber`, `ItemReportingGroupTypeId`, `Variance`, `Total[]`, `Children[]`); nested `Children` are projected recursively, non-object children are dropped and counted in `omittedChildren` (never silently discarded) |
| Evidence | fixture-verified — `contracts/fixtures/ProfitAndLoss/POST-ProfitAndLoss-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/POST-ProfitAndLoss-Get) |
| Limitations | report rows are **not paginated** (Sage returns the whole bounded report structure for the requested period); row count is bounded by the report definition, not by a page parameter. The contract fixture samples `Children: []` only — **nested `Children` shape is schema-derived, not fixture-sampled** (projection is exercised by unit tests with synthetic nesting) |

## Resources (5 registered)

All resources are static URIs with `mimeType: "application/json"`; the JSON body
is the same allowlist projection used by the tools. List-shaped resources fetch
`top = 100`, `skip = 0` (the Sage hard cap) and include the pagination envelope
so truncation is visible (`hasMore`, `totalResults`).

| Resource URI | Name | SDK method | Route | Output | Evidence |
|---|---|---|---|---|---|
| `sage-one://company/current` | `company-profile` | `client.company.current()` | `GET /Company/Current` | `CompanyProfileSchema` | fixture-verified — `contracts/fixtures/Company/GET-Company-Current.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Company-Current) |
| `sage-one://company/tax-configuration` | `tax-configuration` | `client.taxTypes.list()` | `GET /TaxType/Get` | `{ items: TaxTypeSchema[], pagination }` (`ID`, `Name`, `Percentage`, `IsDefault`, `IsManualTax`, `Active`, `HasActivity`, `CompanyId`, `Created`, `Modified`) | fixture-verified — `contracts/fixtures/TaxType/GET-TaxType-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-TaxType-Get) |
| `sage-one://accounting/chart-of-accounts` | `chart-of-accounts` | `client.accounts.list()` | `GET /Account/Get` | `{ items: AccountSchema[], pagination }` | fixture-verified — `contracts/fixtures/Account/GET-Account-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Account-Get) |
| `sage-one://accounting/currencies` | `currencies` | `client.currencies.list()` | `GET /Currency/Get` | `{ items: CurrencySchema[], pagination }` (`ID`, `Code`, `Description`, `Symbol`) | fixture-verified — `contracts/fixtures/Currency/GET-Currency-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-Currency-Get) |
| `sage-one://accounting/financial-years` | `financial-years` | `client.financialYears.list()` | `GET /FinancialYear/Get` | `{ items: FinancialYearSchema[], pagination }` (`ID`, `YearStart`, `YearEnd`, `IsCurrentYear`, `Created`, `Modified`) | fixture-verified — `contracts/fixtures/FinancialYear/GET-FinancialYear-Get.json`, [sourceUrl](https://accounting.sageone.co.za/api/2.0.0/Help/Api/GET-FinancialYear-Get) |

**Financial periods:** Sage exposes `FinancialYear` (start/end dates,
`IsCurrentYear`); there is **no `FinancialPeriod` endpoint** in the API 2.0.0
help documentation or the SDK, so `sage-one://accounting/financial-years`
covers the "financial-period" resource as far as the API supports it. No
period-level resource is invented.

## Excluded candidates (evaluated, not registered)

| Candidate | Reason for exclusion |
|---|---|
| `company.list_accessible` | The SDK surface offers only `CompanyService.getUserCompanyCount(): Promise<number>` (`GET /Company/GetUserCompanyCount`) — a count, not a list. The MCP client is constructed against exactly one `companyId`; listing/switching companies is an identity/isolation concern (M009-S03), not a read-only capability. No endpoint is invented to fill the name. |
| `reports.trial_balance` | The only SDK operation is `TrialBalanceService.export()` → `POST /TrialBalance/Export`, which the SDK classifies as a financial mutation (`isFinancialMutation: true`) and answers with a binary `ArrayBuffer`, not the JSON contract required for tools. No JSON `GET` trial-balance operation exists in the API 2.0.0 docs. Excluded pending a verified read-only JSON operation. |
| Raw OData / arbitrary filter / `$orderby` / `select` tools | Banned by the milestone spec (§7.1: no arbitrary route, OData fragment or raw HTTP tools) and Sage's documented `$filter`/`$orderby` string restriction. |
| Workflow prompts (month-end review, debtor review, VAT position) | Not in M009-S02: the sprint covers the tool/resource matrix, schemas, tests and documentation. Prompts are optional milestone features (§7.4) and are **not in S02** — the server advertises no `prompts` capability. |
| `includeDetail` / `includeSalesRepDetails` / `includeCustomerDetails` flags | Not exposed in S02: they expand payloads without changing the read-only contract; `invoices.get` already returns lines. Revisit with a demonstrated need. |

## Verification coverage

- Protocol: initialize advertises `tools` and `resources` (both `listChanged: true`); `tools/list` returns exactly the 13 names (10 read + 3 mutation, `mutations.md`); `resources/list` returns exactly the 5 URIs above; `prompts/list` remains `-32601` (no prompts capability).
- Invalid input (out-of-range `top`, non-boolean `active`, unknown fields such as a raw `filter`) fails MCP input validation with `isError: true` and **no** upstream call.
- Not-configured (no `SAGE_*` environment) returns the stable `NOT_CONFIGURED` error envelope.
- In-memory protocol tests exercise every tool and resource against a fake SDK client; integration tests cover success, empty pages, pagination math, projection stripping and representative failure mapping; unit tests cover the error-code mapping and read-only reachability. The only mutating SDK method reachable through the registry is `customers.save`, and only via `customers.commit_update` inside the guarded prepare → commit lifecycle (`mutations.md`); `delete`, `create`, document submission and every other mutating method remain unreachable.
- Evidence for all operations remains `fixture-verified`; live verification is pending WP008.4.
