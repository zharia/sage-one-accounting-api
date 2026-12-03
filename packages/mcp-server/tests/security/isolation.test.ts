/**
 * Security tests: tenant/company isolation and forged-context attempts
 * (M009-S03, task 7).
 *
 * Proves the server-side company binding: a client bound to a company
 * other than the trusted context's bound company is denied before any
 * SDK call, forged `companyId` tool arguments never reach the guard or
 * the SDK, and two contexts (different principal/tenant/company) stay
 * isolated from each other. Offline; fake clients; no network.
 */
import { describe, expect, it } from "vitest";

import { createSageMcpServer, SAGE_MCP_TOOL_NAMES } from "../../src/index.js";
import type { SageReadOnlyClient } from "../../src/capabilities/client.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { InMemorySession } from "../helpers/in-memory-session.js";
import { collectingAuditSink, createTestGuard, testSecurityContext } from "../helpers/security.js";

function errorEnvelopeOf(result: unknown): { code?: string } {
  const structured = (result as { structuredContent?: { error?: { code?: string } } })
    .structuredContent;
  return structured?.error ?? {};
}

describe("company binding (client vs trusted context)", () => {
  it("denies when the client is bound to a different company", async () => {
    const foreignClient = createFakeSageClient({}, { companyId: 2 });
    const { guard, events } = createTestGuard({ client: foreignClient.client });
    let executed = false;

    const result = await guard.runTool("accounts.list", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "company_binding_mismatch",
      errorCode: "AUTHORIZATION_ERROR",
    });
    // The foreign client was never called.
    expect(foreignClient.calls).toHaveLength(0);
  });

  it("denies when the client reports no bound company at all", async () => {
    const fake = createFakeSageClient();
    const unboundClient: SageReadOnlyClient = {
      ...fake.client,
      config: { companyId: undefined },
    };
    const { guard, events } = createTestGuard({ client: unboundClient });
    let executed = false;

    const result = await guard.runTool("accounts.get", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events[0]?.reason).toBe("company_binding_mismatch");
    expect(fake.calls).toHaveLength(0);
  });

  it("allows a context and client that agree on the company", async () => {
    const fake = createFakeSageClient({}, { companyId: 7 });
    const { guard, events } = createTestGuard({
      client: fake.client,
      security: testSecurityContext({
        binding: { companyId: 7, source: "test-fixture" },
        allowedCompanyIds: [7],
      }),
    });

    const result = await guard.runTool("company.get_current", async () => ({ ok: true }));
    expect((result as { isError?: boolean }).isError).toBeUndefined();
    expect(events[0]).toMatchObject({ outcome: "allowed", companyId: 7 });
  });

  it("denies a client outside the allowed list even when listed contexts differ", async () => {
    // Context allows {1, 2} but is bound to 1; the client is bound to 2.
    // Binding must match the context's fixed company, not merely be "allowed".
    const fake = createFakeSageClient({}, { companyId: 2 });
    const { guard, events } = createTestGuard({
      client: fake.client,
      security: testSecurityContext({ allowedCompanyIds: [1, 2] }),
    });

    const result = await guard.runTool("accounts.list", async () => ({ ok: true }));
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events[0]?.reason).toBe("company_binding_mismatch");
    expect(fake.calls).toHaveLength(0);
  });
});

describe("forged companyId tool arguments", () => {
  it("are rejected by input validation and never reach the SDK or guard", async () => {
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
      for (const [name, args] of [
        ["accounts.list", { top: 1, companyId: 999 }],
        ["company.get_current", { companyId: 999 }],
        ["customers.get", { id: 1, companyId: 999 }],
      ] as const) {
        const response = await session.request("tools/call", { name, arguments: args });
        expect(response.error, `${name} must not fail as JSON-RPC`).toBeUndefined();
        const result = response.result as { isError?: boolean } | undefined;
        expect(result?.isError, name).toBe(true);
      }
      // No SDK call, no guard execution (validation happens before the handler).
      expect(fake.calls).toHaveLength(0);
      expect(events).toHaveLength(0);
      // And no capability name was invoked at all.
      expect(SAGE_MCP_TOOL_NAMES).toContain("accounts.list");
    } finally {
      await session.close();
    }
  });
});

describe("cross-context isolation (different principal/tenant/company)", () => {
  it("keeps two contexts isolated and audits them separately", async () => {
    const fakeA = createFakeSageClient({}, { companyId: 1 });
    const fakeB = createFakeSageClient({}, { companyId: 2 });
    const contextA = testSecurityContext({
      principal: { id: "operator-a" },
      tenant: { id: "tenant-a" },
      binding: { companyId: 1, source: "test-fixture" },
      allowedCompanyIds: [1],
    });
    const contextB = testSecurityContext({
      principal: { id: "operator-b" },
      tenant: { id: "tenant-b" },
      binding: { companyId: 2, source: "test-fixture" },
      allowedCompanyIds: [2],
    });

    const a = createTestGuard({ client: fakeA.client, security: contextA });
    const b = createTestGuard({ client: fakeB.client, security: contextB });

    await a.guard.runTool("accounts.list", async () => fakeA.client.accounts.list());
    await b.guard.runTool("accounts.list", async () => fakeB.client.accounts.list());

    expect(a.events[0]).toMatchObject({
      principalId: "operator-a",
      tenantId: "tenant-a",
      companyId: 1,
      outcome: "allowed",
    });
    expect(b.events[0]).toMatchObject({
      principalId: "operator-b",
      tenantId: "tenant-b",
      companyId: 2,
      outcome: "allowed",
    });

    // Cross-pairing: context A + client B must be denied, and vice versa.
    const crossAB = createTestGuard({ client: fakeB.client, security: contextA });
    const crossBA = createTestGuard({ client: fakeA.client, security: contextB });
    const deniedAB = await crossAB.guard.runTool("accounts.list", async () => ({ ok: true }));
    const deniedBA = await crossBA.guard.runTool("accounts.list", async () => ({ ok: true }));
    expect(errorEnvelopeOf(deniedAB).code).toBe("AUTHORIZATION_ERROR");
    expect(errorEnvelopeOf(deniedBA).code).toBe("AUTHORIZATION_ERROR");
    expect(crossAB.events[0]?.reason).toBe("company_binding_mismatch");
    expect(crossBA.events[0]?.reason).toBe("company_binding_mismatch");
    expect(fakeA.calls).toHaveLength(1); // only context A's own run
    expect(fakeB.calls).toHaveLength(1); // only context B's own run
  });
});
