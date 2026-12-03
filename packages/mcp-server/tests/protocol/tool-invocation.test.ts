/**
 * Protocol test: tool invocation and error envelopes over stdio (M009-S02).
 *
 * Spawns the built CLI with SAGE_* stripped, so the server runs
 * unconfigured: every capability must answer with the stable
 * `NOT_CONFIGURED` envelope instead of crashing or reaching the network.
 * Invalid inputs must fail as tool-level `isError` results (never as
 * JSON-RPC errors), unknown tools/resources as JSON-RPC errors. Offline;
 * no secrets; no network.
 */
import { afterEach, describe, expect, it } from "vitest";
import { MCP_ERROR_CODES } from "../../src/index.js";
import { initializeAndAcknowledge, StdioServerUnderTest, type WireResponse } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

interface ErrorEnvelopeShape {
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
    readonly operation?: string;
    readonly resource?: string;
  };
}

async function callTool(name: string, args?: Record<string, unknown>): Promise<WireResponse> {
  if (client === undefined) throw new Error("client not started");
  return client.request("tools/call", {
    name,
    ...(args !== undefined ? { arguments: args } : {}),
  });
}

describe("tool invocation without a configured client", () => {
  it("returns the stable NOT_CONFIGURED envelope for a list tool", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("accounts.list", {});
    expect(response.error, "NOT_CONFIGURED is a tool result, not a JSON-RPC error").toBeUndefined();

    const result = response.result;
    expect(result?.["isError"]).toBe(true);
    const content = result?.["content"];
    expect(Array.isArray(content)).toBe(true);
    const first = (content as Array<Record<string, unknown>>)[0];
    expect(first?.["type"]).toBe("text");
    expect(String(first?.["text"])).toContain("SAGE_COMPANY_ID");

    const envelope = result?.["structuredContent"] as ErrorEnvelopeShape | undefined;
    expect(envelope?.ok).toBe(false);
    expect(envelope?.error.code).toBe("NOT_CONFIGURED");
    expect(envelope?.error.retryable).toBe(false);
    expect(envelope?.error.operation).toBe("accounts.list");
    expect(MCP_ERROR_CODES).toContain(envelope?.error.code);
    // No secrets or stack frames in the surfaced message.
    expect(String(first?.["text"])).not.toMatch(/at .*\(.*:\d+:\d+\)/);
  });

  it("returns NOT_CONFIGURED for get, report and no-argument tools alike", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    for (const [name, args] of [
      ["company.get_current", {}],
      ["customers.get", { id: 1 }],
      ["invoices.get", { id: 1 }],
      ["reports.profit_and_loss", { fromDate: "2026-01-01", toDate: "2026-03-31" }],
    ] as const) {
      const response = await callTool(name, args);
      expect(response.error, `${name} must not fail as JSON-RPC`).toBeUndefined();
      const envelope = response.result?.["structuredContent"] as ErrorEnvelopeShape | undefined;
      expect(response.result?.["isError"], name).toBe(true);
      expect(envelope?.error.code, name).toBe("NOT_CONFIGURED");
    }
  });
});

describe("input validation over the protocol", () => {
  it("rejects an oversized page size as a tool error (no JSON-RPC error)", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("accounts.list", { top: 101 });
    expect(response.error).toBeUndefined();
    expect(response.result?.["isError"]).toBe(true);
    expect(response.result?.["structuredContent"]).toBeUndefined();
    expect(
      String((response.result?.["content"] as Array<Record<string, unknown>>)[0]?.["text"]),
    ).toContain("Too big");
  });

  it("rejects a raw OData filter (unknown input field) as a tool error", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("accounts.list", { filter: "Name eq 'Cash'" });
    expect(response.error).toBeUndefined();
    expect(response.result?.["isError"]).toBe(true);
    expect(response.result?.["structuredContent"]).toBeUndefined();
    expect(
      String((response.result?.["content"] as Array<Record<string, unknown>>)[0]?.["text"]),
    ).toContain("filter");
  });

  it("rejects a non-boolean active filter as a tool error", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("customers.list", { active: "yes" });
    expect(response.error).toBeUndefined();
    expect(response.result?.["isError"]).toBe(true);
  });

  it("rejects a non-positive id as a tool error", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("suppliers.get", { id: 0 });
    expect(response.error).toBeUndefined();
    expect(response.result?.["isError"]).toBe(true);
  });
});

describe("unknown capability names", () => {
  it("rejects an unknown tool name with JSON-RPC -32602", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await callTool("accounts.delete", {});
    expect(response.result).toBeUndefined();
    expect(response.error?.code).toBe(-32602);
    expect(response.error?.message).toContain("not found");
  });

  it("rejects an unknown resource URI with a JSON-RPC error carrying the URI", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await client.request("resources/read", { uri: "sage-one://nope" });
    expect(response.result).toBeUndefined();
    expect(response.error?.code).toBe(-32602);
    expect(response.error?.message).toContain("sage-one://nope");
  });

  it("answers resource reads with the sanitised NOT_CONFIGURED message", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await client.request("resources/read", {
      uri: "sage-one://accounting/currencies",
    });
    expect(response.result).toBeUndefined();
    expect(response.error?.code).toBe(-32603);
    expect(response.error?.message).toContain("SAGE_COMPANY_ID");
    expect(response.error?.message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
  });
});
