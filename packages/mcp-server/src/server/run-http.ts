/**
 * Streamable HTTP server entry point (M009-S05, tasks 2–5; ADR-022).
 *
 * Deliberately mirrors `run-stdio.ts` ordering so the two transports
 * differ only in their transport layer:
 *
 * 1. the principals configuration (`SAGE_MCP_REMOTE_PRINCIPALS_FILE`) and
 *    the bound company are resolved first and **fail closed**: without a
 *    valid configuration the process refuses to start (no listener, no
 *    capability, no degraded mode);
 * 2. the read-only/mutation client is resolved next (same environment
 *    contract as stdio) — an unconfigured client leaves the server
 *    answering `NOT_CONFIGURED` and `/readyz` reporting 503;
 * 3. the gate (`src/http/gate.ts`) is built over the **same**
 *    {@link createSageMcpServer} factory stdio uses, so the capability
 *    registry and the guard are literally the same code path;
 * 4. one `node:http` listener serves it; `/healthz`, `/readyz` and the MCP
 *    endpoint are the only routes;
 * 5. SIGINT/SIGTERM drain first (`/readyz` → 503, new MCP traffic
 *    refused), then close in-flight exchanges and the client, then exit.
 *
 * All configuration values are read from the server-side environment;
 * problems are reported as **names and rules only**, never values.
 * stdout is not used at all (stderr carries diagnostics and the
 * single-line JSON audit events).
 */

import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { McpServerFactory } from "@modelcontextprotocol/server";

import { createStderrAuditSink, createStderrRedactingLogger } from "../audit/index.js";
import {
  createSageMcpHttpHandler,
  DEFAULT_ENDPOINT_PATH,
  DEFAULT_GATE_RATE_LIMITS,
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_SESSION_ABSOLUTE_TTL_MS,
  DEFAULT_SESSION_IDLE_TTL_MS,
  type SageMcpHttpHandler,
} from "../http/gate.js";
import { createNodeRequestListener } from "../http/node-adapter.js";
import { OperationStore } from "../mutations/store.js";
import {
  DEFAULT_REQUEST_LIMITS,
  PrincipalKeyedRateLimiter,
  parseRemotePrincipals,
  remoteSecurityContextFromAuth,
  resolveBoundCompanyId,
  type RemoteAuthConfig,
  type RequestLimits,
} from "../security/index.js";
import { createSageOneClientFromEnv } from "./client-from-env.js";
import { createSageMcpServer } from "./create-server.js";

/** Environment variable names read by this entry point (documented in `docs/mcp/deployment.md`). */
export const HTTP_ENV_VARS = Object.freeze([
  "SAGE_COMPANY_ID",
  "SAGE_MCP_REMOTE_PRINCIPALS_FILE",
  "SAGE_MCP_HTTP_HOST",
  "SAGE_MCP_HTTP_PORT",
  "SAGE_MCP_HTTP_PATH",
  "SAGE_MCP_ALLOWED_HOSTNAMES",
  "SAGE_MCP_ALLOWED_ORIGIN_HOSTNAMES",
  "SAGE_MCP_HTTP_MAX_BODY_BYTES",
  "SAGE_MCP_HTTP_REQUEST_TIMEOUT_MS",
  "SAGE_MCP_HTTP_RATE_MAX",
  "SAGE_MCP_HTTP_RATE_WINDOW_MS",
  "SAGE_MCP_SESSION_IDLE_TTL_MS",
  "SAGE_MCP_SESSION_ABSOLUTE_TTL_MS",
] as const);

/** Default loopback bind: never exposed off-host without an explicit change. */
const DEFAULT_HOST = "127.0.0.1";
/** Default listener port. */
const DEFAULT_PORT = 3000;

/** Parsed HTTP configuration; `undefined` means "refuse to start". */
interface HttpConfig {
  readonly auth: RemoteAuthConfig;
  readonly host: string;
  readonly port: number;
  readonly endpointPath: string;
  readonly allowedHostnames: readonly string[] | undefined;
  readonly allowedOriginHostnames: readonly string[] | undefined;
  readonly maxRequestBodyBytes: number;
  readonly requestTimeoutMs: number;
  readonly limits: RequestLimits;
  readonly sessionIdleTtlMs: number;
  readonly sessionAbsoluteTtlMs: number;
}

/**
 * Starts the MCP server over the Streamable HTTP transport.
 *
 * @param env - Environment map (injectable for tests; defaults to `process.env`).
 * @returns The listening server and gate (tests take control of both); on
 *   invalid configuration the process exits with code 1 (fail closed)
 *   after printing the safe problem list to stderr.
 * @public
 */
export function runHttpServer(env: NodeJS.ProcessEnv = process.env): {
  readonly server: Server;
  readonly gate: SageMcpHttpHandler;
} {
  const config = resolveHttpConfig(env);
  if (config === undefined) {
    // Names and rules only (already sanitised); exit before any socket opens.
    process.exit(1);
  }

  const { client, problems } = createSageOneClientFromEnv(env);
  for (const problem of problems)
    console.error(`[sage-one-accounting-mcp] configuration: ${problem}`);
  if (client === undefined) {
    console.error(
      "[sage-one-accounting-mcp] no Sage client configured; capabilities return NOT_CONFIGURED and /readyz reports 503",
    );
  }

  const audit = createStderrAuditSink();
  // One store and one principal-keyed limiter for the whole process: prepared
  // operations and rate windows must survive across requests.
  const operationStore = new OperationStore();
  const rateLimiter = new PrincipalKeyedRateLimiter(config.limits);

  const factory: McpServerFactory = (ctx) =>
    createSageMcpServer({
      client,
      ...(client !== undefined ? { mutations: client } : {}),
      // The gate stamps the trusted remote context; without it the guard
      // denies everything (fail closed — never a local fallback).
      security: remoteSecurityContextFromAuth(ctx.authInfo),
      audit,
      operationStore,
      rateLimiter: rateLimiter.forPrincipal(ctx.authInfo?.clientId ?? "unauthenticated"),
    });

  const gate = createSageMcpHttpHandler({
    factory,
    auth: config.auth,
    endpointPath: config.endpointPath,
    ...(config.allowedHostnames !== undefined ? { allowedHostnames: config.allowedHostnames } : {}),
    ...(config.allowedOriginHostnames !== undefined
      ? { allowedOriginHostnames: config.allowedOriginHostnames }
      : {}),
    maxRequestBodyBytes: config.maxRequestBodyBytes,
    requestTimeoutMs: config.requestTimeoutMs,
    gateRate: {
      maxRequestsPerWindow: config.limits.maxRequestsPerWindow,
      windowMs: config.limits.windowMs,
    },
    session: {
      idleTtlMs: config.sessionIdleTtlMs,
      absoluteTtlMs: config.sessionAbsoluteTtlMs,
    },
    logger: createStderrRedactingLogger(),
    readiness: () =>
      client === undefined ? { ready: false, reason: "client_not_configured" } : { ready: true },
  });

  const server = createServer(
    createNodeRequestListener({
      fetch: (request) => gate.fetch(request),
      maxRequestBodyBytes: config.maxRequestBodyBytes,
    }),
  );

  // Keep connections short enough for the drain to complete promptly.
  server.keepAliveTimeout = 5_000;

  server.listen(config.port, config.host, () => {
    console.error(
      `[sage-one-accounting-mcp] serving MCP over Streamable HTTP on http://${config.host}:${config.port}${config.endpointPath} (TLS assumed at the reverse proxy)`,
    );
  });

  let closing = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (closing) return;
    closing = true;
    console.error(`[sage-one-accounting-mcp] received ${signal}; draining`);

    // 1. Refuse new MCP traffic immediately; /readyz turns 503.
    gate.beginDraining();

    const closeClient = client === undefined ? Promise.resolve() : client.shutdown();
    closeClient
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[sage-one-accounting-mcp] client shutdown error: ${message}`);
      })
      // 2. Stop accepting connections, then let in-flight exchanges finish.
      .then(
        () =>
          new Promise<void>((resolve) => {
            server.close(() => resolve());
            server.closeIdleConnections?.();
          }),
      )
      // 3. Tear down the MCP handler (aborts in-flight exchanges).
      .then(() => gate.close())
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[sage-one-accounting-mcp] shutdown error: ${message}`);
      })
      .finally(() => {
        process.exit(0);
      });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  return { server, gate };
}

/**
 * Reads and validates every HTTP-side configuration value.
 *
 * @param env - Environment map.
 * @returns The configuration, or `undefined` when it is unsafe to start.
 */
function resolveHttpConfig(env: NodeJS.ProcessEnv): HttpConfig | undefined {
  const problems: string[] = [];

  const bound = resolveBoundCompanyId(env);
  problems.push(...bound.problems);

  const principalsPath = env["SAGE_MCP_REMOTE_PRINCIPALS_FILE"];
  if (principalsPath === undefined || principalsPath.trim() === "") {
    problems.push("SAGE_MCP_REMOTE_PRINCIPALS_FILE is not set");
  } else if (bound.companyId !== undefined) {
    const loaded = loadPrincipals(principalsPath.trim(), bound.companyId, problems);
    if (loaded !== undefined) {
      return {
        auth: loaded,
        host: env["SAGE_MCP_HTTP_HOST"] ?? DEFAULT_HOST,
        port: readPositiveInt(
          env["SAGE_MCP_HTTP_PORT"],
          DEFAULT_PORT,
          "SAGE_MCP_HTTP_PORT",
          problems,
        ),
        endpointPath: env["SAGE_MCP_HTTP_PATH"] ?? DEFAULT_ENDPOINT_PATH,
        allowedHostnames: readList(env["SAGE_MCP_ALLOWED_HOSTNAMES"]),
        allowedOriginHostnames: readList(env["SAGE_MCP_ALLOWED_ORIGIN_HOSTNAMES"]),
        maxRequestBodyBytes: readPositiveInt(
          env["SAGE_MCP_HTTP_MAX_BODY_BYTES"],
          4 * 1024 * 1024,
          "SAGE_MCP_HTTP_MAX_BODY_BYTES",
          problems,
        ),
        requestTimeoutMs: readPositiveInt(
          env["SAGE_MCP_HTTP_REQUEST_TIMEOUT_MS"],
          DEFAULT_REQUEST_TIMEOUT_MS,
          "SAGE_MCP_HTTP_REQUEST_TIMEOUT_MS",
          problems,
        ),
        limits: {
          ...DEFAULT_REQUEST_LIMITS,
          maxRequestsPerWindow: readPositiveInt(
            env["SAGE_MCP_HTTP_RATE_MAX"],
            DEFAULT_GATE_RATE_LIMITS.maxRequestsPerWindow,
            "SAGE_MCP_HTTP_RATE_MAX",
            problems,
          ),
          windowMs: readPositiveInt(
            env["SAGE_MCP_HTTP_RATE_WINDOW_MS"],
            DEFAULT_GATE_RATE_LIMITS.windowMs,
            "SAGE_MCP_HTTP_RATE_WINDOW_MS",
            problems,
          ),
        },
        sessionIdleTtlMs: readPositiveInt(
          env["SAGE_MCP_SESSION_IDLE_TTL_MS"],
          DEFAULT_SESSION_IDLE_TTL_MS,
          "SAGE_MCP_SESSION_IDLE_TTL_MS",
          problems,
        ),
        sessionAbsoluteTtlMs: readPositiveInt(
          env["SAGE_MCP_SESSION_ABSOLUTE_TTL_MS"],
          DEFAULT_SESSION_ABSOLUTE_TTL_MS,
          "SAGE_MCP_SESSION_ABSOLUTE_TTL_MS",
          problems,
        ),
      };
    }
  }

  for (const problem of problems) {
    console.error(`[sage-one-accounting-mcp] http configuration: ${problem}`);
  }
  return undefined;
}

/** Reads and validates the principals file (contents never printed). */
function loadPrincipals(
  path: string,
  boundCompanyId: number,
  problems: string[],
): RemoteAuthConfig | undefined {
  let contents: string;
  try {
    contents = readFileSync(path, "utf8");
  } catch {
    problems.push("SAGE_MCP_REMOTE_PRINCIPALS_FILE could not be read");
    return undefined;
  }
  const parsed = parseRemotePrincipals(contents, boundCompanyId);
  problems.push(...parsed.problems);
  return parsed.config;
}

/** Reads a positive integer option, reporting the variable name on failure. */
function readPositiveInt(
  raw: string | undefined,
  fallback: number,
  name: string,
  problems: string[],
): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  if (!/^\d+$/.test(raw.trim()) || Number(raw.trim()) <= 0) {
    problems.push(`${name} must be a positive integer`);
    return fallback;
  }
  return Number(raw.trim());
}

/** Reads a comma-separated hostname allowlist, or `undefined` (SDK default). */
function readList(raw: string | undefined): readonly string[] | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
  return entries.length > 0 ? entries : undefined;
}
