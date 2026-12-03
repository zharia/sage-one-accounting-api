/**
 * Security tests: capability permission matrix (M009-S03, task 4).
 *
 * Proves that every registered tool/resource has an explicit registry
 * entry, that read and write scopes are separated, that a read-scoped
 * context cannot execute write-scoped or unregistered capabilities, and
 * that every denial is audited. Offline; fake client; no network.
 */
import { describe, expect, it } from "vitest";

import {
  CAPABILITY_PERMISSIONS,
  checkCapabilityPermission,
  lookupCapabilityPermission,
} from "../../src/security/index.js";
import { SAGE_MCP_RESOURCE_URIS, SAGE_MCP_TOOL_NAMES } from "../../src/index.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";
import { createTestGuard, testSecurityContext } from "../helpers/security.js";

const RESERVED_WRITE_CAPABILITIES = [
  "customers.prepare_create",
  "customers.commit_create",
  "invoices.prepare_draft",
  "invoices.commit_draft",
] as const;

function errorEnvelopeOf(result: unknown): { code?: string } {
  const structured = (result as { structuredContent?: { error?: { code?: string } } })
    .structuredContent;
  return structured?.error ?? {};
}

describe("permission registry completeness", () => {
  it("registers a read scope for every tool name", () => {
    for (const tool of SAGE_MCP_TOOL_NAMES) {
      const permission = lookupCapabilityPermission(tool);
      expect(permission, tool).toBeDefined();
      expect(permission?.scope, tool).toBe("read");
    }
  });

  it("registers a read scope for every resource URI", () => {
    for (const uri of Object.values(SAGE_MCP_RESOURCE_URIS)) {
      const permission = lookupCapabilityPermission(uri);
      expect(permission, uri).toBeDefined();
      expect(permission?.scope, uri).toBe("read");
    }
  });

  it("pre-registers the M009-S04 mutation names with write scope only", () => {
    for (const name of RESERVED_WRITE_CAPABILITIES) {
      const permission = lookupCapabilityPermission(name);
      expect(permission, name).toBeDefined();
      expect(permission?.scope, name).toBe("write");
      // Registered in the registry, but not as an executable tool.
      expect(SAGE_MCP_TOOL_NAMES as readonly string[]).not.toContain(name);
    }
  });

  it("keeps every registry entry scoped to read or write", () => {
    for (const permission of Object.values(CAPABILITY_PERMISSIONS)) {
      expect(["read", "write"]).toContain(permission.scope);
    }
  });

  it("denies an unregistered capability (fail closed)", () => {
    const context = testSecurityContext();
    const check = checkCapabilityPermission(context, "accounts.delete");
    expect(check).toEqual({
      allowed: false,
      reason: "unknown_capability",
      requiredScope: undefined,
    });
  });

  it("denies a write-scoped capability when only read is granted", () => {
    const context = testSecurityContext();
    expect(checkCapabilityPermission(context, "customers.commit_create")).toEqual({
      allowed: false,
      reason: "scope_not_granted",
      requiredScope: "write",
    });
  });

  it("denies a read-scoped capability when only write is granted", () => {
    const context = testSecurityContext({ scopes: ["write"] });
    expect(checkCapabilityPermission(context, "accounts.list")).toEqual({
      allowed: false,
      reason: "scope_not_granted",
      requiredScope: "read",
    });
  });
});

describe("guard enforcement per capability", () => {
  it("allows every registered tool under a read-scoped context", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });

    for (const tool of SAGE_MCP_TOOL_NAMES) {
      const result = await guard.runTool(tool, async () => ({ ok: true }));
      expect((result as { isError?: boolean }).isError, tool).toBeUndefined();
    }
    expect(events).toHaveLength(SAGE_MCP_TOOL_NAMES.length);
    for (const event of events) {
      expect(event.outcome).toBe("allowed");
      expect(event.scope).toBe("read");
      expect(event.reason).toBeUndefined();
      expect(event.errorCode).toBeUndefined();
      expect(event.correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
  });

  it("allows every registered resource under a read-scoped context", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });

    for (const uri of Object.values(SAGE_MCP_RESOURCE_URIS)) {
      const result = await guard.readResource(uri, async () => ({ ok: true }));
      expect(result.contents).toHaveLength(1);
    }
    expect(events).toHaveLength(Object.values(SAGE_MCP_RESOURCE_URIS).length);
    expect(events.every((event) => event.outcome === "allowed" && event.kind === "resource")).toBe(
      true,
    );
  });

  it("denies write-scoped capabilities without executing them", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });
    let executed = false;

    const result = await guard.runTool("customers.commit_create", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "permission_denied",
      errorCode: "AUTHORIZATION_ERROR",
      scope: "write",
      capability: "customers.commit_create",
    });
    // No Sage call happened either.
    expect(fake.calls).toHaveLength(0);
  });

  it("denies unregistered capability names without executing them", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client });
    let executed = false;

    const result = await guard.runTool("accounts.delete", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "unknown_capability",
      errorCode: "AUTHORIZATION_ERROR",
    });
    expect(fake.calls).toHaveLength(0);
  });

  it("denies read capabilities for a write-only context", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({
      client: fake.client,
      security: testSecurityContext({ scopes: ["write"] }),
    });
    let executed = false;

    const result = await guard.runTool("accounts.list", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("AUTHORIZATION_ERROR");
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "permission_denied",
      scope: "read",
    });
    expect(fake.calls).toHaveLength(0);
  });

  it("denies everything when no trusted security context exists (fail closed)", async () => {
    const fake = createFakeSageClient();
    const { guard, events } = createTestGuard({ client: fake.client, security: undefined });
    let executed = false;

    const result = await guard.runTool("accounts.list", async () => {
      executed = true;
      return { ok: true };
    });

    expect(executed).toBe(false);
    expect(errorEnvelopeOf(result).code).toBe("NOT_CONFIGURED");
    expect(String((result as { content: Array<{ text: string }> }).content[0]?.text)).toContain(
      "SAGE_COMPANY_ID",
    );
    expect(events[0]).toMatchObject({
      outcome: "denied",
      reason: "security_context_missing",
      errorCode: "NOT_CONFIGURED",
      principalId: "unresolved",
      tenantId: "unresolved",
    });
    expect(fake.calls).toHaveLength(0);
  });
});
