/**
 * Protocol test: clean shutdown lifecycle (M009-S01).
 *
 * - stdin EOF: the stdio binding closes the connection and the process
 *   exits naturally with code 0 (MCP stdio guidance).
 * - SIGINT: the CLI closes the connection and exits with code 0.
 * Offline; spawns the built CLI; no secrets.
 */
import { afterEach, describe, expect, it } from "vitest";
import { initializeAndAcknowledge, StdioServerUnderTest } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

describe("clean shutdown", () => {
  it("exits with code 0 when stdin reaches EOF", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    client.closeStdin();
    const exit = await client.waitForExit();
    expect(exit.code).toBe(0);
    expect(exit.signal).toBeNull();
    expect(client.nonJsonStdoutLines).toEqual([]);
  });

  it("exits with code 0 on SIGINT after initialization", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const exit = await client.interruptAndWaitForExit();
    expect(exit.code).toBe(0);
    expect(exit.signal).toBeNull();
    expect(client.stderr).toContain("shutting down");
    expect(client.nonJsonStdoutLines).toEqual([]);
  });

  it("exits with code 0 on SIGINT before any client handshake", async () => {
    client = new StdioServerUnderTest();
    // Wait for the readiness marker: until the CLI has loaded, SIGINT would
    // hit Node's default disposition instead of our shutdown handler.
    await client.waitForStderrContains("serving MCP over stdio");
    const exit = await client.interruptAndWaitForExit();
    expect(exit.code).toBe(0);
    expect(exit.signal).toBeNull();
    expect(client.stderr).toContain("shutting down");
  });
});
