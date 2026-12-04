/**
 * Operation state and type definitions for the controlled mutation
 * workflow (M009-S04).
 *
 * The state machine is deliberately a closed set: every prepared
 * operation starts at `prepared` and moves through explicit, audited
 * transitions (`src/mutations/state-machine.ts`). Terminal states never
 * transition again, which is what makes replay impossible locally.
 */

/**
 * Every state an operation can be in (M009-S04, task 2).
 *
 * - `prepared` — server-side record created; payload stored + hashed.
 * - `validated` — payload round-trip validation and preview succeeded.
 * - `authorized` — server-side authorization (trusted context + binding
 *   + integrity) passed; the commit is about to claim the record.
 * - `committing` — the single upstream `POST /Customer/Save` is in flight.
 * - `succeeded` — upstream confirmed (and post-commit verification ran).
 * - `failed` — upstream definitively rejected the mutation (4xx) or a
 *   local integrity/validation failure terminalised the record.
 * - `outcome_unknown` — the upstream response was lost or ambiguous; the
 *   mutation may or may not have been applied. **Never retried
 *   automatically** (repository hard rule: no retries of financial
 *   mutations).
 * - `expired` — the approval window elapsed before the commit claimed the
 *   record.
 *
 * @public
 */
export const OPERATION_STATES = [
  "prepared",
  "validated",
  "authorized",
  "committing",
  "succeeded",
  "failed",
  "outcome_unknown",
  "expired",
] as const;

/** One operation state. @public */
export type OperationState = (typeof OPERATION_STATES)[number];

/**
 * The mutation operation types this server can prepare/commit
 * (M009-S04 selection — see `docs/mcp/mutations.md`).
 *
 * A prepared operation records its type and every commit tool declares
 * the single type it may act on, so a record can never be committed
 * through a tool for a different operation.
 *
 * @public
 */
export const OPERATION_TYPES = ["customers.update"] as const;

/** One mutation operation type. @public */
export type OperationType = (typeof OPERATION_TYPES)[number];
