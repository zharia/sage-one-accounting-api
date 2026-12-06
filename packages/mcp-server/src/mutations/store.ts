/**
 * In-process operation store (M009-S04, task 6).
 *
 * **Deployment model — local single-operator stdio process** (see
 * `docs/mcp/mutations.md`, "Operation retention"): records live in the
 * memory of the one MCP server process and are lost when it exits.
 *
 * Consequences (documented honestly):
 *
 * - Replay stays impossible across restarts: operation ids are server
 *   UUIDs, and a commit for an id the process no longer holds answers
 *   `OPERATION_NOT_FOUND` — a replayed/stale reference can never re-enter
 *   `committing`.
 * - An in-flight or `outcome_unknown` record does **not** survive a
 *   restart: after an unclean exit the operator must reconcile in Sage
 *   (or via `customers.list`) before preparing anything new.
 * - A durable operation store is deferred to M009-S05 (remote mode),
 *   tracked in `milestones/technical-debt.md`.
 *
 * Records are replaced atomically inside synchronous code (JavaScript is
 * single-threaded), which is what makes the `authorized → committing`
 * claim a local duplicate-commit barrier.
 */

import { OperationConflictError } from "../errors/mutation.js";
import type { OperationRecord } from "./types.js";
import { isExpirableState, isTerminalState } from "./state-machine.js";

/**
 * Hard cap on retained records. When the cap is reached, evictable
 * records are dropped oldest-first: terminal records and records whose
 * approval window has already elapsed (they can never be committed
 * again). `outcome_unknown` records are never evicted — they are the
 * ones an operator may still need to reconcile.
 *
 * @public
 */
export const MAX_RETAINED_OPERATIONS = 1000;

/**
 * Map-backed store of operation records, one instance per server.
 *
 * @public
 */
export class OperationStore {
  readonly #records = new Map<string, OperationRecord>();
  readonly #now: () => number;

  /**
   * @param now - Injectable clock (defaults to `Date.now`; tests pass a
   * fake clock so expiry-based eviction stays deterministic).
   */
  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  /**
   * Inserts a new record.
   *
   * @param record - The freshly prepared record.
   * @throws {OperationConflictError} When the id already exists
   * (`duplicate_id`) or no record can be evicted to stay below
   * {@link MAX_RETAINED_OPERATIONS} (`store_full`).
   * @public
   */
  create(record: OperationRecord): void {
    if (this.#records.has(record.operationId)) {
      throw new OperationConflictError("duplicate_id");
    }
    if (this.#records.size >= MAX_RETAINED_OPERATIONS) {
      this.#evict();
      if (this.#records.size >= MAX_RETAINED_OPERATIONS) {
        throw new OperationConflictError("store_full");
      }
    }
    this.#records.set(record.operationId, record);
  }

  /**
   * Looks up one record.
   *
   * @param operationId - Server-assigned operation id.
   * @returns The record, or `undefined` when unknown/evicted.
   * @public
   */
  get(operationId: string): OperationRecord | undefined {
    return this.#records.get(operationId);
  }

  /**
   * Replaces a record (used by every state transition).
   *
   * @param record - The record produced by `transition`.
   * @public
   */
  put(record: OperationRecord): void {
    this.#records.set(record.operationId, record);
  }

  /** Number of retained records (tests/diagnostics). @public */
  get size(): number {
    return this.#records.size;
  }

  /** Drops every record (tests only). @public */
  clear(): void {
    this.#records.clear();
  }

  /** Evicts the oldest evictable records until the store is under the cap. */
  #evict(): void {
    const now = this.#now();
    const evictable = [...this.#records.values()]
      .filter(
        (record) =>
          isTerminalState(record.state) ||
          (isExpirableState(record.state) && record.expiresAt <= now),
      )
      .sort((a, b) => a.updatedAt - b.updatedAt);
    for (const record of evictable) {
      if (this.#records.size < MAX_RETAINED_OPERATIONS) break;
      this.#records.delete(record.operationId);
    }
  }
}
