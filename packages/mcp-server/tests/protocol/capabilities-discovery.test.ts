/**
 * Protocol test: capability discovery (M009-S02; extended M009-S04).
 *
 * The server registers the curated catalogue documented in
 * `docs/mcp/capabilities.md` plus the controlled-mutation tools from
 * `docs/mcp/mutations.md`: initialization advertises the `tools` and
 * `resources` capabilities, `tools/list` returns exactly the 13
 * registered tools (10 read-only + 3 mutation workflow) with the
 * correct annotations and input/output schemas, `resources/list`
 * returns exactly the 5 static JSON resources, and `prompts/list`
 * stays unavailable (no prompts capability). Offline; spawns the built
 * CLI; no secrets (SAGE_* stripped).
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  SAGE_MCP_MUTATION_TOOL_NAMES,
  SAGE_MCP_RESOURCE_URIS,
  SAGE_MCP_TOOL_NAMES,
} from "../../src/index.js";
import { initializeAndAcknowledge, StdioServerUnderTest, type WireResponse } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

interface ToolListing {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema?: Record<string, unknown>;
  readonly outputSchema?: Record<string, unknown>;
  readonly annotations?: Record<string, unknown>;
}

async function listTools(): Promise<ToolListing[]> {
  if (client === undefined) throw new Error("client not started");
  const response = await client.request("tools/list", {});
  if (response.error !== undefined) throw new Error(`tools/list failed: ${response.error.message}`);
  const tools = response.result?.["tools"];
  if (!Array.isArray(tools)) throw new Error("tools/list returned no tools array");
  return tools as ToolListing[];
}

async function listResources(): Promise<Array<Record<string, unknown>>> {
  if (client === undefined) throw new Error("client not started");
  const response = await client.request("resources/list", {});
  if (response.error !== undefined) {
    throw new Error(`resources/list failed: ${response.error.message}`);
  }
  const resources = response.result?.["resources"];
  if (!Array.isArray(resources)) throw new Error("resources/list returned no resources array");
  return resources as Array<Record<string, unknown>>;
}

describe("capability discovery", () => {
  it("advertises the tools and resources capabilities in initialize", async () => {
    client = new StdioServerUnderTest();
    const init = await initializeAndAcknowledge(client);
    expect(init.capabilities).toEqual({
      tools: { listChanged: true },
      resources: { listChanged: true },
    });
    // Prompts are explicitly out of scope for M009-S02.
    expect(init.capabilities).not.toHaveProperty("prompts");
  });

  it("lists exactly the 13 registered tools with correct annotations and schemas", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const tools = await listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([...SAGE_MCP_TOOL_NAMES].sort());
    expect(tools).toHaveLength(13);
    expect(SAGE_MCP_MUTATION_TOOL_NAMES).toHaveLength(3);

    for (const tool of tools) {
      expect(tool.description, `${tool.name} must document itself`).toBeTruthy();
      expect(tool.inputSchema, `${tool.name} must have an input schema`).toBeDefined();
      expect(tool.outputSchema, `${tool.name} must have an output schema`).toBeDefined();
      expect(tool.annotations, `${tool.name} must carry annotations`).toBeDefined();

      if (tool.name === "customers.commit_update") {
        // The single destructive, non-idempotent tool: it sends the
        // financial mutation exactly once.
        expect(tool.annotations, tool.name).toMatchObject({
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
        });
      } else if (tool.name === "customers.prepare_update") {
        // Creates an operation record but changes nothing in Sage.
        expect(tool.annotations, tool.name).toMatchObject({
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
        });
      } else {
        // The 10 read tools plus operations.get (read-only recovery).
        expect(tool.annotations, tool.name).toMatchObject({
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
        });
      }
    }
  });

  it("lists exactly the 5 registered static JSON resources", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const resources = await listResources();
    expect(resources).toHaveLength(5);
    expect(resources.map((resource) => resource["uri"]).sort()).toEqual(
      Object.values(SAGE_MCP_RESOURCE_URIS).sort(),
    );
    for (const resource of resources) {
      expect(resource["mimeType"], `${String(resource["uri"])} mimeType`).toBe("application/json");
      expect(typeof resource["name"]).toBe("string");
    }
  });

  it("keeps prompts/list unavailable (-32601 Method not found)", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response: WireResponse = await client.request("prompts/list", {});
    expect(response.result).toBeUndefined();
    expect(response.error?.code).toBe(-32601);
  });

  it("rejects unknown methods with -32601 Method not found", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await client.request("no/such/method", {});
    expect(response.error?.code).toBe(-32601);
    expect(response.error?.message).toBe("Method not found");
  });
});
