/**
 * Node `http` adapter tests (M009-S05, task 2).
 *
 * The adapter is exercised with in-process `IncomingMessage`/`ServerResponse`
 * stand-ins (a `Readable` and a `Writable` carrying the same fields), so no
 * socket, no network and no timing dependency is involved.
 */
import { describe, expect, it } from "vitest";
import { Readable, Writable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";

import { createNodeRequestListener } from "../../src/http/node-adapter.js";

/** Readable carrying the request fields the adapter reads. */
function fakeRequest(init: {
  readonly method?: string;
  readonly url?: string;
  readonly headers?: Record<string, string | string[] | undefined>;
  readonly body?: string;
}): IncomingMessage {
  const stream = Readable.from(init.body === undefined ? [] : [Buffer.from(init.body, "utf8")]);
  const request = stream as unknown as IncomingMessage & Readable;
  request.method = init.method ?? "GET";
  request.url = init.url ?? "/mcp";
  request.headers = { host: "localhost:3000", ...(init.headers ?? {}) };
  return request;
}

/** Writable capturing status, headers and body of the response. */
function fakeResponse(): {
  readonly res: ServerResponse & Writable;
  status(): number;
  header(name: string): string | string[] | undefined;
  body(): string;
  ended(): boolean;
} {
  const chunks: Buffer[] = [];
  const headers = new Map<string, string | string[]>();
  const writable = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      callback();
    },
  });
  const res = writable as unknown as ServerResponse & Writable;
  let sent = false;
  const originalEnd = res.end.bind(res);
  Object.assign(res, {
    statusCode: 200,
    setHeader(name: string, value: string | number | readonly string[]): ServerResponse {
      headers.set(name.toLowerCase(), Array.isArray(value) ? [...value] : String(value));
      return res;
    },
    getHeader(name: string): string | string[] | undefined {
      return headers.get(name.toLowerCase());
    },
    end(...args: unknown[]): unknown {
      sent = true;
      return (originalEnd as (...inner: unknown[]) => void)(...args);
    },
  });
  Object.defineProperty(res, "headersSent", {
    configurable: true,
    get: () => sent,
  });

  return {
    res,
    status: () => res.statusCode,
    header: (name) => headers.get(name.toLowerCase()),
    body: () => Buffer.concat(chunks).toString("utf8"),
    ended: () => res.writableEnded,
  };
}

function run(
  listener: (req: IncomingMessage, res: ServerResponse) => void,
  request: IncomingMessage,
): { readonly capture: ReturnType<typeof fakeResponse>; readonly done: Promise<void> } {
  const capture = fakeResponse();
  listener(request, capture.res);
  const done = new Promise<void>((resolve) => {
    capture.res.on("finish", () => resolve());
    capture.res.on("close", () => resolve());
  });
  return { capture, done };
}

describe("node request listener", () => {
  it("converts a GET into a web Request and writes the response back", async () => {
    const listener = createNodeRequestListener({
      fetch: async (request) => {
        expect(request.method).toBe("GET");
        expect(new URL(request.url).pathname).toBe("/mcp");
        expect(request.headers.get("host")).toBe("localhost:3000");
        expect(request.headers.get("x-trace")).toBe("abc");
        return Response.json({ ok: true }, { status: 200 });
      },
      maxRequestBodyBytes: 1024,
    });

    const { capture, done } = run(listener, fakeRequest({ headers: { "x-trace": "abc" } }));
    await done;
    expect(capture.status()).toBe(200);
    expect(capture.header("content-type")).toContain("application/json");
    expect(JSON.parse(capture.body())).toEqual({ ok: true });
  });

  it("passes a POST body through and streams the response body", async () => {
    const listener = createNodeRequestListener({
      fetch: async (request) => {
        const parsed = (await request.json()) as unknown;
        expect(parsed).toEqual({ jsonrpc: "2.0", id: 1, method: "tools/list" });
        return new Response('{"jsonrpc":"2.0","id":1,"result":{}}', {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      maxRequestBodyBytes: 1024,
    });

    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const { capture, done } = run(
      listener,
      fakeRequest({
        method: "POST",
        body,
        headers: { "content-type": "application/json" },
      }),
    );
    await done;
    expect(capture.status()).toBe(200);
    expect(capture.body()).toContain('"result"');
  });

  it("answers 413 and closes the connection for an over-sized declared body", async () => {
    const listener = createNodeRequestListener({
      fetch: async () => {
        throw new Error("the handler must not run for an over-sized body");
      },
      maxRequestBodyBytes: 16,
    });

    const { capture, done } = run(
      listener,
      fakeRequest({ method: "POST", body: "x".repeat(64), headers: { "content-length": "64" } }),
    );
    await done;
    expect(capture.status()).toBe(413);
    expect(capture.header("connection")).toBe("close");
    expect(capture.body()).toContain("payload_too_large");
  });

  it("answers 413 when an unbounded body crosses the bound mid-stream", async () => {
    const listener = createNodeRequestListener({
      fetch: async () => {
        throw new Error("the handler must not run for an over-sized body");
      },
      maxRequestBodyBytes: 16,
    });

    // No content-length (chunked): the bound must still hold.
    const { capture, done } = run(listener, fakeRequest({ method: "POST", body: "y".repeat(128) }));
    await done;
    expect(capture.status()).toBe(413);
  });

  it("turns an adapter failure into a fixed 500 without echoing details", async () => {
    const listener = createNodeRequestListener({
      fetch: async () => {
        throw new Error("sensitive upstream detail: token=abc");
      },
      maxRequestBodyBytes: 1024,
    });

    const { capture, done } = run(listener, fakeRequest({ method: "POST", body: "{}" }));
    await done;
    expect(capture.status()).toBe(500);
    expect(capture.body()).toContain("internal_error");
    expect(capture.body()).not.toContain("token=abc");
  });
});
