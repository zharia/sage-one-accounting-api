/**
 * Mutation-workflow error classes (M009-S04).
 *
 * Messages are authored in this package from operation ids, states and
 * rules only — never from upstream payloads, credentials or stacks — so
 * they are safe to surface verbatim through `toMcpErrorPayload`.
 *
 * Every class maps to a stable `MCP_ERROR_CODES` entry with
 * `retryable: false`: a financial mutation is never automatically
 * retried, and an uncertain outcome must be reconciled, not replayed.
 */

/** Why {@link OperationConflictError} refused the operation. @public */
export type OperationConflictReason =
  /** The record is not in a state that allows this action. */
  | "invalid_state"
  /** Another commit already claimed the record (`committing`/terminal). */
  | "concurrent_commit"
  /** The operation already reached a terminal state (replay attempt). */
  | "already_finalized"
  /** The store already holds this operation id. */
  | "duplicate_id"
  /** The store is full of live records and could not evict any. */
  | "store_full";

const CONFLICT_MESSAGES: Readonly<Record<OperationConflictReason, string>> = Object.freeze({
  invalid_state: "The operation is not in a state that allows this action.",
  concurrent_commit:
    "The operation is already being committed; wait for its outcome instead of retrying.",
  already_finalized:
    "The operation has already finished; a committed operation cannot be committed again.",
  duplicate_id: "An operation with this id already exists.",
  store_full: "No operation records could be evicted; retry after unfinished operations resolve.",
});

/**
 * Raised when an action conflicts with the operation's state, another
 * in-flight commit, or the store.
 *
 * Mapped to the stable `OPERATION_CONFLICT` code (`retryable: false`).
 *
 * @public
 */
export class OperationConflictError extends Error {
  /**
   * @param reason - Machine-readable conflict reason (non-secret).
   */
  constructor(readonly reason: OperationConflictReason) {
    super(CONFLICT_MESSAGES[reason]);
    this.name = "OperationConflictError";
  }
}

/**
 * Raised when the requested operation id is unknown to this server
 * (never prepared here, already evicted, or lost to a process restart).
 *
 * Mapped to the stable `OPERATION_NOT_FOUND` code (`retryable: false`).
 *
 * @public
 */
export class OperationNotFoundError extends Error {
  /**
   * @param operationId - The unknown operation id (server UUID, non-secret).
   */
  constructor(readonly operationId: string) {
    super(
      `Operation ${operationId} does not exist on this server. Prepare it again and review the preview before committing.`,
    );
    this.name = "OperationNotFoundError";
  }
}

/**
 * Raised when the approval window elapsed before the commit claimed the
 * record. The record transitions to `expired`; nothing was sent
 * upstream.
 *
 * Mapped to the stable `OPERATION_EXPIRED` code (`retryable: false`).
 *
 * @public
 */
export class OperationExpiredError extends Error {
  constructor() {
    super(
      "The prepared operation expired before it was committed. Nothing was sent to Sage. Prepare a new operation and review it again.",
    );
    this.name = "OperationExpiredError";
  }
}

/**
 * Raised when the stored payload no longer matches its recorded
 * canonical hash (tampering or corruption). The record transitions to
 * `failed`; nothing is sent upstream.
 *
 * Mapped to the stable `OPERATION_INTEGRITY_ERROR` code
 * (`retryable: false`).
 *
 * @public
 */
export class OperationIntegrityError extends Error {
  constructor() {
    super(
      "The stored operation payload failed integrity verification and was rejected. Nothing was sent to Sage; prepare the operation again.",
    );
    this.name = "OperationIntegrityError";
  }
}

/**
 * Raised when a commit reached an ambiguous upstream outcome: the
 * response was lost, timed out or could not be interpreted, so the
 * mutation may or may not have been applied.
 *
 * The record transitions to `outcome_unknown`. The message instructs the
 * operator to reconcile via `operations.get` (read-only re-verification)
 * or in Sage directly — **never** by re-running the commit.
 *
 * Mapped to the stable `OUTCOME_UNKNOWN` code (`retryable: false`).
 *
 * @public
 */
export class OutcomeUnknownError extends Error {
  /**
   * @param operationId - The operation whose outcome is uncertain.
   */
  constructor(readonly operationId: string) {
    super(
      `The upstream outcome of operation ${operationId} is unknown: the response was lost or ambiguous, so the change may or may not have been applied. Do not retry the commit. Call operations.get with this operation id to re-verify without repeating the mutation, or reconcile manually in Sage.`,
    );
    this.name = "OutcomeUnknownError";
  }
}
