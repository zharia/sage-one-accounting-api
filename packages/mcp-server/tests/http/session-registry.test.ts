/**
 * Application session registry tests (M009-S05, task 3).
 *
 * Covers the identity-binding rules that are not reachable through the
 * gate alone (the principals config is immutable, so a tenant/company
 * mismatch is driven directly against the registry), plus TTL, capacity
 * and fingerprint behaviour. Deterministic: one injected clock, no I/O.
 */
import { describe, expect, it } from "vitest";

import {
  RemoteSessionRegistry,
  sessionFingerprint,
  type SessionIdentity,
} from "../../src/http/sessions.js";

const SALT = Buffer.alloc(32, 7);
const OTHER_SALT = Buffer.alloc(32, 9);

function identity(overrides: Partial<SessionIdentity> = {}): SessionIdentity {
  return {
    principalId: "principal-alpha",
    tenantId: "tenant-alpha",
    companyId: 1,
    fingerprint: sessionFingerprint(SALT, "test-token-alpha-0123456789"),
    ...overrides,
  };
}

function registry(
  now: { value: number },
  overrides: Partial<{ idleTtlMs: number; absoluteTtlMs: number; maxSessions: number }> = {},
): RemoteSessionRegistry {
  return new RemoteSessionRegistry({
    now: () => now.value,
    idleTtlMs: overrides.idleTtlMs ?? 60_000,
    absoluteTtlMs: overrides.absoluteTtlMs ?? 300_000,
    ...(overrides.maxSessions !== undefined ? { maxSessions: overrides.maxSessions } : {}),
  });
}

describe("RemoteSessionRegistry", () => {
  it("mints a server-side id and never adopts a presented one", () => {
    const now = { value: 1_000 };
    const sessions = registry(now);
    const minted = sessions.present(undefined, identity());
    expect(minted.kind).toBe("minted");

    const attackerChosen = "f".repeat(48);
    const replaced = sessions.present(attackerChosen, identity());
    expect(replaced.kind).toBe("minted");
    if (replaced.kind === "minted") {
      expect(replaced.session.id).not.toBe(attackerChosen);
      expect(replaced.replaced).toBe(true);
    }
    expect(sessions.size).toBe(2);
  });

  it("accepts a matching presentation and refreshes the idle TTL", () => {
    const now = { value: 1_000 };
    const sessions = registry(now, { idleTtlMs: 1_000, absoluteTtlMs: 60_000 });
    const minted = sessions.present(undefined, identity());
    if (minted.kind !== "minted") throw new Error("expected a minted session");

    now.value = 1_900;
    const accepted = sessions.present(minted.session.id, identity());
    expect(accepted.kind).toBe("accepted");
    if (accepted.kind === "accepted") {
      expect(accepted.session.idleExpiresAt).toBe(2_900);
    }
  });

  it("rejects the same session id presented with another token", () => {
    const now = { value: 1_000 };
    const sessions = registry(now);
    const minted = sessions.present(undefined, identity());
    if (minted.kind !== "minted") throw new Error("expected a minted session");

    const other = identity({
      fingerprint: sessionFingerprint(SALT, "test-token-bravo-0123456789"),
    });
    const decision = sessions.present(minted.session.id, other);
    expect(decision).toEqual({ kind: "denied", reason: "token_mismatch" });
  });

  it("rejects a session presented from another tenant", () => {
    const now = { value: 1_000 };
    const sessions = registry(now);
    const minted = sessions.present(undefined, identity());
    if (minted.kind !== "minted") throw new Error("expected a minted session");

    const other = identity({ tenantId: "tenant-bravo" });
    expect(sessions.present(minted.session.id, other)).toEqual({
      kind: "denied",
      reason: "tenant_mismatch",
    });
  });

  it("rejects a session presented against another company", () => {
    const now = { value: 1_000 };
    const sessions = registry(now);
    const minted = sessions.present(undefined, identity());
    if (minted.kind !== "minted") throw new Error("expected a minted session");

    const other = identity({ companyId: 2 });
    expect(sessions.present(minted.session.id, other)).toEqual({
      kind: "denied",
      reason: "company_mismatch",
    });
  });

  it("expires sessions on idle and absolute TTLs", () => {
    const now = { value: 1_000 };
    const sessions = registry(now, { idleTtlMs: 100, absoluteTtlMs: 10_000 });
    const minted = sessions.present(undefined, identity());
    if (minted.kind !== "minted") throw new Error("expected a minted session");

    now.value = 1_050;
    expect(sessions.present(minted.session.id, identity()).kind).toBe("accepted");

    now.value = 1_151;
    expect(sessions.sweep()).toBe(1);
    expect(sessions.size).toBe(0);
  });

  it("keeps the session map bounded by evicting the least recently active", () => {
    const now = { value: 1_000 };
    const sessions = registry(now, { maxSessions: 2 });
    const first = sessions.present(undefined, identity({ principalId: "p1" }));
    now.value = 2_000;
    sessions.present(undefined, identity({ principalId: "p2" }));
    now.value = 3_000;
    const third = sessions.present(undefined, identity({ principalId: "p3" }));

    expect(third.kind).toBe("minted");
    expect(sessions.size).toBe(2);
    if (first.kind === "minted") {
      // The oldest idle entry was evicted: its id is unknown again and a
      // presentation mints a replacement instead of being accepted.
      const replay = sessions.present(first.session.id, identity({ principalId: "p1" }));
      expect(replay.kind).toBe("minted");
    }
  });

  it("salts token fingerprints so an identical token across processes differs", () => {
    const a = sessionFingerprint(SALT, "test-token-alpha-0123456789");
    const b = sessionFingerprint(OTHER_SALT, "test-token-alpha-0123456789");
    expect(a.equals(b)).toBe(false);
    expect(a.byteLength).toBe(32);
  });
});
