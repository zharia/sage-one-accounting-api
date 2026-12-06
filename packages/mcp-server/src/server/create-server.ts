import { McpServer } from "@modelcontextprotocol/server";
import type { AuditSink } from "../audit/index.js";
import type { SageReadOnlyClient } from "../capabilities/client.js";
import type { CapabilityDeps } from "../capabilities/handler.js";
import type { SageMutationClient } from "../mutations/client.js";
import type { OperationStore } from "../mutations/store.js";
import type { RequestLimits, RateLimiter, SecurityContext } from "../security/index.js";
import { registerCapabilities } from "./register-capabilities.js";

/** MCP `serverInfo.name` advertised during the initialize handshake. */
export const MCP_SERVER_NAME = "sage-one-accounting-mcp";

/**
 * MCP `serverInfo.version` advertised during the initialize handshake.
 * Keep in sync with `package.json` `version` (both are bumped together).
 */
export const MCP_SERVER_VERSION = "0.2.0-next.0";

/** Construction options for {@link createSageMcpServer}. */
export interface SageMcpServerOptions {
  /** Overrides {@link MCP_SERVER_NAME}; primarily for tests. */
  readonly name?: string;
  /** Overrides {@link MCP_SERVER_VERSION}; primarily for tests. */
  readonly version?: string;
  /**
   * Read-only Sage client the capability handlers call. When absent every
   * tool/resource fails with the stable `NOT_CONFIGURED` error (used by
   * tests and by stdio startup without `SAGE_*` configuration).
   */
  readonly client?: SageReadOnlyClient | undefined;
  /**
   * Trusted, server-resolved security context every capability is
   * authorized against (M009-S03). When absent every tool/resource is
   * denied with the stable `NOT_CONFIGURED` error — fail closed: no
   * context, no execution. Resolve it with `createLocalSecurityContext`
   * (or `resolveSecurityContext` for tests) **before** this call.
   */
  readonly security?: SecurityContext | undefined;
  /** Audit sink; defaults to a no-op (production wiring uses stderr). */
  readonly audit?: AuditSink | undefined;
  /** Server-side request-limit overrides (rate, timeout, output bound). */
  readonly limits?: Partial<RequestLimits> | undefined;
  /** Injectable clock for expiry/rate/timestamps (tests use fake clocks). */
  readonly clock?: (() => number) | undefined;
  /**
   * Mutation slice of the Sage client (M009-S04, `customers.save`).
   * When absent, `customers.commit_update` answers `NOT_CONFIGURED`;
   * prepare/status still work if a read-only `client` is present.
   */
  readonly mutations?: SageMutationClient | undefined;
  /**
   * Prepared-operation store (M009-S04). Defaults to a fresh in-memory
   * store per server; pass one to share records across servers (tests).
   */
  readonly operationStore?: OperationStore | undefined;
  /**
   * Shared rate-limiter instance for this server (M009-S05). Defaults to a
   * fresh per-process sliding window; Streamable HTTP passes a
   * principal-scoped slice of one shared `PrincipalKeyedRateLimiter` so
   * remote principals are throttled independently across requests.
   */
  readonly rateLimiter?: RateLimiter | undefined;
  /** Approval-window length for prepared operations (default 15 min). */
  readonly operationTtlMs?: number | undefined;
}

/**
 * Builds a configured, not-yet-connected {@link McpServer}.
 *
 * This is the single server-construction path for every transport (stdio
 * now, Streamable HTTP later — ADR-019): capability registration happens
 * here and nowhere else, so both transports share one capability
 * registry. The caller owns transport startup.
 *
 * M009-S02 registers the curated read-only tool/resource catalogue
 * (`docs/mcp/capabilities.md`); M009-S03 adds the security context,
 * audit sink and request limits that the shared
 * {@link registerCapabilities} guard enforces on every call. Registering
 * before connecting is safe — the MCP SDK only requires registration to
 * precede `connect`.
 */
export function createSageMcpServer(options: SageMcpServerOptions = {}): McpServer {
  const server = new McpServer({
    name: options.name ?? MCP_SERVER_NAME,
    version: options.version ?? MCP_SERVER_VERSION,
  });
  const deps: CapabilityDeps = {
    ...(options.client !== undefined ? { client: options.client } : {}),
    ...(options.security !== undefined ? { security: options.security } : {}),
    ...(options.audit !== undefined ? { audit: options.audit } : {}),
    ...(options.limits !== undefined ? { limits: options.limits } : {}),
    ...(options.rateLimiter !== undefined ? { rateLimiter: options.rateLimiter } : {}),
    ...(options.clock !== undefined ? { clock: options.clock } : {}),
    ...(options.mutations !== undefined ? { mutations: options.mutations } : {}),
    ...(options.operationStore !== undefined ? { operationStore: options.operationStore } : {}),
    ...(options.operationTtlMs !== undefined ? { operationTtlMs: options.operationTtlMs } : {}),
  };
  registerCapabilities(server, deps);
  return server;
}
