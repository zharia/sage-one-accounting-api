/**
 * Streamable HTTP gate (M009-S05, tasks 2–6; ADR-022).
 *
 * One fetch-shaped handler in front of the **same** server factory and
 * capability registry stdio uses (`createMcpHandler(factory)` →
 * `createSageMcpServer`), so both transports expose identical approved
 * capabilities and identical guard/authorization semantics. The gate
 * owns the deployment controls the MCP entry point is deliberately
 * validation-free about (per the SDK docs):
 *
 * 1. `Host` validation (DNS-rebinding) — official `hostHeaderValidationResponse`;
 * 2. `Origin` validation (spec MUST on every incoming connection) — official
 *    `originValidationResponse` (403);
 * 3. routing: `/healthz`, `/readyz`, the MCP endpoint, otherwise 404;
 * 4. draining and a global request-rate bound (429) on the MCP endpoint;
 * 5. bearer authentication via the official `verifyBearerToken` /
 *    `bearerAuthChallengeResponse` pair over the server-side principals
 *    config (401/403 with `WWW-Authenticate`) — **no unauthenticated
 *    remote request ever reaches a capability**;
 * 6. request body bounds (413) and `Content-Type` (415);
 * 7. session lifecycle (`Sage-Session-Id`, server-minted, token-fingerprint
 *    bound — `src/http/sessions.ts`) and remote security-context
 *    resolution stamped for the per-request factory;
 * 8. a hard bound on time-to-response (504);
 * 9. structured, redacting operational telemetry for every request.
 *
 * The handler never performs TLS itself: production deployments
 * terminate TLS at a reverse proxy (`docs/mcp/deployment.md`).
 */

import { randomBytes } from "node:crypto";

import type { AuthInfo, McpHttpHandler, McpServerFactory } from "@modelcontextprotocol/server";
import {
  bearerAuthChallengeResponse,
  createMcpHandler,
  isJsonContentType,
  isInitializeRequest,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  OAuthError,
  OAuthErrorCode,
  originValidationResponse,
  validateHostHeader,
  verifyBearerToken,
} from "@modelcontextprotocol/server";

import type { SageLogger } from "@bytemoney/sage-one-accounting-api";

import { createStderrRedactingLogger } from "../audit/index.js";
import { InvocationTimeoutError } from "../errors/index.js";
import {
  PrincipalKeyedRateLimiter,
  REMOTE_SECURITY_CONTEXT_EXTRA_KEY,
  RemoteBearerTokenVerifier,
  resolveRemoteSecurityContext,
  withTimeout,
  DEFAULT_REQUEST_LIMITS,
  type RateLimiter,
  type RemoteAuthConfig,
  type RequestLimits,
  type SecurityContext,
} from "../security/index.js";
import {
  RemoteSessionRegistry,
  SESSION_HEADER,
  sessionFingerprint,
  type RemoteSession,
  type SessionIdentity,
} from "./sessions.js";

/** Default MCP endpoint path (single endpoint; spec Streamable HTTP). */
export const DEFAULT_ENDPOINT_PATH = "/mcp";
/** Liveness path (process is up; no configuration detail). */
export const DEFAULT_HEALTH_PATH = "/healthz";
/** Readiness path (configuration + not draining). */
export const DEFAULT_READY_PATH = "/readyz";

/** Default bound on time-to-response (must exceed the guard's 30 s). */
export const DEFAULT_REQUEST_TIMEOUT_MS = 35_000;
/** Default gate-level rate window (all MCP-endpoint requests, one bucket). */
export const DEFAULT_GATE_RATE_LIMITS: {
  readonly maxRequestsPerWindow: number;
  readonly windowMs: number;
} = Object.freeze({
  maxRequestsPerWindow: 600,
  windowMs: 60_000,
});
/** Default application-session idle TTL. */
export const DEFAULT_SESSION_IDLE_TTL_MS = 30 * 60_000;
/** Default application-session absolute lifetime. */
export const DEFAULT_SESSION_ABSOLUTE_TTL_MS = 12 * 60 * 60_000;

/** Construction options for {@link createSageMcpHttpHandler}. @public */
export interface SageMcpHttpHandlerOptions {
  /**
   * Server factory serving every request — pass the **same**
   * `createSageMcpServer` wiring stdio uses so capability registry and
   * guard semantics are identical across transports (M009 DoD).
   */
  readonly factory: McpServerFactory;
  /** Server-side principals configuration (secrets never logged). */
  readonly auth: RemoteAuthConfig;
  /** MCP endpoint path (default `/mcp`). */
  readonly endpointPath?: string | undefined;
  /** Allowed `Host` hostnames (default: official localhost allowlist). */
  readonly allowedHostnames?: readonly string[] | undefined;
  /** Allowed `Origin` hostnames (default: official localhost allowlist). */
  readonly allowedOriginHostnames?: readonly string[] | undefined;
  /** Bound on POST body bytes (default: SDK's 4 MiB). */
  readonly maxRequestBodyBytes?: number | undefined;
  /** Bound on time-to-response in ms (default 35 000). */
  readonly requestTimeoutMs?: number | undefined;
  /** Global (all-principal) gate rate window override. */
  readonly gateRate?: Partial<typeof DEFAULT_GATE_RATE_LIMITS> | undefined;
  /** Application-session TTLs. */
  readonly session?:
    | {
        readonly idleTtlMs?: number | undefined;
        readonly absoluteTtlMs?: number | undefined;
        readonly maxSessions?: number | undefined;
      }
    | undefined;
  /** Injectable clock (tests use a fake clock). */
  readonly clock?: (() => number) | undefined;
  /** Redacting operational-telemetry sink (stderr logger by default). */
  readonly logger?: SageLogger | undefined;
  /**
   * Readiness probe: `ready` plus an optional safe reason code (no
   * configuration values). Evaluated by `/readyz` on every request.
   */
  readonly readiness?: (() => { readonly ready: boolean; readonly reason?: string }) | undefined;
}

/** The gated, fetch-shaped Streamable HTTP handler. @public */
export interface SageMcpHttpHandler {
  /** Serves one HTTP request: validation ladder → MCP handler → telemetry. */
  fetch(request: Request): Promise<Response>;
  /** Tears down in-flight exchanges (graceful-shutdown step). */
  close(): Promise<void>;
  /** Liveness answer (also routed by `fetch`). */
  health(): Response;
  /** Readiness answer honouring draining (also routed by `fetch`). */
  ready(): Response;
  /** Marks the process draining: `/readyz` reports 503 and new MCP requests are refused. */
  beginDraining(): void;
  /** Live application-session count (tests/telemetry). */
  sessionCount(): number;
}

/** Response-mode/limits wiring kept internal for readability. */
interface GateState {
  draining: boolean;
}

/**
 * Builds the Streamable HTTP handler (M009-S05 task 2/4/5).
 *
 * @param options - Gate construction options.
 * @returns The fetch-shaped handler plus lifecycle controls.
 * @public
 */
export function createSageMcpHttpHandler(options: SageMcpHttpHandlerOptions): SageMcpHttpHandler {
  const clock = options.clock ?? Date.now;
  const logger = options.logger ?? createStderrRedactingLogger();
  const endpointPath = options.endpointPath ?? DEFAULT_ENDPOINT_PATH;
  const allowedHostnames = [...(options.allowedHostnames ?? localhostAllowedHostnames())];
  const allowedOriginHostnames = [...(options.allowedOriginHostnames ?? localhostAllowedOrigins())];
  const maxRequestBodyBytes = options.maxRequestBodyBytes ?? 4 * 1024 * 1024;
  const requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const sessionIdleTtlMs = options.session?.idleTtlMs ?? DEFAULT_SESSION_IDLE_TTL_MS;
  const sessionAbsoluteTtlMs = options.session?.absoluteTtlMs ?? DEFAULT_SESSION_ABSOLUTE_TTL_MS;
  const state: GateState = { draining: false };

  const verifier = new RemoteBearerTokenVerifier(options.auth, {
    now: clock,
    defaultTtlMs: sessionAbsoluteTtlMs,
  });
  const gateRateLimits: RequestLimits = {
    ...DEFAULT_REQUEST_LIMITS,
    ...DEFAULT_GATE_RATE_LIMITS,
    ...(options.gateRate ?? {}),
  };
  const gateLimiter = new PrincipalKeyedRateLimiter(gateRateLimits, clock, 8);
  const globalLimiter: RateLimiter = gateLimiter.forPrincipal("http-global");
  const sessions = new RemoteSessionRegistry({
    idleTtlMs: sessionIdleTtlMs,
    absoluteTtlMs: sessionAbsoluteTtlMs,
    now: clock,
    ...(options.session?.maxSessions !== undefined
      ? { maxSessions: options.session.maxSessions }
      : {}),
  });
  // Session fingerprints are salted per handler: ids and bindings die
  // with the process (restart invalidates every session).
  const fingerprintSalt = randomBytes(32);

  const handler: McpHttpHandler = createMcpHandler(options.factory, {
    legacy: "stateless",
    maxRequestBodySize: maxRequestBodyBytes,
    onerror: (error: Error) => {
      logger.warn("mcp.http_transport_error", { error: error.message });
    },
  });

  const fingerprintOf = (token: string): Buffer => sessionFingerprint(fingerprintSalt, token);

  async function fetch(request: Request): Promise<Response> {
    const started = clock();
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    // 1. Host validation on every incoming connection (DNS rebinding).
    const hostRejected = validateHostRequest(request, allowedHostnames);
    if (hostRejected !== undefined) return finish(hostRejected, "host_rejected");

    // 2. Origin validation (spec MUST; present-but-invalid → 403).
    const originRejected = originValidationResponse(request, allowedOriginHostnames);
    if (originRejected !== undefined) return finish(originRejected, "origin_rejected");

    // 3. Routing.
    if (path === DEFAULT_HEALTH_PATH) return finish(healthResponse(method), "health");
    if (path === DEFAULT_READY_PATH) return finish(readyResponse(method), "ready");
    if (path !== endpointPath) return finish(json(404, { error: "not_found" }), "not_found");

    // 4. Draining: refuse new MCP traffic (health stays green/503-aware).
    if (state.draining) return finish(json(503, { error: "draining" }), "draining");

    // 5. Global rate bound (pre-authentication flood protection).
    const rate = globalLimiter.check();
    if (!rate.allowed) {
      return finish(
        json(
          429,
          { error: "rate_limited", retryAfterSeconds: rate.retryAfterSeconds },
          {
            "Retry-After": String(rate.retryAfterSeconds),
          },
        ),
        "rate_limited",
      );
    }

    // 6. Body bounds and media type (before any parsing work).
    if (method === "POST") {
      const declared = request.headers.get("content-length");
      if (declared !== null && Number(declared) > maxRequestBodyBytes) {
        return finish(json(413, { error: "payload_too_large" }), "payload_too_large");
      }
      const contentType = request.headers.get("content-type");
      if (contentType !== null && !isJsonContentType(contentType)) {
        return finish(json(415, { error: "unsupported_media_type" }), "unsupported_media_type");
      }
    }

    // 7. Bearer authentication (server-side principals; no token, no request).
    let authInfo: AuthInfo | undefined;
    try {
      authInfo = await verifyBearerToken(request.headers.get("authorization"), { verifier });
    } catch (error) {
      logger.warn("mcp.http_auth_denied", { reason: oauthReason(error), path });
      return finish(bearerAuthChallengeResponse(error), "auth_denied");
    }

    const now = clock();
    const context = resolveRemoteSecurityContext(
      options.auth,
      authInfo.clientId,
      now,
      sessionAbsoluteTtlMs,
    );
    if (context === undefined) {
      logger.warn("mcp.http_auth_denied", { reason: "unresolvable_context", path });
      return finish(
        bearerAuthChallengeResponse(new OAuthError(OAuthErrorCode.InvalidToken, "invalid token")),
        "auth_denied",
      );
    }

    // 8. Read the body (bounded) for initialize detection + parsedBody.
    let parsedBody: unknown;
    let bodyParsed = false;
    if (method === "POST") {
      const inspected = await readBodyBounded(request, maxRequestBodyBytes);
      if (inspected === null)
        return finish(json(413, { error: "payload_too_large" }), "payload_too_large");
      if (inspected.ok) {
        parsedBody = inspected.value;
        bodyParsed = true;
      }
    }

    // 9. Session lifecycle (POST only; header optional — see sessions.ts).
    const identity: SessionIdentity = {
      principalId: context.principal.id,
      tenantId: context.tenant.id,
      companyId: context.binding.companyId,
      fingerprint: fingerprintOf(authInfo.token),
    };
    let session: RemoteSession | undefined;
    let sessionOutcome: "minted" | "accepted" | "replaced" | "none" = "none";
    let effectiveContext: SecurityContext = context;

    if (method === "POST") {
      const presented = request.headers.get(SESSION_HEADER) ?? undefined;
      const wantsSession =
        presented !== undefined || (bodyParsed && containsInitialize(parsedBody));
      if (wantsSession) {
        const decision = sessions.present(presented, identity);
        if (decision.kind === "denied") {
          logger.warn("mcp.http_session_denied", {
            reason: decision.reason,
            principalId: context.principal.id,
            path,
          });
          return finish(
            json(403, { error: "session_denied", reason: decision.reason }),
            "session_denied",
          );
        }
        if (decision.kind === "accepted") {
          session = decision.session;
          sessionOutcome = "accepted";
        } else {
          session = decision.session;
          sessionOutcome = decision.replaced ? "replaced" : "minted";
        }
        effectiveContext = bindContextExpiry(context, session);
      }
    }

    const boundAuthInfo = {
      ...authInfo,
      extra: { ...(authInfo.extra ?? {}), [REMOTE_SECURITY_CONTEXT_EXTRA_KEY]: effectiveContext },
    };

    // 9b. Dispatch with a hard time-to-response bound.
    let response: Response;
    try {
      const init = bodyParsed
        ? { authInfo: boundAuthInfo, parsedBody }
        : { authInfo: boundAuthInfo };
      response = await withTimeout(() => handler.fetch(request, init), requestTimeoutMs);
    } catch (error) {
      if (error instanceof InvocationTimeoutError) {
        logger.warn("mcp.http_timeout", { path, requestTimeoutMs });
        return finish(
          json(504, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32603, message: "request timed out" },
          }),
          "timeout",
        );
      }
      const message = error instanceof Error ? error.message : String(error);
      logger.error("mcp.http_handler_error", { path, error: message });
      return finish(
        json(500, { jsonrpc: "2.0", id: null, error: { code: -32603, message: "internal error" } }),
        "handler_error",
      );
    }

    if (session !== undefined && (sessionOutcome === "minted" || sessionOutcome === "replaced")) {
      response = withSessionHeader(response, session.id);
    }

    return finish(response, undefined, {
      principalId: context.principal.id,
      session: sessionOutcome,
    });

    function finish(
      response: Response,
      reason?: string,
      extra?: { readonly principalId?: string; readonly session?: string },
    ): Response {
      logger.info("mcp.http", {
        method,
        path,
        status: response.status,
        durationMs: Math.max(clock() - started, 0),
        ...(reason !== undefined ? { reason } : {}),
        ...(extra?.principalId !== undefined ? { principalId: extra.principalId } : {}),
        ...(extra?.session !== undefined && extra.session !== "none"
          ? { session: extra.session }
          : {}),
      });
      return response;
    }
  }

  function healthResponse(method: string): Response {
    if (method !== "GET" && method !== "HEAD") return json(405, { error: "method_not_allowed" });
    return json(200, { status: "ok" });
  }

  function readyResponse(method: string): Response {
    if (method !== "GET" && method !== "HEAD") return json(405, { error: "method_not_allowed" });
    if (state.draining) return json(503, { status: "draining" });
    const probe = options.readiness?.() ?? { ready: true };
    if (!probe.ready) {
      return json(503, {
        status: "not_ready",
        ...(probe.reason !== undefined ? { reason: probe.reason } : {}),
      });
    }
    return json(200, { status: "ready" });
  }

  return {
    fetch,
    close: () => handler.close(),
    health: () => healthResponse("GET"),
    ready: () => readyResponse("GET"),
    beginDraining(): void {
      state.draining = true;
    },
    sessionCount(): number {
      return sessions.size;
    },
  };
}

/**
 * `Host` validation (DNS rebinding) using the official
 * {@link validateHostHeader} rules, with one documented difference: when
 * the header is absent the URL host is used instead.
 *
 * A missing `Host` is impossible on HTTP/1.1 (the Node adapter always
 * sees it), possible under HTTP/2 (`:authority` may be the only
 * authority field) and the normal state of a fetch-face `Request` built
 * by an injected `fetch`. Falling back to the request URL keeps the same
 * allowlist check — the URL host is exactly what a rebinding attack would
 * have to satisfy too — instead of rejecting well-formed requests.
 *
 * @param request - The incoming request.
 * @param allowedHostnames - Allowed hostnames (SDK convention).
 * @returns The official `403` JSON-RPC error, or `undefined` when allowed.
 */
function validateHostRequest(
  request: Request,
  allowedHostnames: readonly string[],
): Response | undefined {
  const headerHost = request.headers.get("host");
  const effective =
    headerHost !== null && headerHost.trim() !== "" ? headerHost : new URL(request.url).host;
  const result = validateHostHeader(effective, [...allowedHostnames]);
  if (result.ok) return undefined;
  // Same body shape as the official `hostHeaderValidationResponse`.
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: result.message }, id: null },
    { status: 403, headers: { "Content-Type": "application/json" } },
  );
}

/** JSON response helper (no secrets ever placed in gate bodies). */
function json(
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

/** Re-frames a handler response so a header can be attached (immutable responses). */
function withSessionHeader(response: Response, sessionId: string): Response {
  const headers = new Headers(response.headers);
  headers.set(SESSION_HEADER, sessionId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Context expiry for session-bound requests follows the session's absolute lifetime. */
function bindContextExpiry(context: SecurityContext, session: RemoteSession): SecurityContext {
  if (context.expiresAt === session.absoluteExpiresAt) return context;
  return { ...context, expiresAt: session.absoluteExpiresAt };
}

/** True when the parsed body contains a legacy `initialize` request (single or batch). */
function containsInitialize(parsedBody: unknown): boolean {
  if (Array.isArray(parsedBody)) return parsedBody.some((entry) => isInitializeRequest(entry));
  return isInitializeRequest(parsedBody);
}

/** Safe OAuth failure label (codes only — never header/token contents). */
function oauthReason(error: unknown): string {
  const candidate = error as { readonly code?: unknown };
  return typeof candidate.code === "string" ? candidate.code : "invalid_token";
}

type BoundedBody = { readonly ok: true; readonly value: unknown } | { readonly ok: false };

/**
 * Reads the request body from a **clone** (the original stays readable
 * for the MCP handler) under a hard byte bound.
 *
 * @returns parsed JSON, `ok:false` for unparseable bodies (the handler
 *   re-reads the original and answers with its own protocol error), or
 *   `null` when the bound is exceeded (413).
 */
async function readBodyBounded(request: Request, maxBytes: number): Promise<BoundedBody | null> {
  if (request.body === null) return { ok: false };
  let clone: Request;
  try {
    clone = request.clone();
  } catch {
    return { ok: false };
  }
  if (clone.body === null) return { ok: false };
  const reader = clone.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value !== undefined) {
      total += value.byteLength;
      if (total > maxBytes) {
        // Note: `cancel()` on an undici tee'd stream can hang, so the
        // reader is abandoned without awaiting (the request is dropped
        // here anyway and the handler never runs).
        void reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  }
  const text = new TextDecoder().decode(concat(chunks, total));
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

/** Concatenates read body chunks. */
function concat(chunks: readonly Uint8Array[], total: number): Uint8Array {
  if (chunks.length === 1 && chunks[0] !== undefined) return chunks[0];
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
