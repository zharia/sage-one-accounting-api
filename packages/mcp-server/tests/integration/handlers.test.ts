/**
 * Integration test: capability operations + handler error mapping (M009-S02).
 *
 * Exercises the capability guard (`guard.runTool`/`guard.readResource`)
 * around the exported operations with
 * a fake Sage client: successful projection, pagination math (including
 * empty pages), unknown-wire-field stripping, the camelCase → wire request
 * mapping for the profit-and-loss report, `omittedChildren` accounting, and
 * the full error-code mapping table. Offline; no network, no secrets.
 */
import { describe, expect, it } from "vitest";
import {
  SageAuthenticationError,
  SageAuthorizationError,
  SageNotFoundError,
} from "@bytemoney/sage-one-accounting-api";

import {
  getAccount,
  getCompanyProfile,
  getInvoice,
  getProfitAndLoss,
  listAccounts,
  listInvoices,
  readCurrencies,
  readFinancialYears,
} from "../../src/capabilities/operations.js";
import {
  CapabilityInputError,
  MCP_ERROR_CODES,
  NotConfiguredError,
  NOT_CONFIGURED_MESSAGE,
  toMcpErrorPayload,
} from "../../src/errors/index.js";
import { ProfitAndLossOutputSchema } from "../../src/schemas/index.js";
import { createFakeSageClient, sagePage } from "../helpers/fake-sage-client.js";
import { createTestGuard } from "../helpers/security.js";

// Shared guard for handler-level tests: trusted read-scoped context
// (company 1) + a fake client bound to the same company, so the
// authorization prechecks pass and these tests exercise execution and
// error mapping (M009-S03).
const { guard } = createTestGuard({ client: createFakeSageClient().client });

interface ErrorEnvelopeShape {
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
    readonly operation?: string;
  };
}

async function expectToolError(promise: Promise<unknown>): Promise<ErrorEnvelopeShape> {
  const result = (await promise) as {
    isError?: boolean;
    structuredContent?: ErrorEnvelopeShape;
    content?: Array<Record<string, unknown>>;
  };
  expect(result.isError).toBe(true);
  expect(result.structuredContent?.ok).toBe(false);
  // Text and envelope must carry the same sanitised message.
  expect(String(result.content?.[0]?.["text"])).toBe(result.structuredContent?.error.message);
  return result.structuredContent as ErrorEnvelopeShape;
}

describe("operations: success paths", () => {
  it("projects the company profile and strips unknown wire fields", async () => {
    const fake = createFakeSageClient();
    const profile = await getCompanyProfile(fake.client);
    expect(profile.Name).toBe("Acme Stores (Pty) Ltd");
    expect(profile).not.toHaveProperty("BogusWireField");
    expect(Object.hasOwn(profile, "BogusWireField")).toBe(false);
  });

  it("returns pagination metadata derived from the Sage page envelope", async () => {
    const fake = createFakeSageClient({
      "accounts.list": sagePage(
        Array.from({ length: 3 }, (_, index) => ({ ID: index + 1, Name: `Account ${index + 1}` })),
        250,
      ),
    });
    const page = await listAccounts(fake.client, { top: 3, skip: 6 });
    expect(page.items).toHaveLength(3);
    expect(page.pagination).toEqual({
      top: 3,
      skip: 6,
      returned: 3,
      totalResults: 250,
      hasMore: true,
      nextSkip: 9,
    });
  });

  it("reports hasMore=false and nextSkip=null on the last page", async () => {
    const fake = createFakeSageClient({
      "invoices.list": sagePage(
        [{ ID: 9, Date: "2026-01-01", DueDate: "2026-02-01", CustomerId: 1 }],
        10,
      ),
    });
    const page = await listInvoices(fake.client, { top: 1, skip: 9 });
    expect(page.pagination).toEqual({
      top: 1,
      skip: 9,
      returned: 1,
      totalResults: 10,
      hasMore: false,
      nextSkip: null,
    });
  });

  it("handles an empty page without inventing totals", async () => {
    const fake = createFakeSageClient({ "accounts.list": sagePage([], 0) });
    const page = await listAccounts(fake.client, { top: 100, skip: 0 });
    expect(page.items).toEqual([]);
    expect(page.pagination).toEqual({
      top: 100,
      skip: 0,
      returned: 0,
      totalResults: 0,
      hasMore: false,
      nextSkip: null,
    });
  });

  it("strips unknown wire fields from a single-entity get", async () => {
    const fake = createFakeSageClient();
    const account = await getAccount(fake.client, { id: 10 });
    expect(account.ID).toBe(10);
    expect(Object.hasOwn(account, "BogusWireField")).toBe(false);
    expect(fake.argsOf("accounts.get")?.[0]).toBe(10);
  });

  it("keeps invoice amounts verbatim from the wire", async () => {
    const fake = createFakeSageClient({
      "invoices.get": {
        ID: 40,
        Date: "2026-01-15",
        DueDate: "2026-02-15",
        CustomerId: 20,
        Exclusive: 100.005,
        Tax: 15.005,
        Total: 115.01,
        Lines: [{ ID: 1, SelectionId: 5, Quantity: 2, Exclusive: 100.005 }],
      },
    });
    const invoice = await getInvoice(fake.client, { id: 40 });
    expect(invoice.Exclusive).toBe(100.005);
    expect(invoice.Tax).toBe(15.005);
    expect(invoice.Total).toBe(115.01);
    expect(invoice.Lines?.[0]?.Exclusive).toBe(100.005);
  });
});

describe("operations: profit-and-loss mapping", () => {
  it("maps camelCase input onto the wire request and omits absent optionals", async () => {
    const fake = createFakeSageClient();
    await getProfitAndLoss(fake.client, {
      fromDate: "2026-01-01",
      toDate: "2026-03-31",
      usePurchases: false,
      budgetId: null,
    });
    expect(fake.argsOf("profitAndLoss.get")?.[0]).toEqual({
      FromDate: "2026-01-01",
      ToDate: "2026-03-31",
      UsePurchases: false,
      BudgetId: null,
    });
  });

  it("projects rows recursively, strips unknown fields and counts dropped children", async () => {
    const fake = createFakeSageClient({
      "profitAndLoss.get": [
        {
          ID: 1,
          Description: "Revenue",
          BogusWireField: "must be stripped",
          Children: [
            { ID: 2, Description: "Product sales", BogusWireField: "stripped too" },
            "not-an-object",
            null,
          ],
        },
      ],
    });
    const output = await getProfitAndLoss(fake.client, {
      fromDate: "2026-01-01",
      toDate: "2026-03-31",
    });

    expect(output.rows).toHaveLength(1);
    expect(output.omittedChildren).toBe(2);
    const first = output.rows[0];
    expect(first?.Description).toBe("Revenue");
    expect(first).not.toHaveProperty("BogusWireField");
    expect(first?.Children).toHaveLength(1);
    expect(first?.Children?.[0]?.Description).toBe("Product sales");
    expect(first?.Children?.[0]).not.toHaveProperty("BogusWireField");
    // The projection round-trips through its own output schema.
    expect(ProfitAndLossOutputSchema.parse(output)).toEqual(output);
  });

  it("maps a non-object top-level row to UPSTREAM_ERROR (malformed response)", async () => {
    const fake = createFakeSageClient({ "profitAndLoss.get": ["not-an-object-row"] });
    const result = (await guard.runTool("reports.profit_and_loss", () =>
      getProfitAndLoss(fake.client, { fromDate: "2026-01-01", toDate: "2026-03-31" }),
    )) as { isError?: boolean; structuredContent?: { error?: { code?: string } } };
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.code).toBe("UPSTREAM_ERROR");
  });
});

describe("runTool: error mapping", () => {
  it("maps SDK error classes onto stable codes with retryability", async () => {
    const cases = [
      [new SageNotFoundError("missing", { responseBody: null }), "NOT_FOUND", false],
      [new SageAuthenticationError("bad credentials"), "AUTHENTICATION_ERROR", false],
      [new SageAuthorizationError("forbidden"), "AUTHORIZATION_ERROR", false],
      [new Error("anything"), "INTERNAL_ERROR", false],
    ] as const;

    for (const [cause, code, retryable] of cases) {
      const envelope = await expectToolError(
        guard.runTool("accounts.get", async () => Promise.reject(cause)),
      );
      expect(envelope.error.code).toBe(code);
      expect(envelope.error.retryable).toBe(retryable);
      expect(envelope.error.operation).toBe("accounts.get");
    }
  });

  it("maps rate limits to RATE_LIMITED with retryAfterSeconds", async () => {
    const { SageRateLimitError } = await import("@bytemoney/sage-one-accounting-api");
    const envelope = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(
          new SageRateLimitError("slow down", { responseBody: null, retryAfterSeconds: 30 }),
        ),
      ),
    );
    expect(envelope.error.code).toBe("RATE_LIMITED");
    expect(envelope.error.retryable).toBe(true);
    const full = envelope as unknown as {
      error: { retryAfterSeconds?: number; status?: number };
    };
    expect(full.error.retryAfterSeconds).toBe(30);
    expect(full.error.status).toBe(429);
  });

  it("maps timeouts to a retryable TIMEOUT code", async () => {
    const { SageTimeoutError } = await import("@bytemoney/sage-one-accounting-api");
    const envelope = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(new SageTimeoutError("deadline exceeded")),
      ),
    );
    expect(envelope.error.code).toBe("TIMEOUT");
    expect(envelope.error.retryable).toBe(true);
  });

  it("maps response-projection (Zod) failures to a generic UPSTREAM_ERROR", async () => {
    const { z } = await import("zod");
    let zodError: unknown;
    try {
      z.object({ ID: z.number() }).parse({ ID: "not-a-number" });
    } catch (error) {
      zodError = error;
    }
    expect(zodError).toBeDefined();
    const envelope = await expectToolError(
      guard.runTool("accounts.get", async () => Promise.reject(zodError)),
    );
    expect(envelope.error.code).toBe("UPSTREAM_ERROR");
    expect(envelope.error.retryable).toBe(false);
    expect(envelope.error.message).toBe("The Sage response did not match the expected schema.");
  });

  it("maps NOT_CONFIGURED and VALIDATION failures without leaking internals", async () => {
    const notConfigured = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(
          new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: accounts.list)`),
        ),
      ),
    );
    expect(notConfigured.error.code).toBe("NOT_CONFIGURED");
    expect(notConfigured.error.message).toContain("SAGE_COMPANY_ID");

    const validation = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(new CapabilityInputError("unsupported field: select")),
      ),
    );
    expect(validation.error.code).toBe("VALIDATION_ERROR");
    expect(validation.error.message).toContain("unsupported field");
  });

  it("never forwards the message of an unknown throwable", async () => {
    const envelope = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(new Error("internal detail with Authorization: Bearer super-secret")),
      ),
    );
    expect(envelope.error.code).toBe("INTERNAL_ERROR");
    expect(envelope.error.message).toBe("The request could not be completed.");
    expect(envelope.error.message).not.toContain("super-secret");
  });

  it("sanitises secrets out of surfaced SDK messages", async () => {
    const envelope = await expectToolError(
      guard.runTool("accounts.list", async () =>
        Promise.reject(
          new SageAuthenticationError("401 from https://api.example/Account?apikey=super-secret"),
        ),
      ),
    );
    expect(envelope.error.code).toBe("AUTHENTICATION_ERROR");
    expect(envelope.error.message).not.toContain("super-secret");
    expect(envelope.error.message).toContain("[REDACTED]");
  });

  it("returns success envelopes that parse as JSON text", async () => {
    const fake = createFakeSageClient();
    const result = (await guard.runTool("accounts.get", () =>
      getAccount(fake.client, { id: 10 }),
    )) as {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<Record<string, unknown>>;
    };
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.["ID"]).toBe(10);
    expect(JSON.parse(String(result.content?.[0]?.["text"]))).toEqual(result.structuredContent);
  });
});

describe("readResourceJson", () => {
  it("returns application/json contents for a successful read", async () => {
    const fake = createFakeSageClient();
    const result = await guard.readResource("sage-one://accounting/currencies", () =>
      readCurrencies(fake.client),
    );
    expect(result.contents).toHaveLength(1);
    const contents = result.contents[0];
    expect(contents?.uri).toBe("sage-one://accounting/currencies");
    expect(contents?.mimeType).toBe("application/json");
    expect(contents && "text" in contents).toBe(true);
    const parsed = JSON.parse(String(contents && "text" in contents ? contents.text : "")) as {
      items?: unknown[];
    };
    expect(Array.isArray(parsed.items)).toBe(true);
  });

  it("throws only the sanitised message (no stack, no secrets)", async () => {
    const promise = guard.readResource("sage-one://accounting/financial-years", () =>
      Promise.reject(new SageAuthenticationError("401 with Authorization: Bearer top-secret")),
    );
    const error = await promise.catch((cause: unknown) => cause as Error);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("[REDACTED]");
    expect((error as Error).message).not.toContain("top-secret");
    expect((error as Error).message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
  });
});

describe("error payload contract", () => {
  it("keeps every mapped code inside the published MCP_ERROR_CODES list", () => {
    const seen = new Set<string>();
    for (const code of MCP_ERROR_CODES) seen.add(code);
    expect([...seen].sort()).toEqual([...MCP_ERROR_CODES].sort());
    expect(MCP_ERROR_CODES).toContain("NOT_CONFIGURED");
    expect(MCP_ERROR_CODES).toContain("CANCELLED");
  });

  it("attaches operation context to payloads", () => {
    const payload = toMcpErrorPayload(new NotConfiguredError(NOT_CONFIGURED_MESSAGE), {
      operation: "customers.list",
    });
    expect(payload.code).toBe("NOT_CONFIGURED");
    expect(payload.operation).toBe("customers.list");
    expect(payload.resource).toBeUndefined();
  });

  it("resource reads reuse the same mapping with resource context", async () => {
    const fake = createFakeSageClient();
    fake.fail("financialYears.list", new SageNotFoundError("gone", { responseBody: null }));
    const promise = guard.readResource("sage-one://accounting/financial-years", () =>
      readFinancialYears(fake.client),
    );
    await expect(promise).rejects.toThrow("gone");
  });
});
