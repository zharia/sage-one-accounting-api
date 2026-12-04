/**
 * Zod input/output schemas for read-only MCP capabilities.
 *
 * All list inputs carry the bounded pagination shape (`top` 1..100,
 * `skip` >= 0) and are strict (unknown fields are rejected before any
 * upstream request); all outputs are explicit allowlist projections so
 * parsing strips unknown upstream fields and never leaks raw payloads.
 * Financial and date values pass through verbatim — never rounded or
 * reformatted. Field names mirror the wire/SDK names exactly (`ID`).
 */
export {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  PaginationInputSchema,
  PaginationOutputSchema,
  EntityIdInputSchema,
  ErrorEnvelopeSchema,
  createListOutputSchema,
  errorEnvelope,
  parsePage,
  toJsonText,
} from "./common.js";
export type { PaginationInput, PaginationOutput, EntityIdInput, ParsedPage } from "./common.js";
export { CompanyProfileSchema, CompanyGetInputSchema } from "./company.js";
export type { CompanyProfile } from "./company.js";
export { AccountSchema, AccountsListInputSchema } from "./accounts.js";
export type { Account, AccountsListInput } from "./accounts.js";
export {
  CustomerSchema,
  CustomersListInputSchema,
  CustomerStateSchema,
  CustomerUpdateInputSchema,
} from "./customers.js";
export type {
  Customer,
  CustomersListInput,
  CustomerState,
  CustomerUpdateInput,
} from "./customers.js";
export {
  CommitUpdateOutputSchema,
  OperationBindingSchema,
  OperationGetOutputSchema,
  OperationIdInputSchema,
  OperationPreviewSchema,
  OperationRefSchema,
  PrepareUpdateOutputSchema,
  RecoveryActionSchema,
  VerificationResultSchema,
  VerificationStateSchema,
} from "./mutations.js";
export type {
  CommitUpdateOutput,
  OperationGetOutput,
  OperationIdInput,
  OperationPreview,
  OperationRef,
  PrepareUpdateOutput,
  VerificationResult,
} from "./mutations.js";
export { SupplierSchema, SuppliersListInputSchema } from "./suppliers.js";
export type { Supplier, SuppliersListInput } from "./suppliers.js";
export {
  InvoiceSchema,
  InvoiceLineSchema,
  InvoiceDetailSchema,
  InvoicesListInputSchema,
} from "./invoices.js";
export type { Invoice, InvoiceDetail, InvoicesListInput } from "./invoices.js";
export {
  ProfitAndLossInputSchema,
  ProfitAndLossRowSchema,
  ProfitAndLossOutputSchema,
  projectProfitAndLossRows,
} from "./profit-and-loss.js";
export type {
  ProfitAndLossInput,
  ProfitAndLossRow,
  ProfitAndLossOutput,
} from "./profit-and-loss.js";
export { TaxTypeSchema } from "./tax-types.js";
export type { TaxType } from "./tax-types.js";
export { CurrencySchema } from "./currencies.js";
export type { Currency } from "./currencies.js";
export { FinancialYearSchema } from "./financial-years.js";
export type { FinancialYear } from "./financial-years.js";
