/**
 * Unit tests: canonical payload hashing (M009-S04, task 3).
 *
 * Proves the hash is deterministic across key order, tamper-evident,
 * and value-preserving: canonical JSON round-trips to the identical
 * value (numbers are never rounded or reformatted — repository hard
 * rule), so the hash covers exactly the bytes that would go on the
 * wire. Offline; no network; no secrets.
 */
import { describe, expect, it } from "vitest";

import { canonicalJson, hashPayload } from "../../src/mutations/hash.js";

describe("canonicalJson", () => {
  it("sorts object keys recursively, independent of insertion order", () => {
    const a = { b: 1, a: { d: 4, c: 3 } };
    const b = { a: { c: 3, d: 4 }, b: 1 };
    expect(canonicalJson(a)).toBe('{"a":{"c":3,"d":4},"b":1}');
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(hashPayload(a)).toBe(hashPayload(b));
  });

  it("preserves array order (order is meaningful on the wire)", () => {
    expect(canonicalJson([3, 1, 2])).toBe("[3,1,2]");
    expect(hashPayload([3, 1, 2])).not.toBe(hashPayload([1, 2, 3]));
  });

  it("round-trips every value shape without alteration", () => {
    const payload = {
      ID: 20,
      Name: "Contoso (Pty) Ltd",
      Email: "billing@contoso.test",
      Active: true,
      Balance: 1234.56,
      CreditLimit: 1e21,
      Empty: "",
      Nothing: null,
      List: [1, "two", false, { Nested: -0.5 }],
    };
    expect(JSON.parse(canonicalJson(payload))).toEqual(payload);
    // Numeric literals appear verbatim — never rounded or rescaled.
    expect(canonicalJson(payload)).toContain("1234.56");
    expect(canonicalJson(payload)).toContain("1e+21");
    expect(canonicalJson(payload)).toContain("-0.5");
  });

  it("omits undefined object properties and renders undefined array items as null", () => {
    expect(canonicalJson({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalJson([1, undefined, 2])).toBe("[1,null,2]");
    // Same shapes JSON.stringify produces, so the hash matches the wire.
    expect(canonicalJson({ a: undefined })).toBe(JSON.stringify({}));
    expect(canonicalJson([undefined])).toBe(JSON.stringify([undefined]));
  });

  it("serialises primitives exactly like JSON.stringify", () => {
    for (const value of ["text", "", true, false, 0, -0, 42.5, Number.MAX_SAFE_INTEGER]) {
      expect(canonicalJson(value)).toBe(JSON.stringify(value));
    }
    expect(canonicalJson(null)).toBe("null");
    expect(canonicalJson(Infinity)).toBe("null"); // JSON.stringify semantics
  });

  it("rejects non-JSON values (such payloads can never be sent)", () => {
    expect(() => canonicalJson({ n: 1n })).toThrow(TypeError);
    expect(() => canonicalJson(() => 1)).toThrow(TypeError);
    expect(() => canonicalJson(Symbol("x"))).toThrow(TypeError);
  });
});

describe("hashPayload", () => {
  it("is a deterministic 64-char lower-case hex digest", () => {
    const payload = { ID: 20, Name: "Contoso" };
    const first = hashPayload(payload);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(hashPayload({ Name: "Contoso", ID: 20 })).toBe(first);
    expect(hashPayload(payload)).toBe(first);
  });

  it("changes when any value changes (tamper evidence)", () => {
    const base = { ID: 20, Name: "Contoso", Active: true };
    expect(hashPayload({ ...base, Name: "Contoso Ltd" })).not.toBe(hashPayload(base));
    expect(hashPayload({ ...base, ID: 21 })).not.toBe(hashPayload(base));
    expect(hashPayload({ ...base, Active: false })).not.toBe(hashPayload(base));
    expect(hashPayload({ ...base, Extra: 1 })).not.toBe(hashPayload(base));
  });
});
