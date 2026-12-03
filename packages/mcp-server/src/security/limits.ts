/**
 * Server-side request limits (M009-S03, task 6).
 *
 * Every bound is enforced by the capability guard **before/around**
 * operation execution, with injectable clocks so tests are
 * deterministic (no real sleeps, no network).
 *
 * Defaults (documented in `docs/mcp/security.md`):
 *
 * | Limit | Default | Enforced by |
 * |---|---|---|
 * | rate | 120 requests / 60 s sliding window | {@link SlidingWindowRateLimiter} |
 * | timeout | 30 s per invocation | {@link withTimeout} |
 * | output | 1 000 000 bytes serialised JSON | {@link assertOutputBounded} |
 */

import { InvocationTimeoutError, OutputTooLargeError } from "../errors/security.js";

/**
 * Configurable server-side request limits.
 *
 * @public
 */
export interface RequestLimits {
  /** Maximum invocations inside one sliding window. */
  readonly maxRequestsPerWindow: number;
  /** Sliding-window length in milliseconds. */
  readonly windowMs: number;
  /** Maximum duration of one capability invocation, in milliseconds. */
  readonly invocationTimeoutMs: number;
  /** Maximum serialised tool output, in bytes (UTF-8 JSON). */
  readonly maxOutputBytes: number;
}

/**
 * Default limits applied when none are configured.
 *
 * @public
 */
export const DEFAULT_REQUEST_LIMITS: RequestLimits = Object.freeze({
  maxRequestsPerWindow: 120,
  windowMs: 60_000,
  invocationTimeoutMs: 30_000,
  maxOutputBytes: 1_000_000,
});

/** Result of a rate-limit check. @public */
export type RateLimitDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly retryAfterSeconds: number };

/**
 * In-memory sliding-window rate limiter (one instance per server).
 *
 * Counts only requests that passed the permission checks (denied
 * security checks are cheap, local and audited instead); the window is
 * per process — cross-process coordination is tracked as technical debt
 * (see `milestones/technical-debt.md`).
 *
 * @public
 */
export class SlidingWindowRateLimiter {
  readonly #limits: RequestLimits;
  readonly #now: () => number;
  readonly #timestamps: number[] = [];

  /**
   * @param limits - Window configuration.
   * @param now - Injectable clock (defaults to `Date.now`).
   */
  constructor(limits: RequestLimits, now: () => number = Date.now) {
    this.#limits = limits;
    this.#now = now;
  }

  /**
   * Records an invocation attempt and reports whether it is allowed.
   *
   * @returns `allowed`, or a denial with whole seconds to wait.
   * @public
   */
  check(): RateLimitDecision {
    const now = this.#now();
    const cutoff = now - this.#limits.windowMs;
    while (this.#timestamps.length > 0 && (this.#timestamps[0] ?? Infinity) <= cutoff) {
      this.#timestamps.shift();
    }
    if (this.#timestamps.length >= this.#limits.maxRequestsPerWindow) {
      const oldest = this.#timestamps[0] ?? now;
      const waitMs = Math.max(oldest + this.#limits.windowMs - now, 1);
      return { allowed: false, retryAfterSeconds: Math.max(Math.ceil(waitMs / 1000), 1) };
    }
    this.#timestamps.push(now);
    return { allowed: true };
  }
}

/**
 * Runs `operation` with a hard timeout.
 *
 * The rejection is an {@link InvocationTimeoutError} (mapped to the
 * retryable `TIMEOUT` code). The underlying operation is not aborted —
 * `SageReadOnlyClient` exposes no cancellation seam — so the guarantee
 * is that the MCP response is bounded in time, not that the upstream
 * call stops (recorded in `milestones/technical-debt.md`).
 *
 * @template T - Operation result type.
 * @param operation - Zero-argument async operation.
 * @param timeoutMs - Timeout in milliseconds.
 * @returns The operation result.
 * @throws {InvocationTimeoutError} When the timeout elapses first.
 * @public
 */
export async function withTimeout<T>(operation: () => Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new InvocationTimeoutError(timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Enforces the serialised-output bound for one tool result.
 *
 * @param value - Successful operation output about to be serialised.
 * @param maxOutputBytes - Bound in UTF-8 bytes.
 * @throws {OutputTooLargeError} When the JSON exceeds the bound.
 * @public
 */
export function assertOutputBounded(value: unknown, maxOutputBytes: number): void {
  const json = JSON.stringify(value);
  if (json === undefined) return; // non-serialisable: serialisation itself will fail downstream
  if (Buffer.byteLength(json, "utf8") > maxOutputBytes) {
    throw new OutputTooLargeError(maxOutputBytes);
  }
}
