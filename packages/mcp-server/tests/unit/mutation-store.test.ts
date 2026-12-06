/**
 * Unit tests: in-memory operation store (M009-S04, task 6).
 *
 * Proves create/get/put semantics, duplicate-id refusal, the retention
 * cap with oldest-first eviction of terminal/expired records, and that
 * `outcome_unknown` records are never evicted (they are the ones an
 * operator may still need to reconcile). Injected clock — no sleeps, no
 * network, no secrets.
 */
import { describe, expect, it } from "vitest";

import { OperationConflictError } from "../../src/errors/mutation.js";
import { MAX_RETAINED_OPERATIONS, OperationStore } from "../../src/mutations/store.js";
import type { OperationState } from "../../src/mutations/states.js";
import type { OperationRecord } from "../../src/mutations/types.js";

let seq = 0;
function record(state: OperationState, overrides: Partial<OperationRecord> = {}): OperationRecord {
  seq += 1;
  return {
    operationId: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    operationType: "customers.update",
    state,
    binding: { principalId: "op", tenantId: "local", companyId: 1 },
    payload: { ID: seq, Name: "x" },
    payloadHash: "0".repeat(64),
    createdAt: seq * 1_000,
    updatedAt: seq * 1_000,
    expiresAt: seq * 1_000 + 60_000,
    ...overrides,
  };
}

describe("OperationStore", () => {
  it("creates, reads back and replaces records", () => {
    const store = new OperationStore(() => 0);
    const prepared = record("prepared");
    store.create(prepared);
    expect(store.get(prepared.operationId)).toEqual(prepared);
    expect(store.size).toBe(1);

    const validated = { ...prepared, state: "validated" as const };
    store.put(validated);
    expect(store.get(prepared.operationId)?.state).toBe("validated");
    expect(store.size).toBe(1);

    store.clear();
    expect(store.get(prepared.operationId)).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it("refuses duplicate operation ids", () => {
    const store = new OperationStore(() => 0);
    const first = record("prepared");
    store.create(first);
    expect(() => store.create({ ...first, state: "validated" })).toThrow(OperationConflictError);
    try {
      store.create({ ...first, state: "validated" });
    } catch (cause) {
      expect((cause as OperationConflictError).reason).toBe("duplicate_id");
    }
  });

  it("evicts the oldest terminal record once the cap is reached", () => {
    let now = 0;
    const store = new OperationStore(() => now);
    for (let i = 0; i < MAX_RETAINED_OPERATIONS; i += 1) {
      now = i;
      store.create(record("succeeded"));
    }
    expect(store.size).toBe(MAX_RETAINED_OPERATIONS);

    const fresh = record("validated");
    store.create(fresh);
    expect(store.size).toBe(MAX_RETAINED_OPERATIONS);
    // The oldest (smallest updatedAt) succeeded record is gone; the new
    // live record is present.
    expect(store.get(fresh.operationId)).toBeDefined();
    const oldestId = `00000000-0000-4000-8000-${String(1).padStart(12, "0")}`;
    expect(store.get(oldestId)).toBeUndefined();
  });

  it("evicts expired-but-uncommitted records before refusing new ones", () => {
    const now = 100_000;
    const store = new OperationStore(() => now);
    // Cap filled with `prepared` records whose window has elapsed.
    for (let i = 0; i < MAX_RETAINED_OPERATIONS; i += 1) {
      store.create(record("prepared", { expiresAt: 1 }));
    }
    expect(store.size).toBe(MAX_RETAINED_OPERATIONS);

    const fresh = record("validated");
    expect(() => store.create(fresh)).not.toThrow();
    expect(store.get(fresh.operationId)).toBeDefined();
  });

  it("never evicts outcome_unknown records — a full store refuses new ones", () => {
    const store = new OperationStore(() => 0);
    for (let i = 0; i < MAX_RETAINED_OPERATIONS; i += 1) {
      store.create(record("outcome_unknown"));
    }
    expect(store.size).toBe(MAX_RETAINED_OPERATIONS);

    try {
      store.create(record("validated"));
      expect.unreachable("store_full must be raised");
    } catch (cause) {
      expect(cause).toBeInstanceOf(OperationConflictError);
      expect((cause as OperationConflictError).reason).toBe("store_full");
    }
    // Nothing reconcilable was dropped.
    expect(store.size).toBe(MAX_RETAINED_OPERATIONS);
  });
});
