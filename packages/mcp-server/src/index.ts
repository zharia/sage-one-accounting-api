export {
  createSageMcpServer,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  type SageMcpServerOptions,
} from "./server/create-server.js";
export { registerCapabilities } from "./server/register-capabilities.js";
export { runStdioServer } from "./server/run-stdio.js";
export { createSageOneClientFromEnv, type EnvClientResult } from "./server/client-from-env.js";

export type { CapabilityDeps } from "./capabilities/handler.js";
export { readResourceJson, runTool } from "./capabilities/handler.js";
export type { SageReadOnlyClient } from "./capabilities/client.js";
export { SAGE_MCP_TOOL_NAMES } from "./capabilities/tools.js";
export { SAGE_MCP_RESOURCE_URIS } from "./capabilities/resources.js";
export * as capabilityOperations from "./capabilities/operations.js";

export {
  MCP_ERROR_CODES,
  CapabilityInputError,
  NotConfiguredError,
  NOT_CONFIGURED_MESSAGE,
  toMcpErrorPayload,
  type McpErrorCode,
  type McpErrorPayload,
  type ToMcpErrorPayloadOptions,
} from "./errors/index.js";

export {
  AccountSchema,
  AccountsListInputSchema,
  CompanyGetInputSchema,
  CompanyProfileSchema,
  createListOutputSchema,
  CustomerSchema,
  CustomersListInputSchema,
  CurrencySchema,
  DEFAULT_PAGE_SIZE,
  EntityIdInputSchema,
  ErrorEnvelopeSchema,
  FinancialYearSchema,
  InvoiceDetailSchema,
  InvoiceLineSchema,
  InvoiceSchema,
  InvoicesListInputSchema,
  MAX_PAGE_SIZE,
  PaginationInputSchema,
  PaginationOutputSchema,
  parsePage,
  ProfitAndLossInputSchema,
  ProfitAndLossOutputSchema,
  ProfitAndLossRowSchema,
  projectProfitAndLossRows,
  SupplierSchema,
  SuppliersListInputSchema,
  TaxTypeSchema,
  type Account,
  type AccountsListInput,
  type CompanyProfile,
  type Customer,
  type CustomersListInput,
  type Currency,
  type EntityIdInput,
  type FinancialYear,
  type Invoice,
  type InvoiceDetail,
  type InvoicesListInput,
  type PaginationInput,
  type PaginationOutput,
  type ParsedPage,
  type ProfitAndLossInput,
  type ProfitAndLossOutput,
  type ProfitAndLossRow,
  type Supplier,
  type SuppliersListInput,
  type TaxType,
} from "./schemas/index.js";
