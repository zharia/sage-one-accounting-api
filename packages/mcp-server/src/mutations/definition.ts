/**
 * Contract every mutation operation type implements (M009-S04).
 *
 * The handlers (`src/mutations/handlers.ts`) are generic over this
 * interface; `customers.update` is the first (and, for S04, only)
 * implementation. Method syntax is deliberate: it keeps the registry
 * assignable to `OperationDefinition<unknown>` for status reads.
 */

import type { CustomerSaveRequest } from "@bytemoney/sage-one-accounting-api";

import type { SageReadOnlyClient } from "../capabilities/client.js";
import type { OperationPreview } from "../schemas/mutations.js";
import type { CustomerState, CustomerUpdateInput } from "../schemas/customers.js";
import type { OperationType } from "./states.js";
import type { VerificationState } from "./types.js";

/**
 * Result of a post-commit (or recovery) verification read.
 *
 * `not_attempted` never appears here — verification either produced a
 * judgement or was inconclusive.
 *
 * @public
 */
export interface VerificationOutcome {
  /** What the read-only check concluded. */
  readonly outcome: Exclude<VerificationState, "not_attempted">;
  /** How many payload fields were compared. */
  readonly checkedFields: number;
  /** The read-back state, when one was obtained. */
  readonly state?: CustomerState | undefined;
}

/**
 * One mutation operation type.
 *
 * @template P - Validated payload type.
 * @public
 */
export interface OperationDefinition<P> {
  /** Closed-union operation type this definition serves. */
  readonly operationType: OperationType;
  /** Prepare tool name (permission-registry key, write scope). */
  readonly prepareTool: string;
  /** Commit tool name (permission-registry key, write scope). */
  readonly commitTool: string;
  /**
   * Validates a payload (tool input at prepare; stored payload at
   * commit/status time).
   *
   * @param raw - Untrusted value.
   * @returns The validated payload.
   * @throws {CapabilityInputError} When invalid (prepare input) — callers
   * map integrity failures of *stored* payloads separately.
   */
  parsePayload(raw: unknown): P;
  /**
   * Maps the validated payload onto the SDK request body.
   *
   * Implementations must not transform values (no rounding, no
   * defaulting): the payload already carries Sage's wire field names.
   *
   * @param payload - The validated payload.
   * @returns The exact body passed to `client.<service>.save(...)`.
   */
  buildWirePayload(payload: P): CustomerSaveRequest;
  /**
   * Loads the current upstream state of the target entity (prepare-time
   * preview and verification reads).
   *
   * @param client - Read-only client.
   * @param payload - Validated payload (supplies the target id).
   * @returns The projected current state.
   */
  loadCurrent(client: SageReadOnlyClient, payload: P): Promise<CustomerState>;
  /**
   * Builds the human-readable preview for a prepared operation.
   *
   * @param payload - Validated payload (the `to` values).
   * @param current - Current upstream state (the `from` values).
   * @returns The preview shown to the operator.
   */
  buildPreview(payload: P, current: CustomerState): OperationPreview;
  /**
   * Read-only post-commit verification: fetch the entity by id and
   * compare every submitted field. Must never throw — classify failures
   * as `contradicted` (not found) or `inconclusive` (read failed).
   *
   * @param client - Read-only client.
   * @param payload - The payload that was (or should have been) sent.
   * @param targetId - Entity id from the confirmed upstream response.
   * @returns The verification judgement.
   */
  verify(client: SageReadOnlyClient, payload: P, targetId: number): Promise<VerificationOutcome>;
}

/** Convenience alias for the first implementation's payload type. @public */
export type CustomerUpdatePayload = CustomerUpdateInput;
