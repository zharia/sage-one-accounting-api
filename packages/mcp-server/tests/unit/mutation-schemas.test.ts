/**
 * Unit tests: mutation input schemas (M009-S04, task 1).
 *
 * Proves `CustomerUpdateInputSchema` stays a strict subset of the SDK's
 * own `CustomerSaveRequestSchema` (compile-time), that `ID` is required
 * and positive (this capability never creates), that unknown fields —
 * money, tax, system fields, smuggled security arguments — are rejected
 * or stripped before a handler can run, and that the commit input
 * accepts nothing but a server-issued operation id. Offline; no
 * network; no secrets.
 */
import { describe, expect, it } from "vitest";
import type { CustomerSaveRequest } from "@bytemoney/sage-one-accounting-api";

import { CUSTOMER_UPDATE_DEFINITION } from "../../src/mutations/customer-update.js";
import { CapabilityInputError } from "../../src/errors/input-error.js";
import {
  CustomerUpdateInputSchema,
  OperationIdInputSchema,
  type CustomerUpdateInput,
} from "../../src/schemas/index.js";

/**
 * Compile-time proof: every `CustomerUpdateInput` is a valid
 * `CustomerSaveRequest` — the pick can never invent a field or type the
 * SDK's request schema does not already accept.
 */
type AssertSubsetOfSaveRequest = CustomerUpdateInput extends CustomerSaveRequest ? true : never;
const SUBSET_PROOF: AssertSubsetOfSaveRequest = true;

describe("CustomerUpdateInputSchema", () => {
  it("is a compile-time subset of the SDK CustomerSaveRequest", () => {
    expect(SUBSET_PROOF).toBe(true);
  });

  it("accepts a minimal update (ID plus one changed field)", () => {
    const parsed = CustomerUpdateInputSchema.safeParse({ ID: 20, Name: "New name" });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toEqual({ ID: 20, Name: "New name" });
  });

  it("requires ID and rejects absent/non-positive/non-integer ids", () => {
    expect(CustomerUpdateInputSchema.safeParse({ Name: "x" }).success).toBe(false);
    expect(CustomerUpdateInputSchema.safeParse({ ID: 0, Name: "x" }).success).toBe(false);
    expect(CustomerUpdateInputSchema.safeParse({ ID: -5, Name: "x" }).success).toBe(false);
    expect(CustomerUpdateInputSchema.safeParse({ ID: 1.5, Name: "x" }).success).toBe(false);
  });

  it("rejects unknown fields instead of forwarding them (no smuggling)", () => {
    const parsed = CustomerUpdateInputSchema.safeParse({
      ID: 20,
      Name: "x",
      // Money/tax/system fields and forged security arguments must never
      // reach the stored payload (let alone the wire).
      CreditLimit: 9_999,
      Balance: 1,
      TaxReference: "4123456789",
      DefaultTaxTypeId: 3,
      scopes: ["write"],
      companyId: 999,
      operationId: "forged",
      confirm: true,
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    // Zod reports the offending keys on the root object (path []).
    const report = parsed.error.issues
      .map((issue) => ("keys" in issue ? issue.keys.join(",") : issue.message))
      .join(";");
    expect(report).toContain("CreditLimit");
    expect(report).toContain("scopes");
    expect(report).toContain("companyId");
  });

  it("publishes only identity, contact and address wire fields", () => {
    const keys = Object.keys(CustomerUpdateInputSchema.shape);
    expect(keys.sort()).toEqual(
      [
        "ID",
        "Name",
        "ContactName",
        "Telephone",
        "Fax",
        "Mobile",
        "Email",
        "WebAddress",
        "Active",
        "PostalAddress01",
        "PostalAddress02",
        "PostalAddress03",
        "PostalAddress04",
        "PostalAddress05",
        "DeliveryAddress01",
        "DeliveryAddress02",
        "DeliveryAddress03",
        "DeliveryAddress04",
        "DeliveryAddress05",
      ].sort(),
    );
    for (const forbidden of [
      "CreditLimit",
      "Balance",
      "TaxReference",
      "DefaultTaxTypeId",
      "SubjectToDRCVat",
      "IsObfuscated",
      "Created",
      "Modified",
      "HasActivity",
      "Category",
      "SalesRepresentativeId",
    ]) {
      expect(keys, forbidden).not.toContain(forbidden);
    }
  });
});

describe("CUSTOMER_UPDATE_DEFINITION.parsePayload", () => {
  it("rejects ID alone — the customer name is required by the SDK request schema", () => {
    // `Name` is required in the SDK's own `CustomerSaveRequestSchema`,
    // so an ID-only payload can never parse (and therefore never reach
    // the at-least-one-field guard or the wire).
    expect(() => CUSTOMER_UPDATE_DEFINITION.parsePayload({ ID: 20 })).toThrow(CapabilityInputError);
    expect(() => CUSTOMER_UPDATE_DEFINITION.parsePayload({ ID: 20 })).toThrow(/Name/);
  });

  it("rejects invalid payloads with a field-path message (no payload echo)", () => {
    try {
      CUSTOMER_UPDATE_DEFINITION.parsePayload({ ID: "twenty", Name: 5 });
      expect.unreachable("parsePayload must throw");
    } catch (cause) {
      expect(cause).toBeInstanceOf(CapabilityInputError);
      expect((cause as Error).message).toContain("ID");
      // Never echoes the hostile values themselves.
      expect((cause as Error).message).not.toContain("twenty");
    }
  });

  it("returns the validated payload for a valid update", () => {
    const payload = CUSTOMER_UPDATE_DEFINITION.parsePayload({
      ID: 7,
      Name: "Acme",
      Email: "a@b.test",
    });
    expect(payload).toEqual({ ID: 7, Name: "Acme", Email: "a@b.test" });
  });

  it("maps the payload to the wire body verbatim (identity mapping)", () => {
    const payload = CUSTOMER_UPDATE_DEFINITION.parsePayload({
      ID: 7,
      Name: "  spaced  ",
      PostalAddress01: "1 Long St",
      Active: false,
    });
    expect(CUSTOMER_UPDATE_DEFINITION.buildWirePayload(payload)).toEqual(payload);
  });
});

describe("OperationIdInputSchema", () => {
  const validId = "3f1a5b8e-1111-4222-8333-444455556666";

  it("accepts exactly one server-issued UUID", () => {
    expect(OperationIdInputSchema.safeParse({ operationId: validId }).success).toBe(true);
  });

  it("rejects malformed ids", () => {
    expect(OperationIdInputSchema.safeParse({ operationId: "not-a-uuid" }).success).toBe(false);
    expect(OperationIdInputSchema.safeParse({ operationId: "" }).success).toBe(false);
    // v1-style (not server-issued v4).
    expect(
      OperationIdInputSchema.safeParse({ operationId: "3f1a5b8e-1111-1222-8333-444455556666" })
        .success,
    ).toBe(false);
  });

  it("is strict: extra commit arguments are rejected before any handler", () => {
    const forged = OperationIdInputSchema.safeParse({
      operationId: validId,
      Name: "Substituted payload",
      scopes: ["write"],
      companyId: 999,
    });
    expect(forged.success).toBe(false);
  });
});
