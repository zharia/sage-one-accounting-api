/**
 * Security tests: server-side request limits (M009-S03, task 6).
 *
 * Rate limits use an injected clock (deterministic window arithmetic),
 * timeouts use Vitest fake timers (no real sleeps) and output bounds run
 * against synthetic payloads. Offline; no network.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { ErrorEnvelopeSchema, MCP_ERROR_CODES } from "../../src/index.js";
import { errorEnvelope } from "../../src/schemas/common.js";
import {
  DEFAULT_REQUEST_LIMITS,
  SlidingWindowRateLimiter,
  assertOutputBounded,
  withTimeout,
  type RequestLimits,
} from "../../src/security/index.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { createTestGuard } from "../helpers/security.js";

function errorEnvelopeOf(result: unknown): { code?: string; retryable?: boolean } {
  const structured = (
    result as { structuredContent?: { error?: { code?: string; retryable?: boolean } } }
  ).structuredContent;
  return structured?.error ?? {};
}

const LIMITS: RequestLimits = {
  maxRequestsPerWindow: 3,
  windowMs: 1_000,
  invocationTimeoutMs: 30_000,
  maxOutputBytes: 1_000_000,
};

describe("SlidingWindowRateLimiter (injected clock)", () => {
  it("allows up to the window size and then denies with a retry hint", () => {
    const now = 0;
    const limiter = new SlidingWindowRateLimiter(LIMITS, () => now);

    expect(limiter.check()).toEqual({ allowed: true });
    expect(limiter.check()).toEqual({ allowed: true });
    expect(limiter.check()).toEqual({ allowed: true });
    const denied = limiter.check();
    expect(denied.allowed).toBe(false);
    if (denied.allowed) throw new Error("unreachable");
    // Oldest entry at t=0, window 1000 ms → 1 s wait.
    expect(denied.retryAfterSeconds).toBe(1);
  });

  it("slides the window as the clock advances", () => {
    let now = 0;
    const limiter = new SlidingWindowRateLimiter(LIMITS, () => now);
    limiter.check();
    limiter.check();
    limiter.check();
    expect(limiter.check().allowed).toBe(false);

    now = 999;
    expect(limiter.check().allowed).toBe(false);
    now = 1_000; // first entry (t=0) expires exactly at the boundary
    expect(limiter.check().allowed).toBe(true);
  });

  it("exposes sane defaults", () => {
    expect(DEFAULT_REQUEST_LIMITS.maxRequestsPerWindow).toBe(120);
    expect(DEFAULT_REQUEST_LIMITS.windowMs).toBe(60_000);
    expect(DEFAULT_REQUEST_LIMITS.invocationTimeoutMs).toBe(30_000);
    expect(DEFAULT_REQUEST_LIMITS.maxOutputBytes).toBe(1_000_000);
  });
});

describe("guard-level rate limiting", () => {
  it("denies the request after the window is exhausted, without executing", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      limits: { maxRequestsPerWindow: 2 },
    });

    const first = await guard.runTool("accounts.list", async () => fake.client.accounts.list());
    const second = await guard.runTool("accounts.list", async () => fake.client.accounts.list());
    let executed = false;
    const third = await guard.runTool("accounts.list", async () => {
      executed = true;
      return fake.client.accounts.list();
    });

    expect((first as { isError?: boolean }).isError).toBeUndefined();
    expect((second as { isError?: boolean }).isError).toBeUndefined();
    expect(executed).toBe(false);
    const error = errorEnvelopeOf(third);
    expect(error.code).toBe("RATE_LIMITED");
    expect(error.retryable).toBe(true);
    expect(events.map((event) => event.outcome)).toEqual(["allowed", "allowed", "denied"]);
    expect(events[2]).toMatchObject({ reason: "rate_limited", errorCode: "RATE_LIMITED" });
    // Only the two allowed invocations reached the SDK.
    expect(fake.calls).toHaveLength(2);
  });
});

describe("invocation timeout (fake timers)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("bounds a never-resolving operation with a retryable TIMEOUT", async () => {
    vi.useFakeTimers();
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      limits: { invocationTimeoutMs: 50 },
    });

    const pending = guard.runTool("accounts.list", () => new Promise(() => undefined));
    await vi.advanceTimersByTimeAsync(60);
    const result = await pending;

    const error = errorEnvelopeOf(result);
    expect(error.code).toBe("TIMEOUT");
    expect(error.retryable).toBe(true);
    expect(events[0]).toMatchObject({
      outcome: "error",
      reason: "invocation_timeout",
      errorCode: "TIMEOUT",
    });
    expect(fake.calls).toHaveLength(0);
  });

  it("does not fire the timeout for a fast operation", async () => {
    vi.useFakeTimers();
    const fake = createFakeSageClient();
    const { guard } = createTestGuard({
      client: fake.client,
      limits: { invocationTimeoutMs: 50 },
    });

    const result = await guard.runTool("accounts.list", async () => ({ ok: true }));
    expect((result as { isError?: boolean }).isError).toBeUndefined();
    await vi.advanceTimersByTimeAsync(100);
  });
});

describe("output bound and safe projection", () => {
  it("rejects oversized serialised output without echoing it", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      limits: { maxOutputBytes: 64 },
    });

    const giant = "A".repeat(5_000);
    const result = await guard.runTool("accounts.list", async () => ({ blob: giant }));

    const error = errorEnvelopeOf(result);
    expect(error.code).toBe("OUTPUT_TOO_LARGE");
    expect(JSON.stringify(result)).not.toContain("AAAA");
    expect(events[0]).toMatchObject({
      outcome: "error",
      reason: "output_too_large",
      errorCode: "OUTPUT_TOO_LARGE",
    });
    expect(MCP_ERROR_CODES).toContain("OUTPUT_TOO_LARGE");
  });

  it("assertOutputBounded measures UTF-8 bytes", () => {
    expect(() => assertOutputBounded({ a: "x" }, 1_000)).not.toThrow();
    expect(() => assertOutputBounded({ blob: "x".repeat(100) }, 64)).toThrow("output size limit");
    // Multi-byte characters count as their byte length, not 1 each.
    const fourBytes = "€".repeat(4); // 12 bytes UTF-8, 4 JS chars
    expect(() => assertOutputBounded(fourBytes, 8)).toThrow();
    expect(() => assertOutputBounded(fourBytes, 16)).not.toThrow();
  });

  it("error payloads stay inside the published code list and envelope schema", () => {
    expect(MCP_ERROR_CODES).toContain("OUTPUT_TOO_LARGE");
    const envelope = errorEnvelope({
      code: "OUTPUT_TOO_LARGE",
      message: "The response exceeded the configured output size limit.",
      retryable: false,
      operation: "accounts.list",
    });
    expect(ErrorEnvelopeSchema.safeParse(envelope).success).toBe(true);
  });

  it("denial messages carry no stack frames or upstream data", async () => {
    const fake = createFakeSageClient();
    const { guard } = createTestGuard({ client: fake.client, limits: { maxOutputBytes: 16 } });
    const result = await guard.runTool("accounts.list", async () => ({ blob: "x".repeat(500) }));
    const text = String((result as { content: Array<{ text: string }> }).content[0]?.text);
    expect(text).not.toMatch(/at .*\(.*:\d+:\d+\)/);
    expect(text).not.toContain("xxxx");
  });
});

describe("withTimeout unit behaviour", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes through a fast result and clears its timer", async () => {
    vi.useFakeTimers();
    await expect(withTimeout(async () => 42, 1_000)).resolves.toBe(42);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects with InvocationTimeoutError mapped to TIMEOUT", async () => {
    vi.useFakeTimers();
    const pending = withTimeout(() => new Promise<never>(() => undefined), 25);
    const assertion = expect(pending).rejects.toMatchObject({
      name: "InvocationTimeoutError",
      timeoutMs: 25,
    });
    await vi.advanceTimersByTimeAsync(30);
    await assertion;
  });
});
