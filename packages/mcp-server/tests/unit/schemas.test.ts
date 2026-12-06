/**
 * Unit test: input bounds, strict rejection and output projections (M009-S02).
 *
 * Pins the pagination bounds (default/max 100 per Sage's documented list
 * cap and the SDK `DEFAULT_PAGE_SIZE`), `.strict()` input rejection of
 * unsupported fields (raw OData, non-boolean `active`, non-positive ids),
 * allowlist projection of unknown wire fields, and the pagination math in
 * `parsePage`. Offline; no network, no secrets.
 */
import { describe, expect, it } from "vitest";

import {
  AccountSchema,
  AccountsListInputSchema,
  CompanyGetInputSchema,
  CompanyProfileSchema,
  CustomerSchema,
  CustomersListInputSchema,
  DEFAULT_PAGE_SIZE,
  EntityIdInputSchema,
  ErrorEnvelopeSchema,
  InvoiceDetailSchema,
  InvoiceSchema,
  InvoicesListInputSchema,
  MAX_PAGE_SIZE,
  PaginationInputSchema,
  PaginationOutputSchema,
  ProfitAndLossInputSchema,
  ProfitAndLossOutputSchema,
  ProfitAndLossRowSchema,
  SupplierSchema,
  TaxTypeSchema,
  parsePage,
  projectProfitAndLossRows,
} from "../../src/index.js";

describe("pagination bounds", () => {
  it("pins the documented page-size constants", () => {
    // Sage hard cap: "A maximum of 100 results will be returned for list
    // methods, regardless of the parameter sent through."
    expect(MAX_PAGE_SIZE).toBe(100);
    // Matches the SDK's own DEFAULT_PAGE_SIZE (src/types/index.ts).
    expect(DEFAULT_PAGE_SIZE).toBe(100);
  });

  it("defaults top to 100 and skip to 0", () => {
    expect(PaginationInputSchema.parse({})).toEqual({ top: 100, skip: 0 });
    expect(PaginationInputSchema.parse({ top: 1 })).toEqual({ top: 1, skip: 0 });
  });

  it("accepts the inclusive bounds", () => {
    expect(PaginationInputSchema.parse({ top: 1, skip: 0 })).toEqual({ top: 1, skip: 0 });
    expect(PaginationInputSchema.parse({ top: 100, skip: 9_999 })).toEqual({
      top: 100,
      skip: 9_999,
    });
  });

  it("rejects out-of-bounds pagination", () => {
    expect(PaginationInputSchema.safeParse({ top: 0 }).success).toBe(false);
    expect(PaginationInputSchema.safeParse({ top: 101 }).success).toBe(false);
    expect(PaginationInputSchema.safeParse({ top: 1.5 }).success).toBe(false);
    expect(PaginationInputSchema.safeParse({ skip: -1 }).success).toBe(false);
    expect(PaginationInputSchema.safeParse({ skip: 0.5 }).success).toBe(false);
  });
});

describe("strict input schemas", () => {
  it("rejects raw OData/filter/select fields", () => {
    for (const schema of [
      AccountsListInputSchema,
      CustomersListInputSchema,
      InvoicesListInputSchema,
    ]) {
      expect(schema.safeParse({ filter: "Name eq 'Cash'" }).success).toBe(false);
      expect(schema.safeParse({ $filter: "Active eq true" }).success).toBe(false);
      expect(schema.safeParse({ select: "ID,Name" }).success).toBe(false);
      expect(schema.safeParse({ orderby: "Name asc" }).success).toBe(false);
    }
  });

  it("accepts only a boolean active filter where the resource supports it", () => {
    expect(CustomersListInputSchema.safeParse({ active: true }).success).toBe(true);
    expect(CustomersListInputSchema.safeParse({ active: "yes" }).success).toBe(false);
    expect(AccountsListInputSchema.safeParse({ active: false }).success).toBe(true);
    // Invoices have no Active field on the wire: the flag does not exist.
    expect(InvoicesListInputSchema.safeParse({ active: true }).success).toBe(false);
  });

  it("requires a positive integer id and rejects extras", () => {
    expect(EntityIdInputSchema.safeParse({ id: 1 }).success).toBe(true);
    expect(EntityIdInputSchema.safeParse({ id: 0 }).success).toBe(false);
    expect(EntityIdInputSchema.safeParse({ id: -5 }).success).toBe(false);
    expect(EntityIdInputSchema.safeParse({ id: 1.5 }).success).toBe(false);
    expect(EntityIdInputSchema.safeParse({}).success).toBe(false);
    expect(EntityIdInputSchema.safeParse({ id: 1, expand: "Lines" }).success).toBe(false);
  });

  it("rejects any argument on the no-parameter company tool", () => {
    expect(CompanyGetInputSchema.safeParse({}).success).toBe(true);
    expect(CompanyGetInputSchema.safeParse({ id: 1 }).success).toBe(false);
    expect(CompanyGetInputSchema.safeParse({ includeDetail: true }).success).toBe(false);
  });

  it("requires both report dates and rejects unknown report fields", () => {
    expect(
      ProfitAndLossInputSchema.safeParse({ fromDate: "2026-01-01", toDate: "2026-03-31" }).success,
    ).toBe(true);
    expect(ProfitAndLossInputSchema.safeParse({ fromDate: "2026-01-01" }).success).toBe(false);
    expect(ProfitAndLossInputSchema.safeParse({ toDate: "2026-03-31" }).success).toBe(false);
    expect(
      ProfitAndLossInputSchema.safeParse({
        fromDate: "2026-01-01",
        toDate: "2026-03-31",
        groupBy: "month",
      }).success,
    ).toBe(false);
    expect(
      ProfitAndLossInputSchema.safeParse({
        fromDate: "2026-01-01",
        toDate: "2026-03-31",
        usePurchases: true,
        comparative: false,
        budgetId: null,
      }).success,
    ).toBe(true);
  });
});

describe("output projections", () => {
  it("strips unknown wire fields and preserves nulls", () => {
    const account = AccountSchema.parse({
      ID: 1,
      Name: "Sales",
      Modified: null,
      Category: { ID: 2, Description: "nested" },
      Unexpected: "strip me",
    });
    expect(account).toEqual({ ID: 1, Name: "Sales", Modified: null });
    expect(Object.hasOwn(account, "Unexpected")).toBe(false);
    expect(Object.hasOwn(account, "Category")).toBe(false);
  });

  it("requires the fields the wire schema marks required", () => {
    expect(CustomerSchema.safeParse({ Name: "Acme" }).success).toBe(true);
    expect(CustomerSchema.safeParse({ ID: 1 }).success).toBe(false);
    expect(
      InvoiceSchema.safeParse({ Date: "2026-01-01", DueDate: "2026-02-01", CustomerId: 7 }).success,
    ).toBe(true);
    expect(InvoiceSchema.safeParse({ ID: 1, Date: "2026-01-01" }).success).toBe(false);
    expect(InvoiceDetailSchema.safeParse({ Date: "d", DueDate: "d", CustomerId: 1 }).success).toBe(
      true,
    );
  });

  it("keeps financial values verbatim (never rounds or reformats)", () => {
    const invoice = InvoiceSchema.parse({
      Date: "2026-01-15",
      DueDate: "2026-02-15",
      CustomerId: 1,
      Exclusive: 100.005,
      Tax: 15.005,
      Total: 115.01,
    });
    expect(invoice.Exclusive).toBe(100.005);
    expect(invoice.Tax).toBe(15.005);
    expect(invoice.Total).toBe(115.01);
  });

  it("projects company and tax-type profiles through allowlists", () => {
    const company = CompanyProfileSchema.parse({
      Name: "Acme",
      Bogus: 1,
      Status: "Active",
      CurrencyId: null,
    });
    expect(company).toEqual({ Name: "Acme", Status: "Active", CurrencyId: null });
    const taxType = TaxTypeSchema.parse({ ID: 1, Name: "VAT", Bogus: true });
    expect(taxType).toEqual({ ID: 1, Name: "VAT" });
    const supplier = SupplierSchema.parse({
      ID: 30,
      Name: "Fabrikam",
      Active: true,
      Nested: { ID: 1 },
    });
    expect(supplier).toEqual({ ID: 30, Name: "Fabrikam", Active: true });
  });

  it("projects profit-and-loss rows recursively and round-trips the output schema", () => {
    const output = projectProfitAndLossRows([
      {
        ID: 1,
        Description: "Revenue",
        Bogus: "strip",
        Children: [{ ID: 2, Description: "Sales", Children: [] }, "bad", 7],
      },
      { ID: 3, Description: "Cost of sales" },
    ]);
    expect(output.omittedChildren).toBe(2);
    expect(output.rows[0]?.Children).toHaveLength(1);
    expect(output.rows[0]?.Children?.[0]?.Children).toBeUndefined();
    expect(ProfitAndLossOutputSchema.parse(output)).toEqual(output);
    expect(ProfitAndLossRowSchema.parse(output.rows[0])).toEqual(output.rows[0]);
    expect(Object.hasOwn(output.rows[0] ?? {}, "Bogus")).toBe(false);
  });

  it("drops a non-array Children field and counts it", () => {
    const output = projectProfitAndLossRows([{ ID: 1, Children: "not-an-array" }]);
    expect(output.omittedChildren).toBe(1);
    expect(output.rows[0]).not.toHaveProperty("Children");
  });
});

describe("parsePage pagination math", () => {
  const itemSchema = { parse: (value: unknown) => value as { id: number } };

  it("derives hasMore/nextSkip from skip + returned vs total", () => {
    const page = parsePage(
      {
        TotalResults: 250,
        ReturnedResults: 100,
        Results: Array.from({ length: 100 }, (_, i) => ({ id: i })),
      },
      itemSchema,
      { top: 100, skip: 0 },
    );
    expect(page.pagination).toEqual({
      top: 100,
      skip: 0,
      returned: 100,
      totalResults: 250,
      hasMore: true,
      nextSkip: 100,
    });
  });

  it("reports the final page", () => {
    const page = parsePage(
      {
        TotalResults: 250,
        ReturnedResults: 50,
        Results: Array.from({ length: 50 }, (_, i) => ({ id: i })),
      },
      itemSchema,
      { top: 100, skip: 200 },
    );
    expect(page.pagination.hasMore).toBe(false);
    expect(page.pagination.nextSkip).toBeNull();
  });

  it("handles empty pages", () => {
    const page = parsePage({ TotalResults: 0, ReturnedResults: 0, Results: [] }, itemSchema, {
      top: 100,
      skip: 0,
    });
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

  it("propagates item-schema failures instead of dropping rows", () => {
    const strict = { parse: (value: unknown) => value };
    expect(() =>
      parsePage({ TotalResults: 1, ReturnedResults: 1, Results: [{}] }, strict, {
        top: 1,
        skip: 0,
      }),
    ).not.toThrow();
    const failing = {
      parse: (value: unknown): never => {
        throw new Error(`bad row: ${JSON.stringify(value)}`);
      },
    };
    expect(() =>
      parsePage({ TotalResults: 2, ReturnedResults: 2, Results: [{}, {}] }, failing, {
        top: 2,
        skip: 0,
      }),
    ).toThrow("bad row");
  });
});

describe("output envelope schemas", () => {
  it("validates a well-formed pagination block", () => {
    expect(
      PaginationOutputSchema.safeParse({
        top: 100,
        skip: 0,
        returned: 3,
        totalResults: 3,
        hasMore: false,
        nextSkip: null,
      }).success,
    ).toBe(true);
    expect(
      PaginationOutputSchema.safeParse({
        top: 101,
        skip: 0,
        returned: 0,
        totalResults: 0,
        hasMore: false,
        nextSkip: null,
      }).success,
    ).toBe(false);
    expect(
      PaginationOutputSchema.safeParse({
        top: 1,
        skip: 0,
        returned: -1,
        totalResults: 0,
        hasMore: false,
        nextSkip: null,
      }).success,
    ).toBe(false);
    expect(
      PaginationOutputSchema.safeParse({
        top: 1,
        skip: 0,
        returned: 0,
        totalResults: 0,
        hasMore: false,
        nextSkip: -5,
      }).success,
    ).toBe(false);
    expect(
      PaginationOutputSchema.safeParse({
        top: 1,
        skip: 0,
        returned: 0,
        totalResults: 0,
        hasMore: "no",
        nextSkip: null,
      }).success,
    ).toBe(false);
  });

  it("rejects malformed error envelopes", () => {
    expect(ErrorEnvelopeSchema.safeParse({ ok: false, error: { code: "NOT_FOUND" } }).success).toBe(
      false,
    );
    expect(
      ErrorEnvelopeSchema.safeParse({
        ok: false,
        error: { code: "NOT_FOUND", message: "gone", retryable: false },
      }).success,
    ).toBe(true);
  });
});
