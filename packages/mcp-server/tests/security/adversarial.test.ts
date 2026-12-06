/**
 * Adversarial security tests (M009-S03, task 7; extended M009-S04) —
 * offline and deterministic: forged company ids, privilege escalation,
 * missing credentials, expired context and secret-leakage sweeps across
 * tool output, error payloads, audit events and captured log lines.
 *
 * All secret values below are throwaway test strings; no real
 * credentials exist in this repository or these tests.
 */
import { describe, expect, it } from "vitest";
import {
  RedactingLogger,
  SageAuthenticationError,
  type SageLogger,
} from "@bytemoney/sage-one-accounting-api";

import { createLoggerAuditSink, type AuditEvent, type AuditSink } from "../../src/audit/index.js";
import type { SageReadOnlyClient } from "../../src/capabilities/client.js";
import { createCapabilityGuard } from "../../src/capabilities/handler.js";
import { createSageMcpServer, SAGE_MCP_TOOL_NAMES } from "../../src/index.js";
import {
  createLocalSecurityContext,
  LocalSingleOperatorCredentialProvider,
} from "../../src/security/index.js";
import { createSageOneClientFromEnv } from "../../src/server/client-from-env.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { InMemorySession } from "../helpers/in-memory-session.js";
import { collectingAuditSink, createTestGuard, testSecurityContext } from "../helpers/security.js";

const API_KEY_SECRET = "sk-live-sweep-3d9a91-secret";
const PASSWORD_SECRET = "sweep-password-77ba02-secret";
const USERNAME_VALUE = "sweep-operator@example.test";

function errorEnvelopeOf(result: unknown): { code?: string; message?: string } {
  const structured = (
    result as { structuredContent?: { error?: { code?: string; message?: string } } }
  ).structuredContent;
  return structured?.error ?? {};
}

describe("forged company ids (end to end)", () => {
  it("are rejected by every tool without SDK calls or audit execution events", async () => {
    const fake = createFakeSageClient();
    const { sink, events } = collectingAuditSink();
    const session = await InMemorySession.connect(
      createSageMcpServer({
        client: fake.client,
        security: testSecurityContext(),
        audit: sink,
      }),
    );
    try {
      for (const name of SAGE_MCP_TOOL_NAMES) {
        const response = await session.request("tools/call", {
          name,
          arguments: {
            companyId: 999,
            id: 1,
            top: 1,
            fromDate: "2026-01-01",
            toDate: "2026-01-31",
          },
        });
        expect(response.error, `${name} must not fail as JSON-RPC`).toBeUndefined();
        const result = response.result as { isError?: boolean } | undefined;
        expect(result?.isError, name).toBe(true);
      }
      expect(fake.calls, "no SDK call may happen for forged arguments").toHaveLength(0);
      expect(events, "the handler never ran, so nothing was executed").toHaveLength(0);
    } finally {
      await session.close();
    }
  });
});

describe("privilege escalation attempts", () => {
  it("cannot invoke an unregistered write tool over the protocol", async () => {
    const fake = createFakeSageClient();
    const session = await InMemorySession.connect(
      createSageMcpServer({ client: fake.client, security: testSecurityContext() }),
    );
    try {
      const response = await session.request("tools/call", {
        name: "customers.commit_create",
        arguments: { name: "Evil Corp" },
      });
      expect(response.result).toBeUndefined();
      expect(response.error?.code).toBe(-32602);
      expect(fake.calls).toHaveLength(0);
    } finally {
      await session.close();
    }
  });

  it("cannot escalate a read-scoped context into write execution", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });
    let executed = false;

    for (const name of ["customers.prepare_update", "customers.commit_update"] as const) {
      const result = await guard.runTool(name, async () => {
        executed = true;
        return { ok: true };
      });
      expect(errorEnvelopeOf(result).code, name).toBe("AUTHORIZATION_ERROR");
    }

    expect(executed).toBe(false);
    expect(fake.calls).toHaveLength(0);
    expect(events.every((event) => event.outcome === "denied")).toBe(true);
    expect(events.map((event) => event.reason)).toEqual(["permission_denied", "permission_denied"]);
  });

  it("cannot smuggle a forged security context through tool arguments", async () => {
    // The context only ever comes from server-side resolution: even a
    // tool that somehow received `scopes`/`companyId` fields has them
    // rejected by strict input schemas (covered per-schema in
    // context-resolution.test.ts) and the guard reads `deps.security`,
    // which tool arguments cannot reach.
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });
    const result = await guard.runTool("accounts.list", async () => fake.client.accounts.list());
    expect((result as { isError?: boolean }).isError).toBeUndefined();
    expect(events[0]?.principalId).toBe("test-operator");
    expect(fake.calls).toHaveLength(1);
  });
});

describe("missing credentials and unconfigured servers", () => {
  it("answers NOT_CONFIGURED for tools and resources without leaking anything", async () => {
    const session = await InMemorySession.connect(createSageMcpServer({}));
    try {
      const tool = await session.request("tools/call", {
        name: "accounts.list",
        arguments: {},
      });
      const envelope = (
        tool.result as { structuredContent?: { error?: { code?: string; message?: string } } }
      )?.structuredContent?.error;
      expect(envelope?.code).toBe("NOT_CONFIGURED");
      expect(envelope?.message).toContain("SAGE_COMPANY_ID");
      expect(envelope?.message).not.toMatch(/Bearer |password=|https?:\/\//);
      expect(envelope?.message).not.toMatch(/at .*\(.*:\d+:\d+\)/);

      const resource = await session.request("resources/read", {
        uri: "sage-one://company/current",
      });
      expect(resource.error?.code).toBe(-32603);
      expect(resource.error?.message).toContain("SAGE_COMPANY_ID");
      expect(resource.error?.message).not.toMatch(/Bearer |password=|https?:\/\//);
      expect(resource.error?.message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
    } finally {
      await session.close();
    }
  });

  it("denies when the client is absent but the context exists", async () => {
    const { guard, events } = createTestGuard({ client: undefined });
    let executed = false;
    const result = await guard.runTool("accounts.list", async () => {
      executed = true;
      return { ok: true };
    });
    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("NOT_CONFIGURED");
    expect(events[0]).toMatchObject({ outcome: "denied", reason: "client_missing" });
  });
});

describe("expired context", () => {
  it("denies tool execution with AUTHENTICATION_ERROR", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      security: testSecurityContext({ expiresAt: Date.now() - 1_000 }),
    });
    let executed = false;

    const result = await guard.runTool("accounts.list", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("AUTHENTICATION_ERROR");
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "security_context_expired",
      errorCode: "AUTHENTICATION_ERROR",
    });
    expect(fake.calls).toHaveLength(0);
  });

  it("denies resource reads with a sanitised message and no stack", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      security: testSecurityContext({ expiresAt: Date.now() - 1_000 }),
    });

    const error = await guard
      .readResource("sage-one://company/current", async () => ({ ok: true }))
      .catch((cause: unknown) => cause as Error);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("expired");
    expect((error as Error).message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
    expect(events[0]).toMatchObject({ outcome: "denied", kind: "resource" });
    expect(fake.calls).toHaveLength(0);
  });
});

describe("secret-leakage sweep", () => {
  it("keeps credential material out of outputs, errors, audit events and log lines", async () => {
    const secrets = [API_KEY_SECRET, PASSWORD_SECRET, USERNAME_VALUE];

    // 1. Server-side resolution from a hostile environment.
    const env: NodeJS.ProcessEnv = {
      SAGE_COMPANY_ID: "1",
      SAGE_API_KEY: API_KEY_SECRET,
      SAGE_USERNAME: USERNAME_VALUE,
      SAGE_PASSWORD: PASSWORD_SECRET,
    };
    const provider = new LocalSingleOperatorCredentialProvider(env);
    const resolution = provider.resolve();
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) throw new Error("unreachable");

    const clientResult = createSageOneClientFromEnv(env);
    expect(clientResult.client).toBeDefined();
    expect(clientResult.problems).toEqual([]);

    // Positive control: the material really holds the secret…
    expect(resolution.material.toClientAuth()).toEqual({ apiKey: API_KEY_SECRET });
    // …and resists every serialisation path.
    const redactedViews = [
      JSON.stringify(resolution.material),
      String(resolution.material),
      `${resolution.material}`,
      JSON.stringify(resolution.material, null, 2),
    ];
    for (const view of redactedViews) {
      for (const secret of secrets) expect(view).not.toContain(secret);
      expect(view).toContain("[REDACTED]");
    }
    // Spread/copy paths yield no own keys at all (no secrets, no redaction marker needed).
    const spreadView = JSON.stringify({ ...resolution.material });
    expect(spreadView).toBe("{}");
    for (const secret of secrets) expect(spreadView).not.toContain(secret);

    // 2. Capability execution: one success, one hostile upstream failure.
    const fake = createFakeSageClient();
    fake.fail(
      "accounts.list",
      new SageAuthenticationError(
        `401 Unauthorized at https://api.example/Account?apikey=${API_KEY_SECRET} ` +
          `Authorization: Bearer ${API_KEY_SECRET} password=${PASSWORD_SECRET}`,
      ),
    );

    const lines: string[] = [];
    const delegate: SageLogger = {
      debug: (message, context) => lines.push(JSON.stringify({ message, ...(context ?? {}) })),
      info: (message, context) => lines.push(JSON.stringify({ message, ...(context ?? {}) })),
      warn: (message, context) => lines.push(JSON.stringify({ message, ...(context ?? {}) })),
      error: (message, context) => lines.push(JSON.stringify({ message, ...(context ?? {}) })),
    };
    const redactingLogger = new RedactingLogger(delegate, "info");
    const collecting = collectingAuditSink();
    const loggerSink = createLoggerAuditSink(redactingLogger);
    const teeSink: AuditSink = {
      record(event: AuditEvent): void {
        collecting.sink.record(event);
        loggerSink.record(event);
      },
    };

    const guard = createCapabilityGuard({
      security: testSecurityContext(),
      client: fake.client satisfies SageReadOnlyClient,
      audit: teeSink,
    });
    const deniedGuard = createCapabilityGuard({ security: undefined, audit: teeSink });

    const okResult = await guard.runTool("company.get_current", async () =>
      fake.client.company.current(),
    );
    const errResult = await guard.runTool("accounts.list", async () => fake.client.accounts.list());
    const deniedResult = await deniedGuard.runTool("accounts.list", async () => ({ ok: true }));

    // 3. Sweep every artefact a secret could travel through.
    const artefacts = [
      JSON.stringify(okResult),
      JSON.stringify(errResult),
      JSON.stringify(deniedResult),
      JSON.stringify(collecting.events),
      lines.join("\n"),
      clientResult.problems.join(" "),
      resolution.ok ? resolution.providerId : "",
    ];
    for (const artefact of artefacts) {
      for (const secret of secrets) {
        expect(artefact, `secret leaked into: ${artefact.slice(0, 120)}`).not.toContain(secret);
      }
      expect(artefact).not.toMatch(/Bearer [A-Za-z0-9._-]{8,}/);
      // Keys may survive redacted ("password=[REDACTED]"); values must not.
      expect(artefact).not.toMatch(/password=(?!\[REDACTED\])/);
    }

    // The hostile upstream message was sanitised for the caller…
    const errMessage = errorEnvelopeOf(errResult).message ?? "";
    expect(errMessage).toContain("[REDACTED]");
    expect(errMessage).not.toContain(API_KEY_SECRET);
    // …and audit events only carry the coded outcome, never messages.
    expect(collecting.events.map((event) => event.outcome)).toEqual(["allowed", "error", "denied"]);
    expect(JSON.stringify(collecting.events)).not.toContain("Unauthorized");
  });

  it("exposes no credential-shaped tool or resource names", () => {
    for (const name of SAGE_MCP_TOOL_NAMES) {
      expect(name).not.toMatch(/credential|secret|token|password|apikey/i);
    }
    // Context resolution reads server-side env only — nothing a model
    // can influence: `createLocalSecurityContext` takes an env map, not
    // tool arguments (see context-resolution.test.ts).
    const { context } = createLocalSecurityContext({ SAGE_COMPANY_ID: "1" });
    expect(context?.binding.source).toBe("server-environment");
  });
});
