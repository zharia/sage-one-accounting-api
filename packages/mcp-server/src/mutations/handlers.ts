/**
 * Mutation handlers: prepare → validate → authorize → commit → verify
 * (M009-S04, tasks 4–7).
 *
 * One generic implementation over {@link OperationDefinition}:
 *
 * - **prepare** (`prepareOperation`) validates the payload, loads the
 *   current entity state for a human-readable from/to preview, stores a
 *   `prepared` record bound to the trusted principal/tenant/company,
 *   round-trip-validates it and returns the preview plus a
 *   machine-readable operation reference.
 * - **commit** (`commitOperation`) re-checks expiry, binding, payload
 *   integrity and state **before** claiming the record synchronously
 *   (`validated → authorized → committing`), then performs **exactly
 *   one** `save` call. Rejections are terminal (`failed`); ambiguous
 *   outcomes (lost response, timeout, 5xx, unparseable body) become
 *   `outcome_unknown` with `OUTCOME_UNKNOWN` — never a retry.
 * - **status/recovery** (`getOperation`) reads the record and, when it
 *   is `outcome_unknown` with a known entity id, re-verifies with
 *   **read-only GETs only** — verify-without-retry semantics.
 *
 * Every state change emits an audit event carrying `operationId`,
 * `operationState` and `operationType` — never the payload.
 */

import { randomUUID } from "node:crypto";

import type { Customer } from "@bytemoney/sage-one-accounting-api";

import type { AuditEvent, AuditOutcome, AuditReason } from "../audit/index.js";
import { UNRESOLVED_AUDIT_ID } from "../audit/index.js";
import type { SageReadOnlyClient } from "../capabilities/client.js";
import { CapabilityInputError } from "../errors/input-error.js";
import {
  AuthorizationDeniedError,
  NOT_CONFIGURED_MESSAGE,
  NotConfiguredError,
  OperationConflictError,
  OperationExpiredError,
  OperationIntegrityError,
  OperationNotFoundError,
  OutcomeUnknownError,
  toMcpErrorPayload,
  type McpErrorCode,
} from "../errors/index.js";
import { CustomerSchema } from "../schemas/customers.js";
import {
  CommitUpdateOutputSchema,
  OperationGetOutputSchema,
  OperationIdInputSchema,
  PrepareUpdateOutputSchema,
  type CommitUpdateOutput,
  type OperationGetOutput,
  type OperationRef,
  type PrepareUpdateOutput,
  type VerificationResult,
} from "../schemas/mutations.js";
import { contextAllowsCompany } from "../security/index.js";
import type { PermissionScope, SecurityContext } from "../security/types.js";
import type { OperationDefinition, VerificationOutcome } from "./definition.js";
import { hashPayload } from "./hash.js";
import { getOperationDefinition } from "./registry.js";
import { canTransition, isExpirableState, isTerminalState, transition } from "./state-machine.js";
import type { MutationRuntime } from "./runtime.js";
import type { OperationRecord } from "./types.js";

/** Recovery block appended to `operations.get` output. */
interface Recovery {
  readonly action: "none" | "reverified" | "manual_reconciliation" | "expired";
  readonly guidance: string;
}

/** Extra output produced by a recovery read. */
interface RecoveryOutput {
  readonly recovery: Recovery;
  readonly verification?: VerificationResult;
  readonly customer?: unknown;
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function requireSecurity(runtime: MutationRuntime): SecurityContext {
  const { security } = runtime;
  if (security === undefined) {
    throw new NotConfiguredError(
      `${NOT_CONFIGURED_MESSAGE} (trusted security context not resolved)`,
    );
  }
  return security;
}

function requireClient(runtime: MutationRuntime, capability: string): SageReadOnlyClient {
  if (runtime.client === undefined) {
    throw new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: ${capability})`);
  }
  return runtime.client;
}

function requireMutationClient(
  runtime: MutationRuntime,
  capability: string,
): NonNullable<MutationRuntime["mutations"]> {
  if (runtime.mutations === undefined) {
    throw new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: ${capability})`);
  }
  return runtime.mutations;
}

function parseOperationId(raw: unknown): string {
  const result = OperationIdInputSchema.safeParse(raw);
  if (!result.success) {
    throw new CapabilityInputError(
      "Invalid operationId: expected a UUID previously returned by a prepare tool.",
    );
  }
  return result.data.operationId;
}

/** Emits one state-transition audit event (payload-free by contract). */
function emitTransition(
  runtime: MutationRuntime,
  args: {
    readonly capability: string;
    readonly scope: PermissionScope;
    readonly correlationId: string;
    readonly record: OperationRecord;
    readonly at: number;
    readonly outcome: AuditOutcome;
    readonly reason?: AuditReason | undefined;
    readonly errorCode?: McpErrorCode | undefined;
  },
): void {
  const security = runtime.security;
  const event: AuditEvent = {
    at: new Date(args.at).toISOString(),
    correlationId: args.correlationId,
    mode: security?.mode ?? "local-single-operator",
    principalId: security?.principal.id ?? UNRESOLVED_AUDIT_ID,
    tenantId: security?.tenant.id ?? UNRESOLVED_AUDIT_ID,
    companyId: security?.binding.companyId,
    capability: args.capability,
    kind: "tool",
    scope: args.scope,
    outcome: args.outcome,
    reason: args.reason ?? (args.outcome === "allowed" ? undefined : "capability_error"),
    errorCode: args.errorCode,
    durationMs: undefined,
    operationId: args.record.operationId,
    operationState: args.record.state,
    operationType: args.record.operationType,
  };
  runtime.audit.record(event);
}

/** Builds the machine-readable operation reference for tool output. */
function toRef(record: OperationRecord): OperationRef {
  return {
    operationId: record.operationId,
    operationType: record.operationType,
    state: record.state,
    payloadHash: record.payloadHash,
    createdAt: new Date(record.createdAt).toISOString(),
    expiresAt: new Date(record.expiresAt).toISOString(),
    binding: {
      principalId: record.binding.principalId,
      tenantId: record.binding.tenantId,
      companyId: record.binding.companyId,
    },
    ...(record.targetId !== undefined ? { targetId: record.targetId } : {}),
    ...(record.verification !== undefined ? { verification: record.verification } : {}),
    ...(record.failure !== undefined
      ? { failure: { code: record.failure.code, message: record.failure.message } }
      : {}),
  };
}

/**
 * Server-side authorization independent of model-supplied arguments:
 * the record must belong to the *current* trusted principal, tenant and
 * company (task 5). Tool arguments carry only the operation id.
 */
function assertOperationBinding(
  record: OperationRecord,
  security: SecurityContext,
  capability: string,
): void {
  const { binding } = record;
  const matches =
    binding.principalId === security.principal.id &&
    binding.tenantId === security.tenant.id &&
    binding.companyId === security.binding.companyId &&
    contextAllowsCompany(security, binding.companyId);
  if (!matches) {
    throw new AuthorizationDeniedError(capability, "operation_binding");
  }
}

/**
 * Recomputes the canonical hash over the stored payload and refuses on
 * mismatch (task 3: payload-substitution defence).
 */
function assertPayloadIntegrity(
  runtime: MutationRuntime,
  record: OperationRecord,
  capability: string,
  correlationId: string,
): void {
  if (hashPayload(record.payload) === record.payloadHash) return;
  if (canTransition(record.state, "failed")) {
    const failed = transition(record, "failed", runtime.clock(), {
      failure: {
        code: "OPERATION_INTEGRITY_ERROR",
        message: "Stored payload failed integrity verification.",
      },
    });
    runtime.store.put(failed);
    emitTransition(runtime, {
      capability,
      scope: "write",
      correlationId,
      record: failed,
      at: failed.updatedAt,
      outcome: "error",
      reason: "operation_integrity_mismatch",
      errorCode: "OPERATION_INTEGRITY_ERROR",
    });
  }
  throw new OperationIntegrityError();
}

/**
 * Classifies an upstream commit failure (task 6, no blind retry):
 *
 * - **Definite rejection** — a Sage error carrying a 4xx status, or a
 *   clearly pre-send refusal (validation/auth/not-found/rate-limit/
 *   conflict): the mutation was not applied → `failed`.
 * - **Ambiguous** — timeouts, network drops, 5xx, unparseable responses
 *   and anything unknown: the mutation may have been applied →
 *   `outcome_unknown`.
 */
function isDefiniteRejection(cause: unknown): boolean {
  if (typeof cause !== "object" || cause === null) return false;
  const name = (cause as { name?: unknown }).name;
  if (typeof name !== "string" || !name.startsWith("Sage")) return false;
  const status = (cause as { status?: unknown }).status;
  if (typeof status === "number" && Number.isFinite(status)) {
    return status >= 400 && status < 500;
  }
  switch (name) {
    case "SageValidationError":
    case "SageAuthenticationError":
    case "SageAuthorizationError":
    case "SageNotFoundError":
    case "SageRateLimitError":
    case "SageConflictError":
      return true;
    default:
      // Timeouts, network errors, 5xx/unknown API errors, response
      // projection failures: conservative — treat as ambiguous.
      return false;
  }
}

async function runVerification(
  definition: OperationDefinition<never> | OperationDefinition<unknown>,
  client: SageReadOnlyClient,
  payload: unknown,
  targetId: number,
): Promise<VerificationOutcome> {
  try {
    return await definition.verify(client, payload as never, targetId);
  } catch {
    // `verify` is contractually non-throwing; belt and braces so a read
    // bug can never crash the commit path or trigger a retry.
    return { outcome: "inconclusive", checkedFields: 0 };
  }
}

function projectCustomer(value: unknown): { customer?: unknown } {
  const parsed = CustomerSchema.safeParse(value);
  return parsed.success ? { customer: parsed.data } : {};
}

function verificationBlock(outcome: VerificationOutcome): VerificationResult {
  return { outcome: outcome.outcome, checkedFields: outcome.checkedFields };
}

/* ------------------------------------------------------------------ */
/* prepare (task 4)                                                    */
/* ------------------------------------------------------------------ */

/**
 * Prepares and validates one operation (tasks 3–4).
 *
 * Sequence: parse payload → load current entity state (preview `from`
 * values) → store `prepared` record (bound to the trusted context) →
 * round-trip validation → `validated` → return preview + reference.
 *
 * @template P - Payload type.
 * @param runtime - Shared mutation runtime.
 * @param definition - The operation definition.
 * @param rawInput - Tool arguments (untrusted until parsed).
 * @param correlationId - Correlation id shared with the guard event.
 * @returns The parsed prepare output.
 * @public
 */
export async function prepareOperation<P>(
  runtime: MutationRuntime,
  definition: OperationDefinition<P>,
  rawInput: unknown,
  correlationId: string = randomUUID(),
): Promise<PrepareUpdateOutput> {
  const security = requireSecurity(runtime);
  const client = requireClient(runtime, definition.prepareTool);

  // Validation happens before any record exists: bad input never leaves
  // a half-built operation behind.
  const payload = definition.parsePayload(rawInput);
  const current = await definition.loadCurrent(client, payload);

  const now = runtime.clock();
  const record: OperationRecord<P> = {
    operationId: randomUUID(),
    operationType: definition.operationType,
    state: "prepared",
    binding: {
      principalId: security.principal.id,
      tenantId: security.tenant.id,
      companyId: security.binding.companyId,
    },
    payload,
    payloadHash: hashPayload(payload),
    createdAt: now,
    updatedAt: now,
    expiresAt: now + runtime.ttlMs,
  };
  runtime.store.create(record);
  emitTransition(runtime, {
    capability: definition.prepareTool,
    scope: "write",
    correlationId,
    record,
    at: now,
    outcome: "allowed",
  });

  // Validate step: the stored payload must round-trip the definition
  // schema and reproduce its hash; the preview must build.
  try {
    const roundTrip = definition.parsePayload(record.payload);
    if (hashPayload(roundTrip) !== record.payloadHash) {
      throw new OperationIntegrityError();
    }
    const preview = definition.buildPreview(roundTrip, current);
    const validated = transition(record, "validated", now);
    const output = PrepareUpdateOutputSchema.parse({
      ok: true,
      preview,
      operation: toRef(validated),
    });
    runtime.store.put(validated);
    emitTransition(runtime, {
      capability: definition.prepareTool,
      scope: "write",
      correlationId,
      record: validated,
      at: now,
      outcome: "allowed",
    });
    return output;
  } catch (cause) {
    const payload = toMcpErrorPayload(cause, { operation: definition.prepareTool });
    const failed = transition(record, "failed", runtime.clock(), {
      failure: { code: payload.code, message: payload.message },
    });
    runtime.store.put(failed);
    emitTransition(runtime, {
      capability: definition.prepareTool,
      scope: "write",
      correlationId,
      record: failed,
      at: failed.updatedAt,
      outcome: "error",
      reason:
        payload.code === "OPERATION_INTEGRITY_ERROR" ? "operation_integrity_mismatch" : undefined,
      errorCode: payload.code,
    });
    throw cause;
  }
}

/* ------------------------------------------------------------------ */
/* commit (tasks 5–6)                                                  */
/* ------------------------------------------------------------------ */

/**
 * Commits one prepared operation with server-side authorization and a
 * single, never-retried upstream call (tasks 5–6).
 *
 * @template P - Payload type.
 * @param runtime - Shared mutation runtime.
 * @param definition - The operation definition (declares the only
 * operation type this tool may commit).
 * @param rawInput - Tool arguments: exactly `{ operationId }`.
 * @param correlationId - Correlation id shared with the guard event.
 * @returns The parsed commit output (known outcome).
 * @throws {OperationNotFoundError|OperationExpiredError|
 * OperationConflictError|OperationIntegrityError|
 * AuthorizationDeniedError|OutcomeUnknownError} — plus the original
 * upstream error when Sage definitively rejected the mutation.
 * @public
 */
export async function commitOperation<P>(
  runtime: MutationRuntime,
  definition: OperationDefinition<P>,
  rawInput: unknown,
  correlationId: string = randomUUID(),
): Promise<CommitUpdateOutput> {
  const operationId = parseOperationId(rawInput);
  const security = requireSecurity(runtime);

  const existing = runtime.store.get(operationId);
  if (existing === undefined) {
    throw new OperationNotFoundError(operationId);
  }

  const now = runtime.clock();

  // 1. Approval window.
  if (isExpirableState(existing.state) && now >= existing.expiresAt) {
    const expired = transition(existing, "expired", now);
    runtime.store.put(expired);
    emitTransition(runtime, {
      capability: definition.commitTool,
      scope: "write",
      correlationId,
      record: expired,
      at: now,
      outcome: "denied",
      reason: "operation_expired",
    });
    throw new OperationExpiredError();
  }

  // 2. Binding: principal/tenant/company come from the trusted context,
  //    never from tool arguments (task 5).
  assertOperationBinding(existing, security, definition.commitTool);

  // 3. Operation type: this tool may only commit its own type (task 3).
  if (existing.operationType !== definition.operationType) {
    throw new AuthorizationDeniedError(definition.commitTool, "operation_binding");
  }

  // 4. Payload integrity (task 3): stored payload must still hash-match.
  assertPayloadIntegrity(runtime, existing, definition.commitTool, correlationId);

  // 5. State: only `validated` may be claimed; anything else is a
  //    duplicate/replay attempt or a concurrent commit.
  if (existing.state !== "validated") {
    throw new OperationConflictError(
      existing.state === "committing"
        ? "concurrent_commit"
        : isTerminalState(existing.state)
          ? "already_finalized"
          : "invalid_state",
    );
  }

  // 6. Everything that can fail without touching Sage must fail *here*,
  //    before the record is claimed.
  const mutations = requireMutationClient(runtime, definition.commitTool);
  const client = requireClient(runtime, definition.commitTool);
  const payload = definition.parsePayload(existing.payload);

  // 7. Claim: synchronous, atomic in a single-threaded process — a
  //    second concurrent commit observes `committing` and is refused.
  const authorized = transition(existing, "authorized", now);
  runtime.store.put(authorized);
  emitTransition(runtime, {
    capability: definition.commitTool,
    scope: "write",
    correlationId,
    record: authorized,
    at: now,
    outcome: "allowed",
  });
  const committing = transition(authorized, "committing", now);
  runtime.store.put(committing);
  emitTransition(runtime, {
    capability: definition.commitTool,
    scope: "write",
    correlationId,
    record: committing,
    at: now,
    outcome: "allowed",
  });

  // 8. Exactly one upstream attempt. No retry, no second call — the
  //    repository forbids automatic retries of financial mutations.
  let saved: Customer;
  try {
    saved = await mutations.customers.save(definition.buildWirePayload(payload));
  } catch (cause) {
    throw settleCommitFailure(runtime, definition, committing, cause, correlationId);
  }

  const settledAt = runtime.clock();
  const savedId = typeof saved.ID === "number" ? saved.ID : undefined;
  if (savedId === undefined) {
    // 2xx but no entity id: nothing to verify against → uncertain.
    const unknown = transition(committing, "outcome_unknown", settledAt);
    runtime.store.put(unknown);
    emitTransition(runtime, {
      capability: definition.commitTool,
      scope: "write",
      correlationId,
      record: unknown,
      at: settledAt,
      outcome: "error",
      reason: "outcome_unknown",
      errorCode: "OUTCOME_UNKNOWN",
    });
    throw new OutcomeUnknownError(committing.operationId);
  }

  // 9. Post-commit verification (task 7): read-only GET + field
  //    comparison. Never re-issues the mutation.
  const verification = await runVerification(definition, client, payload, savedId);

  if (verification.outcome === "contradicted") {
    const unknown = transition(committing, "outcome_unknown", settledAt, {
      targetId: savedId,
      verification: "contradicted",
    });
    runtime.store.put(unknown);
    emitTransition(runtime, {
      capability: definition.commitTool,
      scope: "write",
      correlationId,
      record: unknown,
      at: settledAt,
      outcome: "error",
      reason: "outcome_unknown",
      errorCode: "OUTCOME_UNKNOWN",
    });
    throw new OutcomeUnknownError(committing.operationId);
  }

  const done = transition(committing, "succeeded", settledAt, {
    targetId: savedId,
    verification: verification.outcome,
  });
  runtime.store.put(done);
  emitTransition(runtime, {
    capability: definition.commitTool,
    scope: "write",
    correlationId,
    record: done,
    at: settledAt,
    outcome: "allowed",
  });
  return CommitUpdateOutputSchema.parse({
    ok: true,
    operation: toRef(done),
    verification: verificationBlock(verification),
    ...(verification.state !== undefined
      ? projectCustomer(verification.state)
      : projectCustomer(saved)),
  });
}

/**
 * Settles a failed upstream attempt: `failed` for definite rejections,
 * `outcome_unknown` for ambiguous ones. Returns the error to throw.
 */
function settleCommitFailure<P>(
  runtime: MutationRuntime,
  definition: OperationDefinition<P>,
  committing: OperationRecord<P>,
  cause: unknown,
  correlationId: string,
): unknown {
  const at = runtime.clock();

  if (isDefiniteRejection(cause)) {
    const mapped = toMcpErrorPayload(cause, { operation: definition.commitTool });
    const failed = transition(committing, "failed", at, {
      failure: { code: mapped.code, message: mapped.message },
    });
    runtime.store.put(failed);
    emitTransition(runtime, {
      capability: definition.commitTool,
      scope: "write",
      correlationId,
      record: failed,
      at,
      outcome: "error",
      reason: "capability_error",
      errorCode: mapped.code,
    });
    return cause;
  }

  const unknown = transition(committing, "outcome_unknown", at);
  runtime.store.put(unknown);
  emitTransition(runtime, {
    capability: definition.commitTool,
    scope: "write",
    correlationId,
    record: unknown,
    at,
    outcome: "error",
    reason: "outcome_unknown",
    errorCode: "OUTCOME_UNKNOWN",
  });
  return new OutcomeUnknownError(committing.operationId);
}

/* ------------------------------------------------------------------ */
/* status + recovery (task 7)                                          */
/* ------------------------------------------------------------------ */

/**
 * Reads one operation and, when its outcome is unknown, re-verifies it
 * with **read-only** requests (task 7).
 *
 * Recovery semantics:
 *
 * - `outcome_unknown` **with** a known entity id → a fresh GET may
 *   resolve the record to `succeeded` (`reverified`); a definitive
 *   not-found or failed read leaves it `outcome_unknown`
 *   (`manual_reconciliation` guidance — still no mutation retry).
 * - `outcome_unknown` **without** an entity id (lost response) →
 *   `manual_reconciliation`: the operator checks Sage directly; there is
 *   nothing safe to poll.
 * - Expired records surface `expired` guidance (prepare a new one).
 *
 * @param runtime - Shared mutation runtime.
 * @param rawInput - Tool arguments: exactly `{ operationId }`.
 * @param correlationId - Correlation id shared with the guard event.
 * @returns The parsed status output.
 * @public
 */
export async function getOperation(
  runtime: MutationRuntime,
  rawInput: unknown,
  correlationId: string = randomUUID(),
): Promise<OperationGetOutput> {
  const operationId = parseOperationId(rawInput);
  const security = requireSecurity(runtime);

  let record = runtime.store.get(operationId);
  if (record === undefined) {
    throw new OperationNotFoundError(operationId);
  }
  assertOperationBinding(record, security, "operations.get");

  const now = runtime.clock();
  let recovery: RecoveryOutput | undefined;

  if (isExpirableState(record.state) && now >= record.expiresAt) {
    const expired = transition(record, "expired", now);
    runtime.store.put(expired);
    emitTransition(runtime, {
      capability: "operations.get",
      scope: "read",
      correlationId,
      record: expired,
      at: now,
      outcome: "denied",
      reason: "operation_expired",
    });
    record = expired;
    recovery = {
      recovery: {
        action: "expired",
        guidance:
          "The approval window elapsed; nothing was sent to Sage. Prepare a new operation and review it again.",
      },
    };
  } else if (record.state === "outcome_unknown") {
    recovery = await recoverUnknownOperation(runtime, record, correlationId);
    // Recovery may have resolved the record in the store; report its
    // current state, not the pre-recovery snapshot.
    record = runtime.store.get(operationId) ?? record;
  }

  return OperationGetOutputSchema.parse({
    ok: true,
    operation: toRef(record),
    ...(recovery?.verification !== undefined ? { verification: recovery.verification } : {}),
    ...(recovery?.customer !== undefined ? { customer: recovery.customer } : {}),
    ...(recovery !== undefined ? { recovery: recovery.recovery } : {}),
  });
}

/** Read-only re-verification for an `outcome_unknown` record. */
async function recoverUnknownOperation(
  runtime: MutationRuntime,
  record: OperationRecord,
  correlationId: string,
): Promise<RecoveryOutput> {
  if (record.targetId === undefined) {
    return {
      recovery: {
        action: "manual_reconciliation",
        guidance:
          "The response was lost before an entity id was known, so nothing can be polled safely. Do not re-commit. Reconcile manually in Sage (check Customers for the expected record), then prepare a new operation if needed.",
      },
    };
  }

  const definition = getOperationDefinition(record.operationType);
  const client = requireClient(runtime, "operations.get");
  assertPayloadIntegrity(runtime, record, "operations.get", correlationId);
  const payload = definition.parsePayload(record.payload);
  const outcome = await runVerification(definition, client, payload, record.targetId);

  if (outcome.outcome === "verified" || outcome.outcome === "diverged") {
    const resolved = transition(record, "succeeded", runtime.clock(), {
      verification: outcome.outcome,
    });
    runtime.store.put(resolved);
    emitTransition(runtime, {
      capability: "operations.get",
      scope: "read",
      correlationId,
      record: resolved,
      at: resolved.updatedAt,
      outcome: "allowed",
    });
    return {
      recovery: {
        action: "reverified",
        guidance:
          "A read-only re-verification confirmed the entity exists; the uncertainty is resolved without repeating the mutation.",
      },
      verification: verificationBlock(outcome),
      ...projectCustomer(outcome.state),
    };
  }

  return {
    recovery: {
      action: "manual_reconciliation",
      guidance:
        "The entity could not be confirmed by a read-only check. Do not re-commit. Reconcile manually in Sage (check Customers for the expected record); call operations.get again later to re-verify.",
    },
    verification: verificationBlock(outcome),
    ...(outcome.state !== undefined ? projectCustomer(outcome.state) : {}),
  };
}
