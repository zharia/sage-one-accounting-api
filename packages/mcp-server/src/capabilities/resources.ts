import type { McpServer } from "@modelcontextprotocol/server";

import type { CapabilityDeps } from "./handler.js";
import { readResourceJson, requireClient } from "./handler.js";
import {
  getCompanyProfile,
  readChartOfAccounts,
  readCurrencies,
  readFinancialYears,
  readTaxConfiguration,
} from "./operations.js";

/**
 * Static resource URIs registered by the read-only capability registry.
 * Kept here as the single source of truth for registrations and tests
 * (`docs/mcp/capabilities.md` documents the same set).
 *
 * @public
 */
export const SAGE_MCP_RESOURCE_URIS = {
  companyCurrent: "sage-one://company/current",
  taxConfiguration: "sage-one://company/tax-configuration",
  chartOfAccounts: "sage-one://accounting/chart-of-accounts",
  currencies: "sage-one://accounting/currencies",
  financialYears: "sage-one://accounting/financial-years",
} as const;

/**
 * Registers the curated read-only resources on the server.
 *
 * All resources are static URIs serving `application/json` projections.
 * Resource reads have no `isError` channel in MCP: failures surface as
 * JSON-RPC errors carrying the sanitised message (documented in
 * `docs/mcp/capabilities.md`).
 *
 * @param server - The MCP server to register on.
 * @param deps - Capability dependencies (the read-only client, if configured).
 * @public
 */
export function registerResources(server: McpServer, deps: CapabilityDeps): void {
  server.registerResource(
    "company-profile",
    SAGE_MCP_RESOURCE_URIS.companyCurrent,
    {
      title: "Current company profile",
      description: "Profile of the company the configured credentials are bound to.",
      mimeType: "application/json",
    },
    (uri) =>
      readResourceJson(uri.href, async () => {
        return getCompanyProfile(requireClient(deps, SAGE_MCP_RESOURCE_URIS.companyCurrent));
      }),
  );

  server.registerResource(
    "tax-configuration",
    SAGE_MCP_RESOURCE_URIS.taxConfiguration,
    {
      title: "Company tax configuration",
      description: "Tax types configured for the company (first 100 rows, paginated envelope).",
      mimeType: "application/json",
    },
    (uri) =>
      readResourceJson(uri.href, async () => {
        return readTaxConfiguration(requireClient(deps, SAGE_MCP_RESOURCE_URIS.taxConfiguration));
      }),
  );

  server.registerResource(
    "chart-of-accounts",
    SAGE_MCP_RESOURCE_URIS.chartOfAccounts,
    {
      title: "Chart of accounts",
      description: "Nominal/bank accounts (first 100 rows, paginated envelope).",
      mimeType: "application/json",
    },
    (uri) =>
      readResourceJson(uri.href, async () => {
        return readChartOfAccounts(requireClient(deps, SAGE_MCP_RESOURCE_URIS.chartOfAccounts));
      }),
  );

  server.registerResource(
    "currencies",
    SAGE_MCP_RESOURCE_URIS.currencies,
    {
      title: "Company currencies",
      description: "Currencies available to the company (first 100 rows, paginated envelope).",
      mimeType: "application/json",
    },
    (uri) =>
      readResourceJson(uri.href, async () => {
        return readCurrencies(requireClient(deps, SAGE_MCP_RESOURCE_URIS.currencies));
      }),
  );

  server.registerResource(
    "financial-years",
    SAGE_MCP_RESOURCE_URIS.financialYears,
    {
      title: "Financial years",
      description:
        "Financial years of the company (first 100 rows, paginated envelope). Sage exposes no FinancialPeriod endpoint.",
      mimeType: "application/json",
    },
    (uri) =>
      readResourceJson(uri.href, async () => {
        return readFinancialYears(requireClient(deps, SAGE_MCP_RESOURCE_URIS.financialYears));
      }),
  );
}
