/**
 * Unit tests: operation state machine (M009-S04, task 2).
 *
 * Proves the transition table is closed and enforced, terminal states
 * are a replay barrier, expiry only applies before the claim, and
 * `transition` is pure (new record, no mutation of the input). Seeded
 * pseudo-random sequences check the table against the function without
 * sleeps, network or credentials.
 */
import { describe, expect, it } from "vitest";

import { OperationConflictError } from "../../src/errors/mutation.js";
import {
  canTransition,
  isExpirableState,
  isTerminalState,
  OPERATION_TRANSITIONS,
  transition,
} from "../../src/mutations/state-machine.js";
import { OPERATION_STATES, type OperationState } from "../../src/mutations/states.js";
import type { OperationRecord } from "../../src/mutations/types.js";

function record(state: OperationState): OperationRecord<{ ID: number; Name: string }> {
  return {
    operationId: "3f1a5b8e-0000-4000-8000-000000000001",
    operationType: "customers.update",
    state,
    binding: { principalId: "op", tenantId: "local", companyId: 1 },
    payload: { ID: 20, Name: "Contoso" },
    payloadHash: "0".repeat(64),
    createdAt: 1_000,
    updatedAt: 1_000,
    expiresAt: 2_000,
  };
}

describe("transition table", () => {
  it("covers every state with an explicit successor list", () => {
    expect(Object.keys(OPERATION_TRANSITIONS).sort()).toEqual([...OPERATION_STATES].sort());
    for (const [from, targets] of Object.entries(OPERATION_TRANSITIONS)) {
      for (const to of targets) {
        expect(OPERATION_STATES, `${from} -> ${to}`).toContain(to);
        expect(canTransition(from as OperationState, to as OperationState)).toBe(true);
      }
    }
  });

  it("makes terminal states a replay barrier (no successors)", () => {
    for (const state of ["succeeded", "failed", "expired"] as const) {
      expect(isTerminalState(state)).toBe(true);
      expect(OPERATION_TRANSITIONS[state]).toHaveLength(0);
      for (const to of OPERATION_STATES) {
        expect(canTransition(state, to), `${state} -> ${to}`).toBe(false);
      }
    }
    for (const state of [
      "prepared",
      "validated",
      "authorized",
      "committing",
      "outcome_unknown",
    ] as const) {
      expect(isTerminalState(state)).toBe(false);
    }
  });

  it("allows only the documented happy path and failure branches", () => {
    expect(OPERATION_TRANSITIONS.prepared).toEqual(["validated", "expired", "failed"]);
    expect(OPERATION_TRANSITIONS.validated).toEqual(["authorized", "expired", "failed"]);
    expect(OPERATION_TRANSITIONS.authorized).toEqual(["committing"]);
    expect(OPERATION_TRANSITIONS.committing).toEqual(["succeeded", "failed", "outcome_unknown"]);
    // Unknown outcomes resolve only via read-only re-verification —
    // never back into committing (no blind retry).
    expect(OPERATION_TRANSITIONS.outcome_unknown).toEqual(["succeeded"]);
  });

  it("marks only pre-claim states as expirable", () => {
    expect(isExpirableState("prepared")).toBe(true);
    expect(isExpirableState("validated")).toBe(true);
    for (const state of OPERATION_STATES) {
      if (state === "prepared" || state === "validated") continue;
      expect(isExpirableState(state), state).toBe(false);
    }
  });
});

describe("transition()", () => {
  it("returns a new record without mutating the input", () => {
    const before = record("prepared");
    const frozenBefore = JSON.stringify(before);
    const next = transition(before, "validated", 5_000);

    expect(next).not.toBe(before);
    expect(next.state).toBe("validated");
    expect(next.updatedAt).toBe(5_000);
    expect(next.createdAt).toBe(1_000);
    expect(JSON.stringify(before)).toBe(frozenBefore);
    expect(Object.isFrozen(next)).toBe(true);
  });

  it("applies field patches atomically with the state change", () => {
    const next = transition(record("committing"), "succeeded", 9_000, {
      targetId: 42,
      verification: "verified",
    });
    expect(next.state).toBe("succeeded");
    expect(next.targetId).toBe(42);
    expect(next.verification).toBe("verified");
    expect(next.updatedAt).toBe(9_000);
  });

  it("rejects every illegal transition with OPERATION_CONFLICT", () => {
    const illegal: ReadonlyArray<readonly [OperationState, OperationState]> = [
      ["prepared", "committing"],
      ["prepared", "succeeded"],
      ["validated", "committing"],
      ["authorized", "succeeded"],
      ["committing", "validated"],
      ["committing", "committing"],
      ["outcome_unknown", "committing"],
      ["outcome_unknown", "failed"],
      ["succeeded", "failed"],
      ["failed", "succeeded"],
      ["expired", "validated"],
    ];
    for (const [from, to] of illegal) {
      let thrown: unknown;
      try {
        transition(record(from), to, 1);
      } catch (cause) {
        thrown = cause;
      }
      expect(thrown, `${from} -> ${to}`).toBeInstanceOf(OperationConflictError);
      expect((thrown as OperationConflictError).reason, `${from} -> ${to}`).toBe("invalid_state");
    }
  });
});

describe("seeded transition sequences", () => {
  /**
   * Deterministic LCG (no `Math.random`): 500 random (from, to) pairs.
   * `transition` must throw exactly when `canTransition` says no —
   * proving the guard and the table never disagree.
   */
  it("agrees with the table on 500 pseudo-random pairs", () => {
    let seed = 0x5eed;
    const nextRandom = (): number => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };

    let legal = 0;
    let refused = 0;
    for (let i = 0; i < 500; i += 1) {
      const from =
        OPERATION_STATES[Math.floor(nextRandom() * OPERATION_STATES.length)] ?? "prepared";
      const to = OPERATION_STATES[Math.floor(nextRandom() * OPERATION_STATES.length)] ?? "failed";
      if (canTransition(from, to)) {
        legal += 1;
        expect(() => transition(record(from), to, 1)).not.toThrow();
      } else {
        refused += 1;
        expect(() => transition(record(from), to, 1)).toThrow(OperationConflictError);
      }
    }
    // Both outcomes must actually occur for the sample to mean anything.
    expect(legal).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });
});
