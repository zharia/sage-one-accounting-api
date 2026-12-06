/**
 * Operation state machine (M009-S04, task 2).
 *
 * One explicit transition table, one pure `transition` function. Every
 * state change in the mutation workflow goes through this module, so the
 * legal/illegal transition set is testable in isolation and impossible
 * to bypass accidentally:
 *
 * ```text
 * prepared → validated → authorized → committing → succeeded
 *     |           |                       ├──→ failed
 *     |           |                       └──→ outcome_unknown → succeeded (verify only)
 *     └→ expired ←┘
 * ```
 *
 * Terminal states (`succeeded`, `failed`, `expired`) never transition
 * again — that is the local replay barrier: a committed operation cannot
 * be committed a second time.
 */

import { OperationConflictError } from "../errors/mutation.js";
import type { OperationState } from "./states.js";
import type { OperationRecord } from "./types.js";

/**
 * The complete legal transition table. An unlisted `(from, to)` pair is
 * rejected by {@link transition}.
 *
 * Notes:
 *
 * - `authorized → committing` is the synchronous claim performed by the
 *   commit handler; nothing may interleave between the two transitions.
 * - `outcome_unknown → succeeded` exists **only** for read-only
 *   re-verification (task 7): a later GET that positively confirms the
 *   entity may resolve the uncertainty. There is deliberately no
 *   transition back into `committing` — an unknown outcome is never
 *   retried.
 * - `prepared → failed` / `validated → failed` cover local validation or
 *   integrity failures detected before any upstream call.
 *
 * @public
 */
export const OPERATION_TRANSITIONS: Readonly<Record<OperationState, readonly OperationState[]>> =
  Object.freeze({
    prepared: Object.freeze(["validated", "expired", "failed"] as const),
    validated: Object.freeze(["authorized", "expired", "failed"] as const),
    authorized: Object.freeze(["committing"] as const),
    committing: Object.freeze(["succeeded", "failed", "outcome_unknown"] as const),
    outcome_unknown: Object.freeze(["succeeded"] as const),
    succeeded: Object.freeze([] as const),
    failed: Object.freeze([] as const),
    expired: Object.freeze([] as const),
  });

/** States from which no further transition is possible. @public */
export function isTerminalState(state: OperationState): boolean {
  return state === "succeeded" || state === "failed" || state === "expired";
}

/**
 * States subject to the approval window (`expiresAt`): once a commit
 * claims the record (`authorized` and beyond) expiry no longer applies —
 * the mutation is already being attempted.
 *
 * @public
 */
export function isExpirableState(state: OperationState): boolean {
  return state === "prepared" || state === "validated";
}

/**
 * Whether `from → to` is listed in {@link OPERATION_TRANSITIONS}.
 *
 * @param from - Current state.
 * @param to - Desired state.
 * @returns True when the transition is legal.
 * @public
 */
export function canTransition(from: OperationState, to: OperationState): boolean {
  return OPERATION_TRANSITIONS[from].includes(to);
}

/** Fields a transition may update alongside the state. */
export type TransitionPatch = Partial<
  Pick<OperationRecord, "targetId" | "verification" | "failure">
>;

/**
 * Applies a transition, returning the new immutable record.
 *
 * @template P - Payload type.
 * @param record - Current record (never mutated).
 * @param to - Destination state.
 * @param at - Transition time (epoch ms, from the injectable clock).
 * @param patch - Optional field updates (`targetId`, `verification`, `failure`).
 * @returns A new record in state `to` with `updatedAt = at`.
 * @throws {OperationConflictError} When the transition is not legal.
 * @public
 */
export function transition<P>(
  record: OperationRecord<P>,
  to: OperationState,
  at: number,
  patch: TransitionPatch = {},
): OperationRecord<P> {
  if (!canTransition(record.state, to)) {
    throw new OperationConflictError("invalid_state");
  }
  return Object.freeze({
    ...record,
    ...patch,
    state: to,
    updatedAt: at,
  });
}
