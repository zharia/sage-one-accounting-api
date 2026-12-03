/**
 * Protocol test: approved-empty capability discovery (M009-S01).
 *
 * The S01 server registers no tools/resources/prompts, so initialization
 * must advertise an empty capability set and the discovery methods for
 * undeclared capabilities must be unavailable (-32601 Method not found).
 * Offline; spawns the built CLI; no secrets.
 */
import { afterEach, describe, expect, it } from "vitest";
import { initializeAndAcknowledge, StdioServerUnderTest } from "./helpers.js";

let client: StdioServerUnderTest | undefined;

afterEach(async () => {
  await client?.kill();
  client = undefined;
});

async function expectMethodNotFound(method: string): Promise<void> {
  if (client === undefined) throw new Error("client not started");
  const response = await client.request(method, {});
  expect(response.result).toBeUndefined();
  expect(response.error).toBeDefined();
  expect(response.error?.code).toBe(-32601);
}

describe("empty capability discovery", () => {
  it("advertises an empty capabilities object in initialize", async () => {
    client = new StdioServerUnderTest();
    const init = await initializeAndAcknowledge(client);
    expect(init.capabilities).toEqual({});
  });

  it("does not offer tools, resources or prompts discovery", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    await expectMethodNotFound("tools/list");
    await expectMethodNotFound("resources/list");
    await expectMethodNotFound("prompts/list");
  });

  it("rejects unknown methods with -32601 Method not found", async () => {
    client = new StdioServerUnderTest();
    await initializeAndAcknowledge(client);

    const response = await client.request("no/such/method", {});
    expect(response.error?.code).toBe(-32601);
    expect(response.error?.message).toBe("Method not found");
  });
});
