/**
 * Prepared-operation record contracts (M009-S04, task 3).
 *
 * A record is the server-side source of truth for one mutation: the
 * validated payload, its canonical hash, and the binding to the trusted
 * principal/tenant/company plus operation type and expiry. Tool
 * arguments can never supply any of those fields — they are copied from
 * the resolved {@link SecurityContext} at prepare time.
 *
 * Records carry **no credentials**; the payload is accounting data that
 * is never written to the audit trail (only `operationId`, state and
 * type are, see `src/audit/types.ts`).
 */

import type { McpErrorCode } from "../errors/types.js";
import type { OperationState, OperationType } from "./states.js";

/**
 * Default approval window for a prepared operation: 15 minutes.
 *
 * After `expiresAt` the record transitions to `expired` and a commit is
 * refused — an operator must prepare and review the operation again.
 *
 * @public
 */
export const DEFAULT_OPERATION_TTL_MS = 15 * 60 * 1000;

/**
 * Result of post-commit verification (task 7).
 *
 * - `not_attempted` — verification has not run yet.
 * - `verified` — the stored entity matches every submitted field.
 * - `diverged` — the entity exists but some fields differ (reported, not
 *   retried).
 * - `inconclusive` — the write was confirmed upstream but the read-back
 *   could not be performed.
 * - `contradicted` — upstream confirmed the write but the entity cannot
 *   be read back; the outcome is uncertain (`outcome_unknown`).
 *
 * @public
 */
export type VerificationState =
  "not_attempted" | "verified" | "diverged" | "inconclusive" | "contradicted";

/**
 * Trusted identity/company a prepared operation is bound to.
 *
 * Copied from the server-resolved security context at prepare time and
 * re-checked on every commit/status read — never from tool arguments.
 *
 * @public
 */
export interface OperationBinding {
  readonly principalId: string;
  readonly tenantId: string;
  readonly companyId: number;
}

/** Sanitised failure recorded on a terminal record. @public */
export interface OperationFailure {
  readonly code: McpErrorCode;
  readonly message: string;
}

/**
 * One server-side operation record.
 *
 * Records are immutable values: transitions return a new record
 * (`src/mutations/state-machine.ts`) which the store replaces.
 *
 * @template P - Validated payload type.
 * @public
 */
export interface OperationRecord<P = unknown> {
  /** UUID v4 assigned by the server at prepare time. */
  readonly operationId: string;
  /** Which mutation this record represents (bound at prepare time). */
  readonly operationType: OperationType;
  /** Current state-machine state. */
  readonly state: OperationState;
  /** Trusted principal/tenant/company binding. */
  readonly binding: OperationBinding;
  /** Validated payload; sent verbatim to the SDK on commit. */
  readonly payload: P;
  /** SHA-256 of the canonical JSON payload (re-verified at commit). */
  readonly payloadHash: string;
  /** Epoch ms when the record was created. */
  readonly createdAt: number;
  /** Epoch ms of the last state transition. */
  readonly updatedAt: number;
  /** Epoch ms after which the record must not be committed. */
  readonly expiresAt: number;
  /** Upstream entity id, once known (set from a confirmed response). */
  readonly targetId?: number | undefined;
  /** Post-commit verification outcome, once known. */
  readonly verification?: VerificationState | undefined;
  /** Sanitised failure detail on terminal `failed` records. */
  readonly failure?: OperationFailure | undefined;
}
