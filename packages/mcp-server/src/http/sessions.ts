/**
 * Application-level remote session lifecycle (M009-S05, task 3;
 * ADR-022).
 *
 * Protocol context: MCP revision 2026-07-28 **removed protocol-level
 * sessions** (sources in ADR-022) — the modern endpoint is per-request
 * and must neither mint nor echo `Mcp-Session-Id`. This module is a
 * deliberate *application* control on top, carried in the custom
 * `Sage-Session-Id` header, because the milestone requires session
 * lifecycle controls for remote operation:
 *
 * - sessions are **always server-minted** (cryptographically random);
 *   a client-supplied id is never adopted (fixation is structurally
 *   impossible — an unknown id simply yields a fresh session);
 * - a session is bound to a **token fingerprint** (salted SHA-256, the
 *   raw token is never stored) plus the principal/tenant/company of the
 *   principal config it was minted from — presenting the session with a
 *   different token, or after the principal's binding changed, is
 *   **rejected** (reuse across principals/tenants = 403);
 * - sessions expire on an idle TTL (refreshed on use) and an absolute
 *   TTL; both are swept server-side, and the key map is bounded.
 *
 * The header is optional: a client that never sends it stays on the
 * stateless path (still bearer-authenticated every request), so
 * interoperability with the official MCP client is unaffected.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Custom request/response header carrying the application session id. @public */
export const SESSION_HEADER = "Sage-Session-Id";

/** Identity a session is bound to (all values server-side). @public */
export interface SessionIdentity {
  /** Verified principal id (from the token's configuration). */
  readonly principalId: string;
  /** Tenant the principal belongs to. */
  readonly tenantId: string;
  /** Bound company id. */
  readonly companyId: number;
  /** Salted token fingerprint (never the token). */
  readonly fingerprint: Buffer;
}

/** A minted server-side session. @public */
export interface RemoteSession {
  readonly id: string;
  readonly identity: SessionIdentity;
  /** Epoch ms when the session was minted. */
  readonly createdAt: number;
  /** Epoch ms after which the session is idle-expired (refreshed on use). */
  idleExpiresAt: number;
  /** Epoch ms after which the session is dead regardless of activity. */
  readonly absoluteExpiresAt: number;
}

/** Outcome of presenting a session id on a request. @public */
export type SessionDecision =
  /** A fresh session was minted (no header, unknown id, or expired id). */
  | { readonly kind: "minted"; readonly session: RemoteSession; readonly replaced: boolean }
  /** The presented id was accepted; idle expiry refreshed. */
  | { readonly kind: "accepted"; readonly session: RemoteSession }
  /** The session exists but belongs to another identity — reject. */
  | {
      readonly kind: "denied";
      readonly reason: "token_mismatch" | "tenant_mismatch" | "company_mismatch";
    };

/** Construction options for {@link RemoteSessionRegistry}. @public */
export interface RemoteSessionRegistryOptions {
  /** Idle TTL in ms (refreshed on every accepted presentation). */
  readonly idleTtlMs: number;
  /** Absolute lifetime in ms from minting. */
  readonly absoluteTtlMs: number;
  /** Injectable clock (tests use a fake clock). */
  readonly now: () => number;
  /** Bound on live sessions (default 1 000; oldest-idle evicted first). */
  readonly maxSessions?: number | undefined;
}

/**
 * In-memory registry of remote sessions (one per HTTP handler;
 * shared across requests, bounded, clock-injected).
 *
 * @public
 */
export class RemoteSessionRegistry {
  readonly #options: RemoteSessionRegistryOptions;
  readonly #sessions = new Map<string, RemoteSession>();

  /**
   * @param options - TTLs, clock and capacity bound.
   */
  constructor(options: RemoteSessionRegistryOptions) {
    this.#options = options;
  }

  /**
   * Presents a client-supplied session id (possibly absent) for
   * `identity` and resolves what the request must do.
   *
   * @param presentedId - The `Sage-Session-Id` header value, or `undefined`.
   * @param identity - The verified identity of the current request's token.
   * @returns The decision (mint / accept / deny).
   * @public
   */
  present(presentedId: string | undefined, identity: SessionIdentity): SessionDecision {
    const now = this.#options.now();
    this.#sweep(now);

    if (presentedId !== undefined && presentedId.trim() !== "") {
      const existing = this.#sessions.get(presentedId);
      if (existing !== undefined) {
        const denied = this.#checkIdentity(existing.identity, identity);
        if (denied !== undefined) return { kind: "denied", reason: denied };
        if (existing.idleExpiresAt <= now || existing.absoluteExpiresAt <= now) {
          this.#sessions.delete(existing.id);
          return { kind: "minted", session: this.#mint(identity, now), replaced: true };
        }
        existing.idleExpiresAt = Math.min(
          now + this.#options.idleTtlMs,
          existing.absoluteExpiresAt,
        );
        return { kind: "accepted", session: existing };
      }
      // Unknown id (never minted here, attacker-chosen, or swept):
      // never adopted — a fresh server id replaces it.
      return { kind: "minted", session: this.#mint(identity, now), replaced: true };
    }

    return { kind: "minted", session: this.#mint(identity, now), replaced: false };
  }

  /**
   * Revokes one session (operational use; tests exercise it).
   *
   * @param sessionId - Session to drop.
   * @returns Whether a session was revoked.
   * @public
   */
  revoke(sessionId: string): boolean {
    return this.#sessions.delete(sessionId);
  }

  /**
   * Drops expired sessions now (also runs on every `present`).
   *
   * @returns How many sessions were swept.
   * @public
   */
  sweep(): number {
    const now = this.#options.now();
    return this.#sweep(now);
  }

  /** Live session count (tests/telemetry). @public */
  get size(): number {
    return this.#sessions.size;
  }

  /** Constant-time identity comparison against the session's binding. */
  #checkIdentity(
    bound: SessionIdentity,
    presented: SessionIdentity,
  ): "token_mismatch" | "tenant_mismatch" | "company_mismatch" | undefined {
    if (!timingSafeEqual(bound.fingerprint, presented.fingerprint)) return "token_mismatch";
    if (bound.tenantId !== presented.tenantId) return "tenant_mismatch";
    if (bound.companyId !== presented.companyId) return "company_mismatch";
    return undefined;
  }

  /** Mints a fresh server-side session (id is never client-influenced). */
  #mint(identity: SessionIdentity, now: number): RemoteSession {
    if (this.#sessions.size >= (this.#options.maxSessions ?? 1_000)) this.#evictOldestIdle();
    const session: RemoteSession = {
      id: randomBytes(24).toString("hex"),
      identity,
      createdAt: now,
      idleExpiresAt: Math.min(now + this.#options.idleTtlMs, now + this.#options.absoluteTtlMs),
      absoluteExpiresAt: now + this.#options.absoluteTtlMs,
    };
    this.#sessions.set(session.id, session);
    return session;
  }

  /** Evicts the least recently active session to keep the map bounded. */
  #evictOldestIdle(): void {
    let oldestKey: string | undefined;
    let oldestExpiry = Infinity;
    for (const [id, session] of this.#sessions) {
      if (session.idleExpiresAt < oldestExpiry) {
        oldestExpiry = session.idleExpiresAt;
        oldestKey = id;
      }
    }
    if (oldestKey !== undefined) this.#sessions.delete(oldestKey);
  }

  /** Removes idle- or absolutely-expired sessions. */
  #sweep(now: number): number {
    let swept = 0;
    for (const [id, session] of this.#sessions) {
      if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) {
        this.#sessions.delete(id);
        swept += 1;
      }
    }
    return swept;
  }
}

/**
 * Salted fingerprint of a bearer token (raw tokens are never stored in
 * session records).
 *
 * @param salt - Process-registry salt (session registry's own).
 * @param token - The verified bearer token.
 * @returns A 32-byte digest.
 * @public
 */
export function sessionFingerprint(salt: Buffer, token: string): Buffer {
  return createHash("sha256").update(salt).update(token, "utf8").digest();
}
