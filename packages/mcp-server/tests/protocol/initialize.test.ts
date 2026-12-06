/**
 * Protocol test: initialize handshake and server metadata (M009-S01).
 * Offline; spawns the built CLI (`dist/cli.js`); no secrets.
 */
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { MCP_SERVER_NAME, MCP_SERVER_VERSION } from "../../src/index.js";
import { initializeLegacy, StdioServerUnderTest, type WireResponse } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

describe("initialize handshake", () => {
  it("completes the 2025-11-25 era handshake with the advertised server metadata", async () => {
    client = new StdioServerUnderTest();
    const init = await initializeLegacy(client);

    expect(init.protocolVersion).toBe("2025-11-25");
    expect(init.serverInfo).toEqual({ name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION });
    expect(init.capabilities).toEqual({
      tools: { listChanged: true },
      resources: { listChanged: true },
    });
  });

  it("keeps the session usable after notifications/initialized", async () => {
    client = new StdioServerUnderTest();
    await initializeLegacy(client);
    client.notify("notifications/initialized");

    const ping: WireResponse = await client.request("ping");
    expect(ping.error).toBeUndefined();
    expect(ping.result).toEqual({});

    // stdout carries JSON-RPC only: every emitted line parsed and matched.
    expect(client.nonJsonStdoutLines).toEqual([]);
    expect(client.unsolicitedResponses).toEqual([]);
  });

  it("advertises a serverInfo.version identical to package.json", async () => {
    const raw = await readFile(new URL("../../package.json", import.meta.url), "utf8");
    const pkg = JSON.parse(raw) as { version?: unknown };
    expect(typeof pkg.version).toBe("string");

    client = new StdioServerUnderTest();
    const init = await initializeLegacy(client);
    expect(init.serverInfo.version).toBe(pkg.version);
  });
});
