/**
 * Unit test: error mapping contract (M009-S02).
 *
 * Pins `toMcpErrorPayload` for every SDK error class, the two package
 * error classes, Zod projection failures and unknown throwables, and keeps
 * the `ErrorEnvelopeSchema` in lockstep with `MCP_ERROR_CODES`. Offline;
 * no network, no secrets.
 */
import { describe, expect, it } from "vitest";
import {
  SageApiError,
  SageAuthenticationError,
  SageAuthorizationError,
  SageConflictError,
  SageConfigurationError,
  SageNetworkError,
  SageNotFoundError,
  SageRateLimitError,
  SageResponseError,
  SageTimeoutError,
  SageValidationError,
} from "@bytemoney/sage-one-accounting-api";
import { z } from "zod";

import {
  CapabilityInputError,
  ErrorEnvelopeSchema,
  MCP_ERROR_CODES,
  NotConfiguredError,
  NOT_CONFIGURED_MESSAGE,
  toMcpErrorPayload,
  type McpErrorCode,
} from "../../src/index.js";

const VALIDATION_ISSUE = { path: "Name", expected: "string", message: "required" } as const;

interface Cases {
  readonly cause: unknown;
  readonly code: McpErrorCode;
  readonly retryable: boolean;
}

function sdkErrorCases(): Cases[] {
  return [
    {
      cause: new SageValidationError("bad payload", {
        resource: "Account",
        operation: "Get",
        issues: [VALIDATION_ISSUE],
      }),
      code: "VALIDATION_ERROR",
      retryable: false,
    },
    { cause: new SageAuthenticationError("401"), code: "AUTHENTICATION_ERROR", retryable: false },
    { cause: new SageAuthorizationError("403"), code: "AUTHORIZATION_ERROR", retryable: false },
    {
      cause: new SageNotFoundError("404", { responseBody: null }),
      code: "NOT_FOUND",
      retryable: false,
    },
    {
      cause: new SageRateLimitError("429", { responseBody: null, retryAfterSeconds: 15 }),
      code: "RATE_LIMITED",
      retryable: true,
    },
    { cause: new SageTimeoutError("deadline"), code: "TIMEOUT", retryable: true },
    {
      cause: new SageApiError("500", { status: 500, responseBody: null }),
      code: "UPSTREAM_ERROR",
      retryable: true,
    },
    {
      cause: new SageConflictError("409", { responseBody: null }),
      code: "UPSTREAM_ERROR",
      retryable: true,
    },
    {
      cause: new SageResponseError("bad json", { status: 502, rawBody: "<html>" }),
      code: "UPSTREAM_ERROR",
      retryable: true,
    },
    { cause: new SageNetworkError("econnreset"), code: "UPSTREAM_ERROR", retryable: true },
    {
      cause: new SageConfigurationError("missing field"),
      code: "INTERNAL_ERROR",
      retryable: false,
    },
  ];
}

describe("toMcpErrorPayload", () => {
  it("maps every SDK error class onto its stable code", () => {
    for (const { cause, code, retryable } of sdkErrorCases()) {
      const payload = toMcpErrorPayload(cause, { operation: "accounts.get" });
      expect(payload.code, (cause as Error).name).toBe(code);
      expect(payload.retryable, (cause as Error).name).toBe(retryable);
      expect(payload.operation).toBe("accounts.get");
      expect(payload.message).not.toMatch(/at .*\(.*:\d+:\d+\)/);
    }
  });

  it("keeps rate-limit delay and status when the SDK surfaced them", () => {
    const payload = toMcpErrorPayload(
      new SageRateLimitError("429", { responseBody: null, retryAfterSeconds: 42 }),
      { operation: "accounts.list" },
    );
    expect(payload.code).toBe("RATE_LIMITED");
    expect(payload.retryable).toBe(true);
    expect(payload.retryAfterSeconds).toBe(42);
    expect(payload.status).toBe(429);
  });

  it("omits status when the SDK error carries none", () => {
    const payload = toMcpErrorPayload(new SageNetworkError("econnreset"));
    expect(payload).not.toHaveProperty("status");
    expect(payload).not.toHaveProperty("operation");
    expect(payload).not.toHaveProperty("resource");
  });

  it("maps NotConfiguredError verbatim (env names only)", () => {
    const payload = toMcpErrorPayload(new NotConfiguredError(NOT_CONFIGURED_MESSAGE), {
      resource: "sage-one://company/current",
    });
    expect(payload.code).toBe("NOT_CONFIGURED");
    expect(payload.retryable).toBe(false);
    expect(payload.message).toBe(NOT_CONFIGURED_MESSAGE);
    expect(payload.resource).toBe("sage-one://company/current");
    expect(payload).not.toHaveProperty("operation");
  });

  it("maps CapabilityInputError to VALIDATION_ERROR", () => {
    const payload = toMcpErrorPayload(new CapabilityInputError("unsupported field: select"));
    expect(payload.code).toBe("VALIDATION_ERROR");
    expect(payload.retryable).toBe(false);
    expect(payload.message).toBe("unsupported field: select");
  });

  it("maps Zod projection failures to a generic UPSTREAM_ERROR", () => {
    let zodError: unknown;
    try {
      z.object({ ID: z.number() }).parse({ ID: "nope" });
    } catch (error) {
      zodError = error;
    }
    const payload = toMcpErrorPayload(zodError, { operation: "accounts.get" });
    expect(payload.code).toBe("UPSTREAM_ERROR");
    expect(payload.retryable).toBe(false);
    expect(payload.message).toBe("The Sage response did not match the expected schema.");
    expect(payload.message).not.toContain("ID");
  });

  it("maps unknown throwables to INTERNAL_ERROR without forwarding messages", () => {
    for (const cause of [
      new Error("secret detail Authorization: Bearer abc123"),
      "string failure",
      { odd: "object" },
      null,
      undefined,
      42,
    ]) {
      const payload = toMcpErrorPayload(cause);
      expect(payload.code).toBe("INTERNAL_ERROR");
      expect(payload.retryable).toBe(false);
      expect(payload.message).toBe("The request could not be completed.");
      expect(payload.message).not.toContain("abc123");
      expect(payload.message).not.toContain("string failure");
    }
  });

  it("sanitises secrets out of SDK messages", () => {
    const payload = toMcpErrorPayload(
      new SageApiError("boom Authorization: Bearer top-secret", {
        status: 500,
        responseBody: null,
      }),
    );
    expect(payload.code).toBe("UPSTREAM_ERROR");
    expect(payload.message).not.toContain("top-secret");
    expect(payload.message).toContain("[REDACTED]");
  });

  it("duck-types SDK errors by name so duplicate module copies still map", () => {
    const impostor = Object.assign(new Error("404"), { name: "SageNotFoundError" });
    const payload = toMcpErrorPayload(impostor);
    expect(payload.code).toBe("NOT_FOUND");
  });
});

describe("error envelope schema", () => {
  it("accepts a payload for every published code", () => {
    for (const code of MCP_ERROR_CODES) {
      const payload = toMcpErrorPayload(new NotConfiguredError(NOT_CONFIGURED_MESSAGE));
      const parsed = ErrorEnvelopeSchema.safeParse({
        ok: false,
        error: { ...payload, code },
      });
      expect(parsed.success, code).toBe(true);
    }
  });

  it("rejects codes outside the published list", () => {
    const parsed = ErrorEnvelopeSchema.safeParse({
      ok: false,
      error: { code: "MADE_UP_CODE", message: "x", retryable: false },
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects a success-shaped envelope (ok must be literal false)", () => {
    const parsed = ErrorEnvelopeSchema.safeParse({ ok: true, error: { code: "NOT_FOUND" } });
    expect(parsed.success).toBe(false);
  });
});
