import type { SageReadOnlyClient } from "./client.js";
import { listRequestOptions } from "./query.js";
import {
  AccountSchema,
  CompanyProfileSchema,
  CustomerSchema,
  CurrencySchema,
  FinancialYearSchema,
  InvoiceDetailSchema,
  InvoiceSchema,
  MAX_PAGE_SIZE,
  SupplierSchema,
  TaxTypeSchema,
  parsePage,
  projectProfitAndLossRows,
} from "../schemas/index.js";
import type {
  Account,
  AccountsListInput,
  CompanyProfile,
  Customer,
  CustomersListInput,
  Currency,
  EntityIdInput,
  FinancialYear,
  InvoiceDetail,
  Invoice,
  InvoicesListInput,
  ParsedPage,
  ProfitAndLossInput,
  ProfitAndLossOutput,
  Supplier,
  SuppliersListInput,
  TaxType,
} from "../schemas/index.js";

/**
 * Read-only capability operations.
 *
 * Each function performs exactly one SDK read, projects the response
 * through the entity's allowlist schema (or the pagination envelope) and
 * returns typed output. Inputs are the already-validated tool inputs
 * (MCP's input schema validates before a handler runs). No function
 * throws across the protocol boundary on its own — the handler layer
 * (`runTool`/`readResourceJson`) maps failures to stable error codes.
 *
 * These functions are exported so integration tests can exercise the
 * exact code paths the registered tool/resource callbacks run.
 *
 * @public
 */

/** Company profile for `company.get_current` and `sage-one://company/current`. */
export async function getCompanyProfile(client: SageReadOnlyClient): Promise<CompanyProfile> {
  return CompanyProfileSchema.parse(await client.company.current());
}

/** Paged accounts for `accounts.list`. */
export async function listAccounts(
  client: SageReadOnlyClient,
  input: AccountsListInput,
): Promise<ParsedPage<Account>> {
  const page = await client.accounts.list(listRequestOptions(input));
  return parsePage(page, AccountSchema, { top: input.top, skip: input.skip });
}

/** Single account for `accounts.get`. */
export async function getAccount(
  client: SageReadOnlyClient,
  input: EntityIdInput,
): Promise<Account> {
  return AccountSchema.parse(await client.accounts.get(input.id));
}

/** Paged customers for `customers.list`. */
export async function listCustomers(
  client: SageReadOnlyClient,
  input: CustomersListInput,
): Promise<ParsedPage<Customer>> {
  const page = await client.customers.list(listRequestOptions(input));
  return parsePage(page, CustomerSchema, { top: input.top, skip: input.skip });
}

/** Single customer for `customers.get`. */
export async function getCustomer(
  client: SageReadOnlyClient,
  input: EntityIdInput,
): Promise<Customer> {
  return CustomerSchema.parse(await client.customers.get(input.id));
}

/** Paged suppliers for `suppliers.list`. */
export async function listSuppliers(
  client: SageReadOnlyClient,
  input: SuppliersListInput,
): Promise<ParsedPage<Supplier>> {
  const page = await client.suppliers.list(listRequestOptions(input));
  return parsePage(page, SupplierSchema, { top: input.top, skip: input.skip });
}

/** Single supplier for `suppliers.get`. */
export async function getSupplier(
  client: SageReadOnlyClient,
  input: EntityIdInput,
): Promise<Supplier> {
  return SupplierSchema.parse(await client.suppliers.get(input.id));
}

/** Paged invoice headers for `invoices.list` (no server-side filter exists). */
export async function listInvoices(
  client: SageReadOnlyClient,
  input: InvoicesListInput,
): Promise<ParsedPage<Invoice>> {
  const page = await client.invoices.list(listRequestOptions(input));
  return parsePage(page, InvoiceSchema, { top: input.top, skip: input.skip });
}

/** Single invoice (with optional lines) for `invoices.get`. */
export async function getInvoice(
  client: SageReadOnlyClient,
  input: EntityIdInput,
): Promise<InvoiceDetail> {
  return InvoiceDetailSchema.parse(await client.invoices.get(input.id));
}

/**
 * Profit and loss report for `reports.profit_and_loss`.
 *
 * Maps the camel-case tool input onto the wire
 * `ProfitAndLossStatementRequestModel` fields, preserving absent optionals
 * as absent (never injecting defaults Sage did not ask for), then projects
 * the returned rows recursively.
 */
export async function getProfitAndLoss(
  client: SageReadOnlyClient,
  input: ProfitAndLossInput,
): Promise<ProfitAndLossOutput> {
  const raw = await client.profitAndLoss.get({
    FromDate: input.fromDate,
    ToDate: input.toDate,
    ...(input.usePurchases !== undefined ? { UsePurchases: input.usePurchases } : {}),
    ...(input.displayReportingGroupDetail !== undefined
      ? { DisplayReportingGroupDetail: input.displayReportingGroupDetail }
      : {}),
    ...(input.comparative !== undefined ? { Comparative: input.comparative } : {}),
    ...(input.budgetId !== undefined ? { BudgetId: input.budgetId } : {}),
    ...(input.showVariance !== undefined ? { ShowVariance: input.showVariance } : {}),
  });
  return projectProfitAndLossRows(raw);
}

/** `sage-one://company/tax-configuration` — first page of tax types. */
export async function readTaxConfiguration(
  client: SageReadOnlyClient,
): Promise<ParsedPage<TaxType>> {
  const page = await client.taxTypes.list(listRequestOptions({ top: MAX_PAGE_SIZE, skip: 0 }));
  return parsePage(page, TaxTypeSchema, { top: MAX_PAGE_SIZE, skip: 0 });
}

/** `sage-one://accounting/chart-of-accounts` — first page of accounts. */
export async function readChartOfAccounts(
  client: SageReadOnlyClient,
): Promise<ParsedPage<Account>> {
  return listAccounts(client, { top: MAX_PAGE_SIZE, skip: 0 });
}

/** `sage-one://accounting/currencies` — first page of currencies. */
export async function readCurrencies(client: SageReadOnlyClient): Promise<ParsedPage<Currency>> {
  const page = await client.currencies.list(listRequestOptions({ top: MAX_PAGE_SIZE, skip: 0 }));
  return parsePage(page, CurrencySchema, { top: MAX_PAGE_SIZE, skip: 0 });
}

/** `sage-one://accounting/financial-years` — first page of financial years. */
export async function readFinancialYears(
  client: SageReadOnlyClient,
): Promise<ParsedPage<FinancialYear>> {
  const page = await client.financialYears.list(
    listRequestOptions({ top: MAX_PAGE_SIZE, skip: 0 }),
  );
  return parsePage(page, FinancialYearSchema, { top: MAX_PAGE_SIZE, skip: 0 });
}
