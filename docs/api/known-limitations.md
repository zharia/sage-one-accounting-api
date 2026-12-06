# Known limitations

Record every gap honestly (spec §6.1, §24). Nothing is removed from this file without evidence.

## SDK-level

| Limitation | Status | Notes |
|---|---|---|
| Live verification against the real Sage API not yet performed | pending (WP008.4) | All 162 services / 622 endpoints are implemented, typed, schema-validated and contract-tested against recorded fixtures (M003–M006 complete). Contract tests prove request/response fidelity to captured fixtures, not to the live service — live-verified status awaits WP008.4 (tracked as TD-006: sandbox credentials). Status model: [verification-levels.md](../architecture/verification-levels.md) |
| Unresolved model references keep a `z.record(z.string(), z.unknown())` fallback | by design (never guessed) | 51 references at WP008.1 close (see API-level table below); regenerate via `pnpm discover:models` when the help site allows |
| Vite+ toolchain not adopted | deliberate — evaluated, retained current toolchain | Evaluated against spec §4.4's six considerations in M008 WP008.6; decision + re-evaluation condition in [ADR-018](../architecture/adr/ADR-018-vite-plus-evaluation.md) (Vite+ 1.0 stable since 2026-09-28, MIT). Discrete tools (`tsc`, `vitest`, `eslint`, `prettier`) retained inside the Nix shell |
| Git hooks (Lefthook) absent | deferred | Tracked in `milestones/technical-debt.md` (TD-002) |

## API-level (Sage One Accounting API `2.0.0` — Discovered in M002)

| Limitation | Affected Endpoints | Classification | Notes |
|---|---|---|---|
| No public OpenAPI/Swagger specification | `/api/2.0.0/swagger/docs/v1`, `v2` | Verified (`403 Forbidden`) | Contract must be extracted from ASP.NET Web API Help Pages (`/api/2.0.0/help`) |
| OData `$filter` and `$orderby` string restriction | All 138 OData-enabled `Get` endpoints | Documented limitation | Developer Program page states: *"NOTE: Filter and Orderby will not work for string values of any kind. Specific methods are exposed to allow querying on string values where applicable."* |
| Hard maximum page size of 100 items | All 138 paged collection endpoints | Documented limitation | *"A maximum of 100 results will be returned for list methods, regardless of the parameter sent through."* |
| Strict rate & lockout limits | All endpoints | Documented limitation | 100 requests/min per user per company (1-hour IP block on HTTP 429); 20 failed login attempts/hour (24-hour username block on HTTP 429); 5,000 requests/day |
| Missing summary text on index (`"No documentation available."`) despite valid schema & sample on detail page | 44 endpoints (including `POST AccountBalance/Get`, `GET AccountBalance/GetAccountBudgetsById`, `GET AccountBalance/GetAccountBudgets`, `GET Company/Get`) | `partial` | Detail page provides full parameter tables and JSON samples; classified as `partial` in `endpoint-catalogue.json` |
| Untyped `HttpResponseMessage` model on attachment upload/download and PDF export | Attachment `Save` / `Download` endpoints, `POST CustomerStatement/Export` | `partial` | Help page renders ASP.NET `HttpResponseMessage` properties (`Version`, `Content`, `StatusCode`) rather than the wire `application/octet-stream` binary body |
| Completely undocumented internal endpoints | `PUT CoreEvents/Subscribe`, `DELETE CoreTokens/Delete`, `GET Test/Get`, `GET Test/Policy`, `POST Payroll/ReceivePayrollWebhook`, `POST SupportLoginAudit/Save` | `none` / `experimental` | No description and untyped `IHttpActionResult` / `{}` samples |
| `AccountantNoteRequestModel.Status` type contradiction | `POST AccountantNote/Save` | Documented inconsistency | Property table declares `nullable bool` while the published request/response sample sends `1` and the sister response model `AccountantNote.Status` declares `nullable integer`; the wire schema accepts both documented forms (`CONTRADICTION_OVERRIDES` in `scripts/generate/field-schema.ts`) pending live confirmation (WP008.4) |
| Model references whose help pages remain unfetched (help-site rate limiting) | See `unresolved` in `contracts/sage-api/snapshots/model-extensions.json` (50 at last re-run, 2026-11-29; was 51 at WP008.1 close) | `partial` | Unresolved references keep the `z.record(z.string(), z.unknown())` fallback and are never guessed; two fields whose published samples show scalars instead map to the evidenced primitive (`UNRESOLVED_REF_OVERRIDES` in `scripts/generate/field-schema.ts`: `BASReport.TaxReportingType`, `TakeOnAccountBalance.AccountType`); re-run `pnpm discover:models` (resumable, checkpointed) when the help site allows, then regenerate — the 2026-11-29 re-run resolved `SecretarialShareClass`, `SecretarialShareholder` and `TakeOnBalanceAccountType` but was otherwise throttled (249 error pages) |
| Create-on-absent-`ID` behaviour of `POST Customer/Save` undocumented | `POST Customer/Save` | `none` | Help page (accessed 2026-12-04) and captured fixture never state what an absent/zero `ID` does (the sample request includes `ID`); MCP therefore exposes update-only (`customers.prepare_update` requires a positive `ID`) and removed the S03 pre-registered `customers.prepare_create`/`customers.commit_create` names — see `docs/mcp/mutations.md` |
| Invoice "draft" status undocumented | `POST TaxInvoice/Save`, `POST TaxInvoice/Submit` | `none` | API 2.0.0 help pages document no draft lifecycle, and invoice submission is out of scope by default for M009 (milestone spec §7.2); the S03 pre-registered `invoices.prepare_draft`/`invoices.commit_draft` names were removed from the MCP permission registry — see `docs/mcp/mutations.md` |
