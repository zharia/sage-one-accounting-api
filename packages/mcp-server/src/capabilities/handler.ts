import { randomUUID } from "node:crypto";

import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/server";

import type { AuditCapabilityKind, AuditEvent, AuditReason, AuditSink } from "../audit/index.js";
import { NOOP_AUDIT_SINK, UNRESOLVED_AUDIT_ID } from "../audit/index.js";
import type { SageReadOnlyClient } from "./client.js";
import type { SageMutationClient } from "../mutations/client.js";
import type { OperationStore } from "../mutations/store.js";
import {
  AuthorizationDeniedError,
  ContextExpiredError,
  InvocationTimeoutError,
  NOT_CONFIGURED_MESSAGE,
  NotConfiguredError,
  OperationExpiredError,
  OperationIntegrityError,
  OutputTooLargeError,
  OutcomeUnknownError,
  RateLimitedError,
  toMcpErrorPayload,
  type McpErrorPayload,
} from "../errors/index.js";
import {
  assertOutputBounded,
  checkCapabilityPermission,
  contextAllowsCompany,
  DEFAULT_REQUEST_LIMITS,
  isSecurityContextExpired,
  lookupCapabilityPermission,
  SlidingWindowRateLimiter,
  withTimeout,
  type PermissionScope,
  type RateLimiter,
  type RequestLimits,
  type SecurityContext,
} from "../security/index.js";
import { errorEnvelope, toJsonText } from "../schemas/common.js";

/**
 * Capability registration dependencies (M009-S03: security context,
 * audit sink and request limits joined the read-only client).
 *
 * - `client` — the read-only Sage client; absent means `NOT_CONFIGURED`.
 * - `security` — the trusted, server-resolved security context; absent
 *   means every capability is denied with `NOT_CONFIGURED` (fail closed:
 *   no context, no execution).
 * - `audit` — audit sink; defaults to {@link NOOP_AUDIT_SINK}.
 * - `limits` — per-server overrides of {@link DEFAULT_REQUEST_LIMITS}.
 * - `clock` — injectable clock for expiry, rate windows and timestamps
 *   (tests use fake clocks; production uses `Date.now`).
 * - `mutations` — the mutation slice of the Sage client
 *   (`src/mutations/client.ts`, M009-S04); absent means the commit tool
 *   answers `NOT_CONFIGURED`.
 * - `operationStore` / `operationTtlMs` — prepared-operation store and
 *   approval window (M009-S04); defaults to a per-server in-memory store
 *   and a 15-minute TTL.
 *
 * @public
 */
export interface CapabilityDeps {
  readonly client?: SageReadOnlyClient | undefined;
  readonly security?: SecurityContext | undefined;
  readonly audit?: AuditSink | undefined;
  readonly limits?: Partial<RequestLimits> | undefined;
  /**
   * Shared rate-limiter instance for this server (M009-S05). Defaults
   * to a fresh per-process `SlidingWindowRateLimiter`; Streamable HTTP
   * passes `principalKeyedLimiter.forPrincipal(...)` so concurrent
   * remote principals are throttled independently across requests.
   */
  readonly rateLimiter?: RateLimiter | undefined;
  readonly clock?: (() => number) | undefined;
  readonly mutations?: SageMutationClient | undefined;
  readonly operationStore?: OperationStore | undefined;
  readonly operationTtlMs?: number | undefined;
}

/**
 * Server-side authorization and request-limit guard executed by every
 * tool and resource handler before the operation runs (M009-S03).
 *
 * One instance is created per server in `registerCapabilities`, so the
 * rate-limit window and audit sink are shared across all capabilities of
 * that server.
 *
 * @public
 */
export interface CapabilityGuard {
  /**
   * Returns the configured client or fails with `NotConfiguredError`.
   *
   * @param operation - Logical operation name for the error context.
   * @returns The read-only client.
   * @throws {NotConfiguredError} When no client was configured.
   */
  requireClient(operation: string): SageReadOnlyClient;
  /**
   * Authorizes, executes, bounds and audits one tool invocation.
   *
   * Never throws across the protocol boundary: precheck denials and
   * operation failures become `isError: true` results with the stable
   * error envelope.
   *
   * @param operation - Tool name (must be in the permission registry).
   * @param run - The operation; executed only after every check passes.
   * Receives the invocation's `correlationId` so mutation handlers can
   * stamp their state-transition audit events with the same id as the
   * guard's tool event (M009-S04).
   * @returns A successful or error tool result.
   */
  runTool<T>(
    operation: string,
    run: (invocation: { readonly correlationId: string }) => Promise<T>,
  ): Promise<CallToolResult>;
  /**
   * Authorizes, executes, bounds and audits one resource read.
   *
   * MCP has no error channel for resources: denials and failures throw
   * an `Error` carrying the sanitised message only.
   *
   * @param resource - Resource URI (must be in the permission registry).
   * @param run - The read; executed only after every check passes.
   * @returns JSON resource content.
   * @throws {Error} Sanitised failure/denial message.
   */
  readResource<T>(resource: string, run: () => Promise<T>): Promise<ReadResourceResult>;
}

/** Outcome of the pre-execution authorization checks. */
interface Precheck {
  /** Sanitised error payload when denied; `undefined` when allowed. */
  readonly denied: McpErrorPayload | undefined;
  /** Audit reason for a denial; `undefined` when allowed. */
  readonly reason: AuditReason | undefined;
  /** Scope the capability requires (registry), when known. */
  readonly scope: PermissionScope | undefined;
}

const ALLOWED_PRECHECK: Precheck = Object.freeze({
  denied: undefined,
  reason: undefined,
  scope: undefined,
});

class ServerCapabilityGuard implements CapabilityGuard {
  readonly #deps: CapabilityDeps;
  readonly #limits: RequestLimits;
  readonly #limiter: RateLimiter;
  readonly #audit: AuditSink;

  constructor(deps: CapabilityDeps) {
    this.#deps = deps;
    this.#limits = { ...DEFAULT_REQUEST_LIMITS, ...(deps.limits ?? {}) };
    this.#limiter =
      deps.rateLimiter ?? new SlidingWindowRateLimiter(this.#limits, () => this.#now());
    this.#audit = deps.audit ?? NOOP_AUDIT_SINK;
  }

  requireClient(operation: string): SageReadOnlyClient {
    const client = this.#deps.client;
    if (client === undefined) {
      throw new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: ${operation})`);
    }
    return client;
  }

  async runTool<T>(
    operation: string,
    run: (invocation: { readonly correlationId: string }) => Promise<T>,
  ): Promise<CallToolResult> {
    const start = this.#now();
    const correlationId = randomUUID();

    const precheck = this.#precheck(operation, "tool");
    if (precheck.denied !== undefined) {
      this.#record(operation, "tool", precheck, "denied", start, correlationId, precheck.denied);
      return errorToolResult(precheck.denied);
    }

    try {
      const value = await withTimeout(
        () => run({ correlationId }),
        this.#limits.invocationTimeoutMs,
      );
      assertOutputBounded(value, this.#limits.maxOutputBytes);
      this.#record(operation, "tool", precheck, "allowed", start, correlationId, undefined);
      return {
        content: [{ type: "text", text: toJsonText(value) }],
        structuredContent: value,
      };
    } catch (cause) {
      const payload = toMcpErrorPayload(cause, { operation });
      this.#record(
        operation,
        "tool",
        precheck,
        "error",
        start,
        correlationId,
        payload,
        errorReason(cause),
      );
      return errorToolResult(payload);
    }
  }

  async readResource<T>(resource: string, run: () => Promise<T>): Promise<ReadResourceResult> {
    const start = this.#now();
    const correlationId = randomUUID();

    const precheck = this.#precheck(resource, "resource");
    if (precheck.denied !== undefined) {
      this.#record(resource, "resource", precheck, "denied", start, correlationId, precheck.denied);
      // Resources have no isError channel: the sanitised message only.
      throw new Error(precheck.denied.message);
    }

    try {
      const text = toJsonText(await withTimeout(run, this.#limits.invocationTimeoutMs));
      this.#record(resource, "resource", precheck, "allowed", start, correlationId, undefined);
      return { contents: [{ uri: resource, mimeType: "application/json", text }] };
    } catch (cause) {
      const payload = toMcpErrorPayload(cause, { resource });
      this.#record(
        resource,
        "resource",
        precheck,
        "error",
        start,
        correlationId,
        payload,
        errorReason(cause),
      );
      // Sanitised message only — the raw cause (which may embed request
      // details or credentials) is deliberately never attached: MCP
      // surfaces only `message`, and a `cause` chain would give log
      // printers a path back to unsanitised upstream data.
      // eslint-disable-next-line preserve-caught-error -- security: no raw cause
      throw new Error(payload.message);
    }
  }

  /**
   * Fail-closed authorization: context → expiry → registry → scope →
   * rate limit → client → company binding. Every branch produces a safe,
   * pre-sanitised payload.
   */
  #precheck(capability: string, kind: AuditCapabilityKind): Precheck {
    const errorContext = kind === "tool" ? { operation: capability } : { resource: capability };
    const { security, client } = this.#deps;
    const permission = lookupCapabilityPermission(capability);
    const scope = permission?.scope;

    if (security === undefined) {
      return {
        denied: toMcpErrorPayload(
          new NotConfiguredError(
            `${NOT_CONFIGURED_MESSAGE} (trusted security context not resolved)`,
          ),
          errorContext,
        ),
        reason: "security_context_missing",
        scope,
      };
    }

    if (isSecurityContextExpired(security, this.#now())) {
      return {
        denied: toMcpErrorPayload(new ContextExpiredError(), errorContext),
        reason: "security_context_expired",
        scope,
      };
    }

    if (permission === undefined) {
      return {
        denied: toMcpErrorPayload(
          new AuthorizationDeniedError(capability, "unknown_capability"),
          errorContext,
        ),
        reason: "unknown_capability",
        scope: undefined,
      };
    }

    const check = checkCapabilityPermission(security, capability);
    if (!check.allowed) {
      return {
        denied: toMcpErrorPayload(
          new AuthorizationDeniedError(capability, "scope_not_granted"),
          errorContext,
        ),
        reason: "permission_denied",
        scope: check.requiredScope,
      };
    }

    const rate = this.#limiter.check();
    if (!rate.allowed) {
      return {
        denied: toMcpErrorPayload(new RateLimitedError(rate.retryAfterSeconds), errorContext),
        reason: "rate_limited",
        scope: check.scope,
      };
    }

    if (client === undefined) {
      return {
        denied: toMcpErrorPayload(
          new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: ${capability})`),
          errorContext,
        ),
        reason: "client_missing",
        scope: check.scope,
      };
    }

    const boundCompanyId = client.config.companyId;
    if (
      boundCompanyId === undefined ||
      boundCompanyId !== security.binding.companyId ||
      !contextAllowsCompany(security, boundCompanyId)
    ) {
      return {
        denied: toMcpErrorPayload(
          new AuthorizationDeniedError(capability, "company_binding"),
          errorContext,
        ),
        reason: "company_binding_mismatch",
        scope: check.scope,
      };
    }

    return { ...ALLOWED_PRECHECK, scope: check.scope };
  }

  /** Emits one audit event (never throws; sink is responsible for safety). */
  #record(
    capability: string,
    kind: AuditCapabilityKind,
    precheck: Precheck,
    outcome: AuditEvent["outcome"],
    start: number,
    correlationId: string,
    payload: McpErrorPayload | undefined,
    reason?: AuditReason,
  ): void {
    const now = this.#now();
    const security = this.#deps.security;
    const event: AuditEvent = {
      at: new Date(now).toISOString(),
      correlationId,
      mode: security?.mode ?? "local-single-operator",
      principalId: security?.principal.id ?? UNRESOLVED_AUDIT_ID,
      tenantId: security?.tenant.id ?? UNRESOLVED_AUDIT_ID,
      companyId: security?.binding.companyId,
      capability,
      kind,
      scope: precheck.scope,
      outcome,
      reason: outcome === "allowed" ? undefined : (reason ?? precheck.reason),
      errorCode: outcome === "allowed" ? undefined : payload?.code,
      durationMs: Math.max(now - start, 0),
    };
    this.#audit.record(event);
  }

  #now(): number {
    return this.#deps.clock?.() ?? Date.now();
  }
}

/**
 * Creates the per-server capability guard from registration dependencies.
 *
 * @param deps - Capability registration dependencies.
 * @returns The guard shared by every registered tool and resource.
 * @public
 */
export function createCapabilityGuard(deps: CapabilityDeps): CapabilityGuard {
  return new ServerCapabilityGuard(deps);
}

/** Maps an execution failure to its audit reason. */
function errorReason(cause: unknown): AuditReason {
  if (cause instanceof InvocationTimeoutError) return "invocation_timeout";
  if (cause instanceof OutputTooLargeError) return "output_too_large";
  // M009-S04 mutation-workflow failures (payload-free labels only).
  if (cause instanceof AuthorizationDeniedError && cause.reason === "operation_binding") {
    return "operation_binding_mismatch";
  }
  if (cause instanceof OperationIntegrityError) return "operation_integrity_mismatch";
  if (cause instanceof OperationExpiredError) return "operation_expired";
  if (cause instanceof OutcomeUnknownError) return "outcome_unknown";
  return "capability_error";
}

/** Builds the `isError: true` tool result for a sanitised payload. */
function errorToolResult(payload: McpErrorPayload): CallToolResult {
  return {
    content: [{ type: "text", text: payload.message }],
    isError: true,
    structuredContent: errorEnvelope(payload),
  };
}
