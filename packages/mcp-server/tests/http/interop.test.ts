/**
 * Official MCP client interoperability over the Streamable HTTP gate
 * (M009-S05, task 6; DoD: "works with the official MCP client").
 *
 * Uses the shipped `@modelcontextprotocol/client@2.4.0` — the same major
 * line as `@modelcontextprotocol/server@2.4.0` — with an injected `fetch`
 * that routes straight into the gate. No sockets, no network: the test
 * exercises the official transport's request/response behaviour
 * (headers, accept negotiation, initialize, tools/list, tools/call)
 * against the exact code a reverse proxy would front.
 */
import { describe, expect, it } from "vitest";
import {
  Client,
  StreamableHTTPClientTransport,
  type FetchLike,
} from "@modelcontextprotocol/client";

import { SAGE_MCP_TOOL_NAMES } from "../../src/index.js";
import type { SageMcpHttpHandler } from "../../src/http/gate.js";
import { createTestGate, ENDPOINT } from "./helpers.js";

/** Injected `fetch`: builds a real `Request` and hands it to the gate. */
function gateFetch(gate: SageMcpHttpHandler): FetchLike {
  return async (url, init) => {
    const request = new Request(url, init ?? {});
    // A real HTTP server always sees an authority; a bare fetch-face
    // `Request` does not carry one until the wire layer adds it.
    if (!request.headers.has("host")) request.headers.set("host", new URL(String(url)).host);
    return gate.fetch(request);
  };
}

describe("official MCP client interoperability", () => {
  it("initializes, lists the stdio-identical tools and calls a read-only tool", async () => {
    const test = createTestGate();
    const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT), {
      fetch: gateFetch(test.gate),
      authProvider: { token: async () => TOKEN },
    });
    const client = new Client({ name: "mcp-http-interop-tests", version: "0.0.0" });

    await client.connect(transport);

    const tools = await client.listTools();
    const names = tools.tools.map((tool) => tool.name);
    expect([...names].sort()).toEqual([...SAGE_MCP_TOOL_NAMES].sort());

    const result = await client.callTool({ name: "company.get_current", arguments: {} });
    expect(result.isError).not.toBe(true);
    expect(test.fake.calls.map((call) => call.key)).toContain("company.current");

    await client.close();
    await test.gate.close();
  });

  it("rejects a bad bearer token before the client can connect", async () => {
    const test = createTestGate();
    const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT), {
      fetch: gateFetch(test.gate),
      authProvider: { token: async () => "test-token-forged-0123456789" },
    });
    const client = new Client({ name: "mcp-http-interop-tests", version: "0.0.0" });

    await expect(client.connect(transport)).rejects.toThrow();
    await client.close().catch(() => undefined);
    await test.gate.close();
  });
});

/** Test-only bearer token (fixture value, never a credential). */
const TOKEN = "test-token-alpha-0123456789";
