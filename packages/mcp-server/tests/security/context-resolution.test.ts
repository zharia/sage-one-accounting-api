/**
 * Security tests: trusted context resolution (M009-S03, task 2).
 *
 * Proves a {@link SecurityContext} can only come from server-side
 * configuration, that forged/inconsistent configurations fail closed and
 * that company ids cannot enter through MCP tool arguments (every input
 * schema is strict). Offline; injectable environment and clocks; no
 * secrets, no network.
 */
import { describe, expect, it } from "vitest";

import {
  createLocalSecurityContext,
  DEFAULT_LOCAL_PRINCIPAL_ID,
  isSecurityContextExpired,
  LOCAL_CREDENTIAL_PROVIDER_ID,
  LOCAL_TENANT_ID,
  resolveSecurityContext,
  SecurityConfigurationError,
  type SecurityContextConfig,
  type SecurityMode,
} from "../../src/security/index.js";
import {
  AccountsListInputSchema,
  CompanyGetInputSchema,
  CustomersListInputSchema,
  EntityIdInputSchema,
  InvoicesListInputSchema,
  ProfitAndLossInputSchema,
  SuppliersListInputSchema,
} from "../../src/schemas/index.js";

const FULL_ENV: NodeJS.ProcessEnv = { SAGE_COMPANY_ID: "42" };

describe("createLocalSecurityContext (trusted, server-side)", () => {
  it("resolves the local single-operator context from the environment", () => {
    const { context, problems } = createLocalSecurityContext(FULL_ENV);
    expect(problems).toEqual([]);
    expect(context).toBeDefined();
    expect(context?.mode).toBe("local-single-operator");
    expect(context?.principal.id).toBe(DEFAULT_LOCAL_PRINCIPAL_ID);
    expect(context?.tenant.id).toBe(LOCAL_TENANT_ID);
    expect(context?.binding).toEqual({ companyId: 42, source: "server-environment" });
    expect(context?.allowedCompanyIds).toEqual([42]);
    expect(context?.scopes).toEqual(["read"]);
    expect(context?.expiresAt).toBeUndefined();
    expect(context?.credentialProviderId).toBe(LOCAL_CREDENTIAL_PROVIDER_ID);
  });

  it("honours principal, scope and TTL overrides from the environment", () => {
    const before = Date.now();
    const { context, problems } = createLocalSecurityContext({
      SAGE_COMPANY_ID: "7",
      SAGE_MCP_PRINCIPAL_ID: "alice",
      SAGE_MCP_SCOPES: "read,write",
      SAGE_MCP_CONTEXT_TTL_SECONDS: "60",
    });
    expect(problems).toEqual([]);
    expect(context?.principal.id).toBe("alice");
    expect(context?.scopes).toEqual(["read", "write"]);
    expect(context?.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
    expect(context?.expiresAt).toBeLessThanOrEqual(Date.now() + 60_000);
  });

  it("deduplicates repeated scopes", () => {
    const { context } = createLocalSecurityContext({
      SAGE_COMPANY_ID: "7",
      SAGE_MCP_SCOPES: "read, read",
    });
    expect(context?.scopes).toEqual(["read"]);
  });

  it("fails closed on a missing or malformed company id (names only)", () => {
    const missing = createLocalSecurityContext({});
    expect(missing.context).toBeUndefined();
    expect(missing.problems).toContain("SAGE_COMPANY_ID is not set");

    const malformed = createLocalSecurityContext({ SAGE_COMPANY_ID: "not-a-number-42" });
    expect(malformed.context).toBeUndefined();
    expect(malformed.problems).toContain("SAGE_COMPANY_ID is not a positive integer");
    // The raw value must never appear in problems.
    expect(malformed.problems.join(" ")).not.toContain("not-a-number-42");
  });

  it("fails closed on unknown scopes or a malformed TTL", () => {
    const scopes = createLocalSecurityContext({
      SAGE_COMPANY_ID: "1",
      SAGE_MCP_SCOPES: "read,root",
    });
    expect(scopes.context).toBeUndefined();
    expect(scopes.problems.join(" ")).toContain("SAGE_MCP_SCOPES");

    const ttl = createLocalSecurityContext({
      SAGE_COMPANY_ID: "1",
      SAGE_MCP_CONTEXT_TTL_SECONDS: "-5",
    });
    expect(ttl.context).toBeUndefined();
    expect(ttl.problems.join(" ")).toContain("SAGE_MCP_CONTEXT_TTL_SECONDS");
  });
});

describe("resolveSecurityContext validation (fail closed)", () => {
  const base: SecurityContextConfig = {
    mode: "local-single-operator",
    principal: { id: "op" },
    tenant: { id: "local" },
    binding: { companyId: 1, source: "server-environment" },
    allowedCompanyIds: [1],
    scopes: ["read"],
    credentialProviderId: "local-single-operator-env",
  };

  it("rejects a binding outside the allowed company list", () => {
    expect(() => resolveSecurityContext({ ...base, allowedCompanyIds: [999] })).toThrow(
      SecurityConfigurationError,
    );
    expect(() => resolveSecurityContext({ ...base, allowedCompanyIds: [999] })).toThrow(
      "company binding must be a member of the allowed company list",
    );
  });

  it("rejects an unsupported mode (no hosted/multi-tenant assumption)", () => {
    expect(() =>
      resolveSecurityContext({ ...base, mode: "hosted-multi-tenant" as SecurityMode }),
    ).toThrow("unsupported security mode");
  });

  it("rejects empty scopes, unknown scopes and empty identifiers", () => {
    expect(() => resolveSecurityContext({ ...base, scopes: [] })).toThrow(
      "at least one permission scope",
    );
    expect(() => resolveSecurityContext({ ...base, scopes: ["admin" as "read"] })).toThrow(
      "unknown permission scope",
    );
    expect(() => resolveSecurityContext({ ...base, principal: { id: "  " } })).toThrow(
      "principal id",
    );
    expect(() => resolveSecurityContext({ ...base, tenant: { id: "" } })).toThrow("tenant id");
    expect(() => resolveSecurityContext({ ...base, credentialProviderId: "" })).toThrow(
      "credential provider id",
    );
  });

  it("rejects non-positive company ids and a non-positive expiry", () => {
    expect(() =>
      resolveSecurityContext({
        ...base,
        binding: { companyId: 0, source: "server-environment" },
      }),
    ).toThrow("company binding must be a positive integer");
    expect(() => resolveSecurityContext({ ...base, allowedCompanyIds: [1, -2] })).toThrow(
      "allowed company ids must be positive integers",
    );
    expect(() => resolveSecurityContext({ ...base, expiresAt: 0 })).toThrow(
      "context expiry must be a positive epoch-ms value",
    );
  });

  it("copies inputs so later mutation cannot widen the context", () => {
    const allowed = [1];
    const context = resolveSecurityContext({ ...base, allowedCompanyIds: allowed });
    allowed.push(999);
    expect(context.allowedCompanyIds).toEqual([1]);
    expect(Object.isFrozen(context)).toBe(false); // immutability is by copy, not freeze
  });
});

describe("context expiry", () => {
  const context = resolveSecurityContext({
    mode: "local-single-operator",
    principal: { id: "op" },
    tenant: { id: "local" },
    binding: { companyId: 1, source: "server-environment" },
    allowedCompanyIds: [1],
    scopes: ["read"],
    expiresAt: 1_000,
    credentialProviderId: "local-single-operator-env",
  });

  it("expires exactly at and after expiresAt", () => {
    expect(isSecurityContextExpired(context, 999)).toBe(false);
    expect(isSecurityContextExpired(context, 1_000)).toBe(true);
    expect(isSecurityContextExpired(context, 1_001)).toBe(true);
  });

  it("never expires a context without expiry, or an absent context", () => {
    const noExpiry = { ...context, expiresAt: undefined };
    expect(isSecurityContextExpired(noExpiry, Number.MAX_SAFE_INTEGER)).toBe(false);
    expect(isSecurityContextExpired(undefined, Number.MAX_SAFE_INTEGER)).toBe(false);
  });
});

describe("company ids cannot enter through MCP tool arguments", () => {
  it("rejects a forged companyId in every list/report input schema", () => {
    const cases = [
      [AccountsListInputSchema, { top: 1, skip: 0 }],
      [CustomersListInputSchema, { top: 1, skip: 0 }],
      [SuppliersListInputSchema, { top: 1, skip: 0 }],
      [InvoicesListInputSchema, { top: 1, skip: 0 }],
      [ProfitAndLossInputSchema, { fromDate: "2026-01-01", toDate: "2026-03-31" }],
    ] as const;
    for (const [schema, validArgs] of cases) {
      // Control: the unmodified arguments parse.
      expect(schema.safeParse(validArgs).success).toBe(true);
      // The forged company id is rejected (strict schemas).
      expect(schema.safeParse({ ...validArgs, companyId: 999 }).success).toBe(false);
    }
  });

  it("rejects a forged companyId alongside a valid entity id", () => {
    expect(EntityIdInputSchema.safeParse({ id: 1, companyId: 999 }).success).toBe(false);
    expect(CompanyGetInputSchema.safeParse({ companyId: 999 }).success).toBe(false);
  });
});
