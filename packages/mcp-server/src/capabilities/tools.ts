import type { McpServer } from "@modelcontextprotocol/server";

import type { CapabilityGuard } from "./handler.js";
import { SAGE_MCP_MUTATION_TOOL_NAMES } from "./mutation-tools.js";
import {
  getAccount,
  getCompanyProfile,
  getCustomer,
  getInvoice,
  getProfitAndLoss,
  getSupplier,
  listAccounts,
  listCustomers,
  listInvoices,
  listSuppliers,
} from "./operations.js";
import {
  AccountSchema,
  AccountsListInputSchema,
  CompanyGetInputSchema,
  CompanyProfileSchema,
  CustomerSchema,
  CustomersListInputSchema,
  EntityIdInputSchema,
  InvoiceDetailSchema,
  InvoiceSchema,
  InvoicesListInputSchema,
  ProfitAndLossInputSchema,
  ProfitAndLossOutputSchema,
  SupplierSchema,
  SuppliersListInputSchema,
  createListOutputSchema,
} from "../schemas/index.js";

/**
 * Annotations shared by every registered tool: all capabilities in this
 * registry are read-only, non-destructive, idempotent reads of an external
 * accounting system (`docs/mcp/capabilities.md`).
 */
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

/**
 * The exact tool names registered by the MCP server: the curated
 * read-only catalogue plus the M009-S04 controlled-mutation tools.
 * Single source of truth for registrations, protocol tests and
 * documentation (`docs/mcp/capabilities.md`, `docs/mcp/mutations.md`).
 *
 * The read-only half is registered by {@link registerTools}, the
 * mutation half by `registerMutationTools`.
 *
 * @public
 */
export const SAGE_MCP_TOOL_NAMES = [
  "company.get_current",
  "accounts.list",
  "accounts.get",
  "customers.list",
  "customers.get",
  "suppliers.list",
  "suppliers.get",
  "invoices.list",
  "invoices.get",
  "reports.profit_and_loss",
  ...SAGE_MCP_MUTATION_TOOL_NAMES,
] as const;

/** `{ items, pagination }` output schemas for the list tools. */
const AccountListOutputSchema = createListOutputSchema(
  AccountSchema,
  "Accounts page (projection).",
);
const CustomerListOutputSchema = createListOutputSchema(
  CustomerSchema,
  "Customers page (projection).",
);
const SupplierListOutputSchema = createListOutputSchema(
  SupplierSchema,
  "Suppliers page (projection).",
);
const InvoiceListOutputSchema = createListOutputSchema(
  InvoiceSchema,
  "Invoices page (projection).",
);

/**
 * Registers the curated read-only tool set on the server.
 *
 * One registration site for every tool so stdio (and later Streamable
 * HTTP) share the same registry. Every handler runs through the
 * {@link CapabilityGuard}: permission check, company binding, rate
 * limit, timeout and output bound are enforced server-side before the
 * operation executes. Handlers never throw: failures (including
 * `NOT_CONFIGURED` and authorization denials) become stable error
 * envelopes.
 *
 * @param server - The MCP server to register on.
 * @param guard - The per-server capability guard (authorization + limits).
 * @public
 */
export function registerTools(server: McpServer, guard: CapabilityGuard): void {
  server.registerTool(
    "company.get_current",
    {
      title: "Get current company",
      description:
        "Returns the profile of the company the configured credentials are bound to (GET /Company/Current).",
      inputSchema: CompanyGetInputSchema,
      outputSchema: CompanyProfileSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    () =>
      guard.runTool("company.get_current", async () => {
        return getCompanyProfile(guard.requireClient("company.get_current"));
      }),
  );

  server.registerTool(
    "accounts.list",
    {
      title: "List accounts",
      description:
        "Lists nominal/bank accounts with bounded pagination and an optional Active filter (GET /Account/Get).",
      inputSchema: AccountsListInputSchema,
      outputSchema: AccountListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("accounts.list", async () => {
        return listAccounts(guard.requireClient("accounts.list"), args);
      }),
  );

  server.registerTool(
    "accounts.get",
    {
      title: "Get account",
      description: "Fetches one account by id (GET /Account/Get/{id}).",
      inputSchema: EntityIdInputSchema,
      outputSchema: AccountSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("accounts.get", async () => {
        return getAccount(guard.requireClient("accounts.get"), args);
      }),
  );

  server.registerTool(
    "customers.list",
    {
      title: "List customers",
      description:
        "Lists customers with bounded pagination and an optional Active filter (GET /Customer/Get).",
      inputSchema: CustomersListInputSchema,
      outputSchema: CustomerListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("customers.list", async () => {
        return listCustomers(guard.requireClient("customers.list"), args);
      }),
  );

  server.registerTool(
    "customers.get",
    {
      title: "Get customer",
      description: "Fetches one customer by id (GET /Customer/Get/{id}).",
      inputSchema: EntityIdInputSchema,
      outputSchema: CustomerSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("customers.get", async () => {
        return getCustomer(guard.requireClient("customers.get"), args);
      }),
  );

  server.registerTool(
    "suppliers.list",
    {
      title: "List suppliers",
      description:
        "Lists suppliers with bounded pagination and an optional Active filter (GET /Supplier/Get).",
      inputSchema: SuppliersListInputSchema,
      outputSchema: SupplierListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("suppliers.list", async () => {
        return listSuppliers(guard.requireClient("suppliers.list"), args);
      }),
  );

  server.registerTool(
    "suppliers.get",
    {
      title: "Get supplier",
      description: "Fetches one supplier by id (GET /Supplier/Get/{id}).",
      inputSchema: EntityIdInputSchema,
      outputSchema: SupplierSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("suppliers.get", async () => {
        return getSupplier(guard.requireClient("suppliers.get"), args);
      }),
  );

  server.registerTool(
    "invoices.list",
    {
      title: "List invoices",
      description:
        "Lists invoice headers with bounded pagination (GET /TaxInvoice/Get). This resource has no server-side filters.",
      inputSchema: InvoicesListInputSchema,
      outputSchema: InvoiceListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("invoices.list", async () => {
        return listInvoices(guard.requireClient("invoices.list"), args);
      }),
  );

  server.registerTool(
    "invoices.get",
    {
      title: "Get invoice",
      description:
        "Fetches one invoice by id, including line items when present (GET /TaxInvoice/Get/{id}).",
      inputSchema: EntityIdInputSchema,
      outputSchema: InvoiceDetailSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("invoices.get", async () => {
        return getInvoice(guard.requireClient("invoices.get"), args);
      }),
  );

  server.registerTool(
    "reports.profit_and_loss",
    {
      title: "Profit and loss report",
      description:
        "Returns profit and loss report rows for a period (POST /ProfitAndLoss/Get — a report-read POST that changes nothing). Rows are not paginated; see docs/mcp/capabilities.md.",
      inputSchema: ProfitAndLossInputSchema,
      outputSchema: ProfitAndLossOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("reports.profit_and_loss", async () => {
        return getProfitAndLoss(guard.requireClient("reports.profit_and_loss"), args);
      }),
  );
}
