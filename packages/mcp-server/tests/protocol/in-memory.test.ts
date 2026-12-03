/**
 * Protocol test: successful in-memory invocation of every registered
 * capability (M009-S02).
 *
 * Drives a live `McpServer` over an `InMemoryTransport` linked pair with a
 * fake Sage client: all 10 tools must succeed with schema-valid
 * `structuredContent`, all 5 resources must return `application/json`
 * contents, and the recorded SDK calls must carry exactly the bounded
 * pagination / `Active eq` query the capability layer promises. Offline;
 * no network, no secrets, no spawned processes.
 */
import { afterEach, describe, expect, it } from "vitest";

import { createSageMcpServer, SAGE_MCP_RESOURCE_URIS } from "../../src/index.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { InMemorySession, type WireResponse } from "../helpers/in-memory-session.js";
import { testSecurityContext } from "../helpers/security.js";

let session: InMemorySession | undefined;

afterEach(async () => {
  await session?.close();
  session = undefined;
});

interface ToolCallResult {
  readonly content?: Array<Record<string, unknown>>;
  readonly structuredContent?: Record<string, unknown>;
  readonly isError?: boolean;
}

async function callTool(
  active: InMemorySession,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolCallResult> {
  const response: WireResponse = await active.request("tools/call", { name, arguments: args });
  expect(response.error, `${name} must not fail as JSON-RPC`).toBeUndefined();
  const result = response.result;
  expect(result, `${name} must return a result`).toBeDefined();
  const text = String((result?.["content"] as Array<Record<string, unknown>>)[0]?.["text"]);
  expect(result?.["isError"], `${name}: ${text}`).toBeUndefined();
  return result as ToolCallResult;
}

async function readResource(active: InMemorySession, uri: string): Promise<unknown> {
  const response = await active.request("resources/read", { uri });
  expect(response.error, `${uri} must not fail as JSON-RPC`).toBeUndefined();
  const contents = response.result?.["contents"] as Array<Record<string, unknown>>;
  expect(Array.isArray(contents), `${uri} contents`).toBe(true);
  expect(contents[0]?.["uri"]).toBe(uri);
  expect(contents[0]?.["mimeType"]).toBe("application/json");
  return JSON.parse(String(contents[0]?.["text"])) as unknown;
}

describe("in-memory capability invocation with a configured client", () => {
  it("invokes every read-only tool successfully", async () => {
    const fake = createFakeSageClient();
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    const cases = [
      ["company.get_current", {}],
      ["accounts.list", {}],
      ["accounts.get", { id: 10 }],
      ["customers.list", { active: true }],
      ["customers.get", { id: 20 }],
      ["suppliers.list", {}],
      ["suppliers.get", { id: 30 }],
      ["invoices.list", {}],
      ["invoices.get", { id: 40 }],
      ["reports.profit_and_loss", { fromDate: "2026-01-01", toDate: "2026-03-31" }],
    ] as const;

    for (const [name, args] of cases) {
      const result = await callTool(session, name, args);
      expect(result.structuredContent, `${name} structuredContent`).toBeDefined();
      expect(typeof result.content?.[0]?.["text"], `${name} text`).toBe("string");
      // content text and structuredContent must agree (JSON round-trip).
      expect(JSON.parse(String(result.content?.[0]?.["text"]))).toEqual(result.structuredContent);
    }

    // Exactly one SDK read per tool call — no hidden retries or extra reads.
    expect(fake.calls).toHaveLength(cases.length);
    expect(session.unsolicitedResponses).toEqual([]);
  });

  it("sends bounded pagination and the Active exact-match filter to Sage", async () => {
    const fake = createFakeSageClient();
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    await callTool(session, "customers.list", { top: 25, skip: 50, active: true });

    const args = fake.argsOf("customers.list");
    expect(args).toBeDefined();
    const options = args?.[0] as { readonly odata?: Record<string, unknown> } | undefined;
    expect(options?.odata).toEqual({ $top: 25, $skip: 50, $filter: "Active eq true" });
  });

  it("applies the default page size of 100 when pagination is omitted", async () => {
    const fake = createFakeSageClient();
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    await callTool(session, "accounts.list", {});

    const options = fake.argsOf("accounts.list")?.[0] as
      { readonly odata?: Record<string, unknown> } | undefined;
    expect(options?.odata).toEqual({ $top: 100, $skip: 0 });
  });

  it("maps camelCase report input onto the wire request without defaults", async () => {
    const fake = createFakeSageClient();
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    await callTool(session, "reports.profit_and_loss", {
      fromDate: "2026-01-01",
      toDate: "2026-03-31",
      comparative: true,
    });

    const request = fake.argsOf("profitAndLoss.get")?.[0] as Record<string, unknown>;
    expect(request).toEqual({
      FromDate: "2026-01-01",
      ToDate: "2026-03-31",
      Comparative: true,
    });
    // Absent optionals stay absent — no invented Sage defaults.
    expect(request).not.toHaveProperty("UsePurchases");
    expect(request).not.toHaveProperty("BudgetId");
    expect(request).not.toHaveProperty("ShowVariance");
  });

  it("reads every registered resource as application/json", async () => {
    const fake = createFakeSageClient();
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    const company = (await readResource(session, SAGE_MCP_RESOURCE_URIS.companyCurrent)) as {
      Name?: unknown;
      BogusWireField?: unknown;
    };
    expect(company.Name).toBe("Acme Stores (Pty) Ltd");
    expect(company.BogusWireField).toBeUndefined();

    const tax = (await readResource(session, SAGE_MCP_RESOURCE_URIS.taxConfiguration)) as {
      pagination?: { top?: unknown };
      items?: unknown[];
    };
    expect(tax.pagination?.top).toBe(100);
    expect(Array.isArray(tax.items)).toBe(true);

    const chart = (await readResource(session, SAGE_MCP_RESOURCE_URIS.chartOfAccounts)) as {
      items?: Array<{ BogusWireField?: unknown }>;
    };
    expect(Array.isArray(chart.items)).toBe(true);
    expect(chart.items?.[0]?.BogusWireField).toBeUndefined();

    const currencies = (await readResource(session, SAGE_MCP_RESOURCE_URIS.currencies)) as {
      items?: unknown[];
    };
    expect(Array.isArray(currencies.items)).toBe(true);

    const years = (await readResource(session, SAGE_MCP_RESOURCE_URIS.financialYears)) as {
      items?: unknown[];
    };
    expect(Array.isArray(years.items)).toBe(true);

    // Resource reads use the documented first-page contract: top=100, skip=0.
    for (const key of ["taxTypes.list", "currencies.list", "financialYears.list"] as const) {
      const options = fake.argsOf(key)?.[0] as
        { readonly odata?: Record<string, unknown> } | undefined;
      expect(options?.odata, key).toEqual({ $top: 100, $skip: 0 });
    }
    const chartOptions = fake.argsOf("accounts.list")?.[0] as
      { readonly odata?: Record<string, unknown> } | undefined;
    expect(chartOptions?.odata).toEqual({ $top: 100, $skip: 0 });

    expect(session.unsolicitedResponses).toEqual([]);
  });

  it("propagates an upstream failure as a NOT_FOUND tool envelope", async () => {
    const fake = createFakeSageClient();
    const { SageNotFoundError } = await import("@bytemoney/sage-one-accounting-api");
    fake.fail(
      "accounts.get",
      new SageNotFoundError("Account 999 not found", { responseBody: null }),
    );
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    const response = await session.request("tools/call", {
      name: "accounts.get",
      arguments: { id: 999 },
    });
    expect(response.error).toBeUndefined();
    const result = response.result as ToolCallResult;
    expect(result.isError).toBe(true);
    const envelope = result.structuredContent as {
      ok?: boolean;
      error?: { code?: string; retryable?: boolean; operation?: string };
    };
    expect(envelope.ok).toBe(false);
    expect(envelope.error?.code).toBe("NOT_FOUND");
    expect(envelope.error?.retryable).toBe(false);
    expect(envelope.error?.operation).toBe("accounts.get");
    // No stack frames in the surfaced text.
    expect(String(result.content?.[0]?.["text"])).not.toMatch(/at .*\(.*:\d+:\d+\)/);
  });

  it("reports an upstream failure on a resource read as a sanitised JSON-RPC error", async () => {
    const fake = createFakeSageClient();
    const { SageAuthenticationError } = await import("@bytemoney/sage-one-accounting-api");
    fake.fail("currencies.list", new SageAuthenticationError("invalid api key"));
    session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );

    const response = await session.request("resources/read", {
      uri: SAGE_MCP_RESOURCE_URIS.currencies,
    });
    expect(response.result).toBeUndefined();
    expect(response.error?.code).toBe(-32603);
    expect(response.error?.message).toContain("invalid api key");
    expect(response.error?.message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
  });
});
