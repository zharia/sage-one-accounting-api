/**
 * Security tests: audit event model and redaction (M009-S03, task 5).
 *
 * Proves every invocation produces an event carrying principal, company,
 * capability, outcome and correlation ID — with no accounting payload
 * fields — and that the RedactingLogger wrapper scrubs credential-shaped
 * content from anything that reaches a logger. Offline; fake clock; no
 * secrets beyond throwaway test strings.
 */
import { describe, expect, it } from "vitest";
import { RedactingLogger, type SageLogger } from "@bytemoney/sage-one-accounting-api";

import {
  createLoggerAuditSink,
  createStderrAuditSink,
  NOOP_AUDIT_SINK,
  type AuditEvent,
} from "../../src/audit/index.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { createTestGuard } from "../helpers/security.js";

/** Exact field set an audit event may carry (payload-free contract). */
const ALLOWED_EVENT_KEYS = [
  "at",
  "capability",
  "companyId",
  "correlationId",
  "durationMs",
  "errorCode",
  "kind",
  "mode",
  "outcome",
  "principalId",
  "reason",
  "scope",
  "tenantId",
].sort();

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Collecting SageLogger delegate (post-redaction view of log lines). */
function collectingLogger(): { logger: SageLogger; lines: string[] } {
  const lines: string[] = [];
  const push = (message: string, context?: Record<string, unknown>): void => {
    lines.push(JSON.stringify({ msg: message, ...(context ?? {}) }));
  };
  const delegate: SageLogger = {
    debug: push,
    info: push,
    warn: push,
    error: push,
  };
  return { logger: delegate, lines };
}

describe("audit event contract", () => {
  it("records exactly the audited fields — no accounting payload", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });

    await guard.runTool("customers.get", async () => ({ ID: 20, Name: "Contoso" }));

    expect(events).toHaveLength(1);
    const event = events[0] as AuditEvent;
    expect(Object.keys(event).sort()).toEqual(ALLOWED_EVENT_KEYS);
    // Explicit payload exclusions (belt and braces on the key allowlist).
    for (const forbidden of [
      "data",
      "result",
      "results",
      "items",
      "args",
      "input",
      "output",
      "payload",
      "body",
      "secret",
      "credentials",
      "authorization",
    ]) {
      expect(Object.hasOwn(event, forbidden)).toBe(false);
    }
  });

  it("identifies principal, company, capability, outcome and correlation ID", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });

    await guard.runTool("accounts.list", async () => ({ ok: true }));
    await guard.runTool("accounts.list", async () => ({ ok: true }));

    const [first, second] = events;
    expect(first).toMatchObject({
      mode: "local-single-operator",
      principalId: "test-operator",
      tenantId: "local",
      companyId: 1,
      capability: "accounts.list",
      kind: "tool",
      scope: "read",
      outcome: "allowed",
      reason: undefined,
      errorCode: undefined,
    });
    expect(first?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(first?.durationMs).toBeGreaterThanOrEqual(0);
    expect(first?.correlationId).toMatch(UUID_V4);
    // Correlation ids are per invocation.
    expect(second?.correlationId).not.toBe(first?.correlationId);
  });

  it("audits denials with outcome, reason and error code", async () => {
    const { guard, events } = createTestGuard({ security: undefined });

    await guard.runTool("accounts.list", async () => ({ ok: true }));

    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "security_context_missing",
      errorCode: "NOT_CONFIGURED",
      principalId: "unresolved",
      tenantId: "unresolved",
    });
  });

  it("uses the injected clock for `at` and `durationMs`", async () => {
    const fake = createFakeSageClient();
    let now = 1_700_000_000_000;
    const { guard, events } = createTestGuard({
      client: fake.client,
      clock: () => now,
    });

    await guard.runTool("accounts.list", async () => {
      now += 25; // operation takes 25 ms of fake time
      return { ok: true };
    });

    expect(events[0]?.at).toBe(new Date(1_700_000_000_025).toISOString());
    expect(events[0]?.durationMs).toBe(25);
  });

  it("NOOP_AUDIT_SINK discards events without throwing", () => {
    expect(() =>
      NOOP_AUDIT_SINK.record({
        at: new Date(0).toISOString(),
        correlationId: "00000000-0000-4000-8000-000000000000",
        mode: "local-single-operator",
        principalId: "p",
        tenantId: "t",
        companyId: 1,
        capability: "accounts.list",
        kind: "tool",
        scope: "read",
        outcome: "allowed",
        reason: undefined,
        errorCode: undefined,
        durationMs: 0,
      }),
    ).not.toThrow();
  });
});

describe("audit redaction (RedactingLogger pattern)", () => {
  it("redacts credential-shaped fields and values before the delegate sees them", () => {
    const { logger, lines } = collectingLogger();
    const sink = createLoggerAuditSink(new RedactingLogger(logger, "info"));

    const leakyEvent = {
      at: "2026-12-03T00:00:00.000Z",
      correlationId: "00000000-0000-4000-8000-000000000000",
      mode: "local-single-operator",
      principalId: "operator",
      tenantId: "local",
      companyId: 1,
      capability: "accounts.list",
      kind: "tool",
      scope: "read",
      outcome: "allowed",
      reason: undefined,
      errorCode: undefined,
      durationMs: 3,
      // Hostile extras a future change might try to add:
      password: "hunter2-audit-secret",
      authorization: "Bearer audit-leak-token",
      apiKey: "audit-leak-api-key",
      note: "retry with Bearer audit-leak-token",
    } as unknown as AuditEvent;

    sink.record(leakyEvent);

    expect(lines).toHaveLength(1);
    const line = lines[0] as string;
    expect(line).toContain("[REDACTED]");
    expect(line).not.toContain("hunter2-audit-secret");
    expect(line).not.toContain("audit-leak-token");
    expect(line).not.toContain("audit-leak-api-key");
    // Non-sensitive audited fields survive redaction.
    expect(line).toContain("accounts.list");
    expect(line).toContain("operator");
  });

  it("redacts secrets embedded in a field value (Bearer pattern)", () => {
    const { logger, lines } = collectingLogger();
    const sink = createLoggerAuditSink(new RedactingLogger(logger, "info"));
    const base = {
      at: "2026-12-03T00:00:00.000Z",
      correlationId: "00000000-0000-4000-8000-000000000000",
      mode: "local-single-operator" as const,
      principalId: "operator",
      tenantId: "local",
      companyId: 1,
      capability: "accounts.list",
      kind: "tool" as const,
      scope: "read" as const,
      outcome: "allowed" as const,
      reason: undefined,
      errorCode: undefined,
      durationMs: 1,
    };

    sink.record({ ...base, capability: "accounts.list Bearer message-leak-token" } as AuditEvent);

    expect(lines[0]).not.toContain("message-leak-token");
    expect(lines[0]).toContain("[REDACTED]");
  });

  it("creates a stderr sink that routes through RedactingLogger", () => {
    const sink = createStderrAuditSink();
    expect(typeof sink.record).toBe("function");
    // Recording must never throw even on a hostile-shaped event.
    const hostile = {
      at: "2026-12-03T00:00:00.000Z",
      correlationId: "00000000-0000-4000-8000-000000000000",
      mode: "local-single-operator",
      principalId: "operator",
      tenantId: "local",
      companyId: 1,
      capability: "accounts.list",
      kind: "tool",
      scope: "read",
      outcome: "allowed",
      reason: undefined,
      errorCode: undefined,
      durationMs: 1,
      password: "stderr-leak-secret",
    } as unknown as AuditEvent;
    expect(() => sink.record(hostile)).not.toThrow();
  });
});

describe("audit events through the guard", () => {
  it("audits error outcomes with the surfaced error code, never the message", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });

    const result = await guard.runTool("accounts.get", async () => {
      throw new Error("upstream exploded with Authorization: Bearer guard-leak-token");
    });

    expect((result as { isError?: boolean }).isError).toBe(true);
    const event = events.at(-1);
    expect(event).toMatchObject({
      outcome: "error",
      reason: "capability_error",
      errorCode: "INTERNAL_ERROR",
    });
    // The audit event must not carry the failure message at all…
    expect(JSON.stringify(event)).not.toContain("guard-leak-token");
    expect(JSON.stringify(event)).not.toContain("Authorization");
    // …and the surfaced tool result must not either (generic message).
    expect(JSON.stringify(result)).not.toContain("guard-leak-token");
  });
});
