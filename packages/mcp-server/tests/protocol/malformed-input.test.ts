/**
 * Protocol test: malformed input handling (M009-S01).
 *
 * The server must survive garbage on stdin: no crash, no protocol-corrupting
 * output on stdout, and the session must keep answering subsequent requests.
 * Offline; spawns the built CLI; no secrets.
 */
import { afterEach, describe, expect, it } from "vitest";
import { initializeAndAcknowledge, StdioServerUnderTest } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

describe("malformed input rejection", () => {
  it("ignores a non-JSON line and keeps the session alive", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    client.writeRaw("this is not json\n");

    const ping = await client.request("ping");
    expect(ping.error).toBeUndefined();
    expect(ping.result).toEqual({});

    // No parse-error or other unsolicited frames were pushed to stdout,
    // and every stdout line remained valid JSON-RPC.
    expect(client.unsolicitedResponses).toEqual([]);
    expect(client.nonJsonStdoutLines).toEqual([]);
  });

  it("ignores a JSON value that is not a JSON-RPC message", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    client.writeRaw('{"jsonrpc":"2.0"}\n');

    const ping = await client.request("ping");
    expect(ping.error).toBeUndefined();
    expect(client.unsolicitedResponses).toEqual([]);
    expect(client.nonJsonStdoutLines).toEqual([]);
  });

  it("still rejects unknown methods with a proper JSON-RPC error afterwards", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    client.writeRaw("garbage line\n");

    const response = await client.request("no/such/method", {});
    expect(response.error?.code).toBe(-32601);
    expect(client.nonJsonStdoutLines).toEqual([]);
  });
});
