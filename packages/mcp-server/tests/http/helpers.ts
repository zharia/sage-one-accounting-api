/**
 * Shared fixtures for the Streamable HTTP suite (M009-S05).
 *
 * Deterministic by construction: a mutable fake clock, a canned in-memory
 * Sage client, a collecting audit sink and in-process `Request`/`Response`
 * objects — no sockets, no network, no sleeps, no real credentials.
 */
import type { AuditEvent } from "../../src/audit/index.js";
import { createSageMcpHttpHandler } from "../../src/http/gate.js";
import type { SageMcpHttpHandler, SageMcpHttpHandlerOptions } from "../../src/http/gate.js";
import type { McpRequestContext } from "@modelcontextprotocol/server";
import {
  parseRemotePrincipals,
  remoteSecurityContextFromAuth,
  type RemoteAuthConfig,
} from "../../src/security/index.js";
import { createSageMcpServer } from "../../src/server/create-server.js";
import { createFakeSageClient, type FakeSageClient } from "../helpers/fake-sage-client.js";
import { collectingAuditSink } from "../helpers/security.js";

/** Base URL of the MCP endpoint used by every test request. */
export const ENDPOINT = "http://localhost/mcp";

/**
 * Non-secret, test-only bearer tokens (>= 16 characters as required by
 * `parseRemotePrincipals`). They are fixture values, never credentials.
 */
export const TOKEN_ALPHA = "test-token-alpha-0123456789";
export const TOKEN_BRAVO = "test-token-bravo-0123456789";

/** The two principals under test (same company, different tenants/scopes). */
export const PRINCIPALS_JSON = JSON.stringify(
  [
    {
      token: TOKEN_ALPHA,
      principalId: "principal-alpha",
      tenantId: "tenant-alpha",
      companyId: 1,
      scopes: ["read", "write"],
    },
    {
      token: TOKEN_BRAVO,
      principalId: "principal-bravo",
      tenantId: "tenant-bravo",
      companyId: 1,
      scopes: ["read"],
    },
  ],
  null,
  2,
);

/** Test gate handle: handler, controls and recorded side effects. */
export interface TestGate {
  readonly gate: SageMcpHttpHandler;
  readonly fake: FakeSageClient;
  readonly auth: RemoteAuthConfig;
  readonly auditEvents: AuditEvent[];
  /** Advances/sets the injected clock (epoch ms). */
  setNow(now: number): void;
  /** Current clock value. */
  now(): number;
}

/**
 * Builds a Streamable HTTP gate wired to the shared server factory with a
 * fake Sage client and a collecting audit sink.
 *
 * @param overrides - Gate options (limits, TTLs, readiness, …).
 * @returns The gate plus its controls.
 */
export function createTestGate(overrides: Partial<SageMcpHttpHandlerOptions> = {}): TestGate {
  const parsed = parseRemotePrincipals(PRINCIPALS_JSON, 1);
  if (parsed.config === undefined) {
    throw new Error(`test principals fixture is invalid: ${parsed.problems.join(", ")}`);
  }
  const fake = createFakeSageClient();
  const { sink, events } = collectingAuditSink();
  let now = 2_000_000_000_000; // fixed far-future epoch: deterministic, and past the SDK's own `Date.now()` expiry check

  const gate = createSageMcpHttpHandler({
    factory: (ctx: McpRequestContext) =>
      createSageMcpServer({
        client: fake.client,
        mutations: fake.mutations,
        security: remoteSecurityContextFromAuth(ctx.authInfo),
        audit: sink,
      }),
    auth: parsed.config,
    clock: () => now,
    logger: SILENT_LOGGER,
    ...overrides,
  });

  return {
    gate,
    fake,
    auth: parsed.config,
    auditEvents: events,
    setNow: (value: number) => {
      now = value;
    },
    now: () => now,
  };
}

/** Logger that records nothing (telemetry assertions target the sink). */
export const SILENT_LOGGER = {
  debug(): void {
    /* discard */
  },
  info(): void {
    /* discard */
  },
  warn(): void {
    /* discard */
  },
  error(): void {
    /* discard */
  },
};

/** Builds a POST `Request` with JSON content. */
export function postRequest(
  body: unknown,
  init: {
    readonly token?: string | undefined;
    readonly sessionId?: string | undefined;
    readonly headers?: Record<string, string> | undefined;
    readonly url?: string | undefined;
    readonly contentType?: string | undefined;
  } = {},
): Request {
  const headers: Record<string, string> = {
    host: "localhost",
    // Spec-required POST Accept pair (application/json + text/event-stream).
    accept: "application/json, text/event-stream",
    ...(init.contentType !== undefined
      ? { "content-type": init.contentType }
      : { "content-type": "application/json" }),
    ...(init.token !== undefined ? { authorization: `Bearer ${init.token}` } : {}),
    ...(init.sessionId !== undefined ? { "sage-session-id": init.sessionId } : {}),
    ...(init.headers ?? {}),
  };
  return new Request(init.url ?? ENDPOINT, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** Builds a `GET` `Request` against `url`. */
export function getRequest(
  url: string = ENDPOINT,
  init: {
    readonly token?: string | undefined;
    readonly headers?: Record<string, string> | undefined;
  } = {},
): Request {
  return new Request(url, {
    method: "GET",
    headers: {
      host: "localhost",
      accept: "text/event-stream",
      ...(init.token !== undefined ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
}

/**
 * Reads a JSON response body as `Record<string, unknown>`.
 *
 * The handler answers either a single JSON body or an SSE stream
 * (`data:` frames) depending on content negotiation, so both shapes are
 * accepted: the last `data:` frame carries the terminal message.
 */
export async function jsonBody(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const frames = text
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice("data:".length).trim())
      .filter((line) => line !== "");
    const last = frames.at(-1);
    if (last === undefined)
      throw new Error(`SSE response carried no data frame: ${text.slice(0, 200)}`);
    return JSON.parse(last) as Record<string, unknown>;
  }
  return JSON.parse(text) as Record<string, unknown>;
}

/** A legacy (2025-era) `initialize` request body. */
export function initializeBody(id: number | string = 1): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "mcp-http-tests", version: "0.0.0" },
    },
  };
}
