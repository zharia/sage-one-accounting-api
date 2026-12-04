/**
 * Canonical payload hashing for prepared operations (M009-S04, task 3).
 *
 * Guarantees:
 *
 * - **Deterministic** — object keys are sorted recursively, so the same
 *   payload hashes identically regardless of property insertion order.
 * - **Wire-faithful** — numbers, strings, booleans, `null`, arrays and
 *   `undefined` are serialised exactly as `JSON.stringify` would when the
 *   SDK sends the body (shortest round-trip number form; non-finite
 *   numbers become `null`, matching the wire). Hashing therefore never
 *   reformats, rounds or otherwise alters a value — the hash covers the
 *   bytes that would actually be sent.
 * - **Tamper-evident** — the commit handler recomputes the hash over the
 *   stored payload and refuses the commit on mismatch
 *   (`OPERATION_INTEGRITY_ERROR`).
 */

import { createHash } from "node:crypto";

/**
 * Serialises `value` to canonical JSON: object keys sorted ascending
 * (UTF-16 code-unit order), array order preserved, `undefined` object
 * properties omitted and `undefined` array items rendered as `null` —
 * exactly the shapes `JSON.stringify` produces, just key-ordered.
 *
 * @param value - Value to serialise (typically the validated payload).
 * @returns The canonical JSON string.
 * @throws {TypeError} When `value` contains a non-JSON value (bigint,
 * function, symbol) — such payloads can never be sent to Sage either.
 * @public
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
    case "boolean":
      return JSON.stringify(value);
    case "number":
      // JSON.stringify(Infinity/-Infinity/NaN) === "null"; matching it
      // keeps the hash identical to the bytes the SDK would transmit.
      return JSON.stringify(value);
    case "undefined":
      return "null";
    case "bigint":
    case "function":
    case "symbol":
      throw new TypeError("value is not JSON-serialisable");
    default:
      break;
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalJson(item === undefined ? null : item));
    return `[${items.join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  const entries = keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${entries.join(",")}}`;
}

/**
 * SHA-256 (hex) of the canonical JSON form of `payload`.
 *
 * @param payload - The validated operation payload.
 * @returns Lower-case hex digest (64 characters).
 * @public
 */
export function hashPayload(payload: unknown): string {
  return createHash("sha256").update(canonicalJson(payload), "utf8").digest("hex");
}
