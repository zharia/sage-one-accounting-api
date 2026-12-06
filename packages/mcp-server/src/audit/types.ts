/**
 * Audit event model (M009-S03, task 5).
 *
 * An audit event answers **who did what, with what outcome, where it was
 * correlated** — and nothing else. Accounting payloads, tool inputs,
 * tool outputs, credentials and headers are deliberately absent from the
 * contract: there is no field to put them in.
 */

import type { McpErrorCode } from "../errors/types.js";
import type { OperationState, OperationType } from "../mutations/states.js";
import type { PermissionScope, SecurityMode } from "../security/types.js";

/** Outcome of one capability invocation. @public */
export type AuditOutcome = "allowed" | "denied" | "error";

/** Whether the audited capability is a tool or a resource read. @public */
export type AuditCapabilityKind = "tool" | "resource";

/**
 * Why an invocation was denied or failed (non-secret, stable labels).
 *
 * The `operation_*` reasons belong to the M009-S04 mutation workflow and
 * are emitted on state-transition audit events (never with a payload).
 *
 * @public
 */
export type AuditReason =
  | "security_context_missing"
  | "security_context_expired"
  | "unknown_capability"
  | "permission_denied"
  | "rate_limited"
  | "client_missing"
  | "company_binding_mismatch"
  | "invocation_timeout"
  | "output_too_large"
  | "capability_error"
  | "operation_binding_mismatch"
  | "operation_integrity_mismatch"
  | "operation_expired"
  | "outcome_unknown";

/**
 * One audit record.
 *
 * Required fields are always present (possibly `undefined` for the
 * optional data points) so downstream consumers see a uniform shape.
 * The event carries **no accounting payload**: no amounts, no counterparties,
 * no tool arguments, no tool results.
 *
 * @public
 */
export interface AuditEvent {
  /** ISO-8601 timestamp from the server clock (injectable for tests). */
  readonly at: string;
  /** Per-invocation correlation id (UUID v4) tying the event to its request. */
  readonly correlationId: string;
  /** Deployment mode of the security model. */
  readonly mode: SecurityMode;
  /** Resolved principal id (`unresolved` when no context existed). */
  readonly principalId: string;
  /** Resolved tenant id (`unresolved` when no context existed). */
  readonly tenantId: string;
  /** Bound/authorized company id, when known. */
  readonly companyId: number | undefined;
  /** Tool name or resource URI. */
  readonly capability: string;
  /** Tool vs resource read. */
  readonly kind: AuditCapabilityKind;
  /** Scope the capability required (from the permission registry). */
  readonly scope: PermissionScope | undefined;
  /** Final outcome. */
  readonly outcome: AuditOutcome;
  /** Denial/failure reason; `undefined` for allowed invocations. */
  readonly reason: AuditReason | undefined;
  /** Stable error code surfaced to the caller; `undefined` when allowed. */
  readonly errorCode: McpErrorCode | undefined;
  /** Server-measured duration in milliseconds. */
  readonly durationMs: number | undefined;
  /**
   * Operation id when this event records a mutation state transition
   * (M009-S04). Never present on tool/resource invocation events, which
   * carry no operation context.
   */
  readonly operationId?: string | undefined;
  /** State the operation moved to (state-transition events only). */
  readonly operationState?: OperationState | undefined;
  /** Operation type the transition belongs to (state-transition events only). */
  readonly operationType?: OperationType | undefined;
}

/**
 * Placeholder principal/tenant for events emitted before a security
 * context existed (still audited — a denied call is a security event).
 *
 * @public
 */
export const UNRESOLVED_AUDIT_ID = "unresolved";
