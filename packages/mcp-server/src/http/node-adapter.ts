/**
 * Node `http` ↔ web-standard `Request`/`Response` bridge (M009-S05,
 * task 2; ADR-022).
 *
 * The official `@modelcontextprotocol/node` adapter (`toNodeHandler`)
 * is pinned to SDK 2.1.x and is therefore not usable alongside
 * `@modelcontextprotocol/server@2.4.0`; this module is a deliberate,
 * minimal hand-wired composition for `node:http` only:
 *
 * - it converts one `IncomingMessage` into a web-standard `Request`
 *   (bounded body read — an over-sized body is refused with `413`
 *   before any parsing);
 * - it serves the gate's `Response` back over `ServerResponse`,
 *   streaming the body (SSE streams included) rather than buffering;
 * - it aborts the request when the client disconnects, so an abandoned
 *   streaming exchange does not keep burning server time.
 *
 * No validation logic lives here: every security decision belongs to
 * the gate (`src/http/gate.ts`) so the same rules apply to any host.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

/** Construction options for {@link createNodeRequestListener}. @public */
export interface NodeRequestListenerOptions {
  /** The gated handler serving every request. */
  readonly fetch: (request: Request) => Promise<Response>;
  /** Hard bound on a request body in bytes (413 above it). */
  readonly maxRequestBodyBytes: number;
}

/**
 * Builds a `node:http` request listener around the gate's fetch face.
 *
 * @param options - Handler and body bound.
 * @returns The listener to pass to `http.createServer`.
 * @public
 */
export function createNodeRequestListener(
  options: NodeRequestListenerOptions,
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void serve(req, res, options).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      // Never echo request material: a fixed, safe message only.
      console.error(`[sage-one-accounting-mcp] http adapter error: ${message}`);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "internal_error" }));
      } else {
        res.destroy();
      }
    });
  };
}

/** Converts, dispatches and writes back one exchange. */
async function serve(
  req: IncomingMessage,
  res: ServerResponse,
  options: NodeRequestListenerOptions,
): Promise<void> {
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  res.on("close", () => {
    // `close` fires on completion too; aborting afterwards is harmless.
    abort();
  });

  const request = await toRequest(req, options.maxRequestBodyBytes, controller.signal);
  if (request === undefined) {
    if (!res.headersSent) {
      // The unread remainder of the body makes this connection unusable.
      res.setHeader("Connection", "close");
      res.statusCode = 413;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "payload_too_large" }));
    }
    return;
  }

  const response = await options.fetch(request);
  await writeResponse(res, response, req.method === "HEAD");
}

/**
 * Builds the web-standard `Request` for one `IncomingMessage`.
 *
 * @param req - The Node request.
 * @param maxBytes - Body bound in bytes.
 * @param signal - Abort signal wired to the client connection.
 * @returns The request, or `undefined` when the body exceeds the bound.
 */
async function toRequest(
  req: IncomingMessage,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Request | undefined> {
  const host = req.headers.host;
  const target = req.url ?? "/";
  const url = `http://${typeof host === "string" && host !== "" ? host : "localhost"}${target}`;

  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const entry of value) headers.append(name, entry);
    } else {
      headers.set(name, value);
    }
  }

  const method = (req.method ?? "GET").toUpperCase();
  const hasBody = method === "POST" || method === "PUT" || method === "PATCH";
  if (!hasBody) {
    return new Request(url, { method, headers, signal });
  }

  const body = await readBounded(req, maxBytes);
  if (body === undefined) return undefined;
  return new Request(url, { method, headers, body, signal });
}

/** Reads at most `maxBytes`; `undefined` signals an over-sized body. */
async function readBounded(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  const declared = req.headers["content-length"];
  if (typeof declared === "string" && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    return undefined;
  }

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += part.byteLength;
    if (total > maxBytes) return undefined;
    chunks.push(part);
  }
  return new Uint8Array(Buffer.concat(chunks, total));
}

/** Writes a `Response` back over `ServerResponse` (streaming, SSE-safe). */
async function writeResponse(
  res: ServerResponse,
  response: Response,
  headOnly: boolean,
): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => {
    // `set-cookie` must stay a single array-valued header.
    if (name.toLowerCase() === "set-cookie") {
      res.setHeader("set-cookie", response.headers.getSetCookie());
      return;
    }
    res.setHeader(name, value);
  });

  if (headOnly || response.body === null) {
    res.end();
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const stream = Readable.fromWeb(response.body as NodeReadableStream);
    stream.on("error", (error: Error) => {
      res.destroy(error);
      reject(error);
    });
    res.on("close", () => {
      stream.destroy();
      resolve();
    });
    stream.on("end", () => {
      res.end();
      resolve();
    });
    stream.pipe(res);
  });
}
