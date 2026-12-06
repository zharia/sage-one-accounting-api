import { sanitizeErrorMessage } from "@bytemoney/sage-one-accounting-api";

import { CapabilityInputError } from "./input-error.js";
import { NotConfiguredError } from "./not-configured.js";
import {
  OperationConflictError,
  OperationExpiredError,
  OperationIntegrityError,
  OperationNotFoundError,
  OutcomeUnknownError,
} from "./mutation.js";
import {
  AuthorizationDeniedError,
  ContextExpiredError,
  InvocationTimeoutError,
  OutputTooLargeError,
  RateLimitedError,
} from "./security.js";
import type { McpErrorPayload, ToMcpErrorPayloadOptions } from "./types.js";

/**
 * Bare `key=value` secret pairs the SDK's `sanitizeErrorMessage` does not
 * cover (its patterns only redact query-string forms such as
 * `?apikey=…`/`&token=…` plus `Basic`/`Bearer` headers). MCP-layer
 * hardening: redact these too before any message reaches a caller.
 */
const BARE_SECRET_PAIR_PATTERN =
  /\b(password|passwd|secret|apikey|api[_-]key|token|access[_-]token|client[_-]secret)=([^&\s"'<>]+)/gi;

/**
 * Sanitises a message for surfacing: the SDK's credential/header/URL
 * redaction plus bare secret-pair redaction (M009-S03).
 *
 * @param message - Raw message (may embed upstream request details).
 * @returns The redacted message.
 */
function sanitizeSurfaceMessage(message: string): string {
  return sanitizeErrorMessage(message).replace(BARE_SECRET_PAIR_PATTERN, "$1=[REDACTED]");
}

/**
 * Maps an unknown caught value to a stable {@link McpErrorPayload}.
 *
 * Contract:
 *
 * - SDK error classes map to the codes in {@link McpErrorPayload}'s `code`
 *   union (validation, auth, not-found, rate limit, timeout, upstream).
 * - {@link NotConfiguredError} maps to `NOT_CONFIGURED`; its message is
 *   authored by this package (environment variable names only).
 * - Response-projection failures (Zod parsing of an upstream payload)
 *   map to `UPSTREAM_ERROR` with a generic message.
 * - Every message passes through the SDK's {@link sanitizeErrorMessage}
 *   plus this package's bare `key=value` secret-pair redaction, so
 *   upstream status/method/path context is kept while credentials,
 *   tokens, Authorization headers and URLs with credentials are removed.
 * - Stack traces are never included.
 * - Unknown throwables become `INTERNAL_ERROR` with a generic message; the
 *   original message is not forwarded (it may embed request details).
 *
 * This function never throws.
 *
 * @param cause - The caught value (error instance, string, or other).
 * @param options - Operation/resource context to attach.
 * @returns A stable, sanitised error payload for `structuredContent.error`.
 * @public
 */
export function toMcpErrorPayload(
  cause: unknown,
  options: ToMcpErrorPayloadOptions = {},
): McpErrorPayload {
  const context = {
    ...(options.operation !== undefined ? { operation: options.operation } : {}),
    ...(options.resource !== undefined ? { resource: options.resource } : {}),
  };

  if (cause instanceof NotConfiguredError) {
    // Message authored here (environment variable names, no values).
    return {
      code: "NOT_CONFIGURED",
      retryable: false,
      message: cause.message,
      ...context,
    };
  }

  if (cause instanceof ContextExpiredError) {
    // Guard-raised; message authored here (no upstream data).
    return {
      code: "AUTHENTICATION_ERROR",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof AuthorizationDeniedError) {
    // Guard-raised; capability name + reason only (both non-secret).
    return {
      code: "AUTHORIZATION_ERROR",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof RateLimitedError) {
    // Server-side rate limiter; retryAfterSeconds is derived from the window.
    return {
      code: "RATE_LIMITED",
      retryable: true,
      message: sanitizeSurfaceMessage(cause.message),
      retryAfterSeconds: cause.retryAfterSeconds,
      ...context,
    };
  }

  if (cause instanceof InvocationTimeoutError) {
    // Server-side invocation bound (distinct from upstream SageTimeoutError).
    return {
      code: "TIMEOUT",
      retryable: true,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OutputTooLargeError) {
    // Server-side output bound; the oversized payload is never echoed.
    return {
      code: "OUTPUT_TOO_LARGE",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OperationNotFoundError) {
    // Operation id only (server UUID, non-secret); message authored here.
    return {
      code: "OPERATION_NOT_FOUND",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OperationExpiredError) {
    // State-machine denial; message authored here (no upstream data).
    return {
      code: "OPERATION_EXPIRED",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OperationConflictError) {
    // State/concurrency conflict; reason label + message authored here.
    return {
      code: "OPERATION_CONFLICT",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OperationIntegrityError) {
    // Hash mismatch on the stored payload; never echoes the payload.
    return {
      code: "OPERATION_INTEGRITY_ERROR",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (cause instanceof OutcomeUnknownError) {
    // Ambiguous upstream outcome: retryable stays false on purpose —
    // the operator must reconcile (operations.get / Sage), never replay.
    return {
      code: "OUTCOME_UNKNOWN",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (isCapabilityInputError(cause)) {
    // Client-side input problems raised by this package before any
    // upstream call: message is authored here and safe to forward.
    return {
      code: "VALIDATION_ERROR",
      retryable: false,
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
    };
  }

  if (isZodError(cause)) {
    // Response projection failed: the upstream payload did not match the
    // schema the SDK had already validated against. Generic message only.
    return {
      code: "UPSTREAM_ERROR",
      retryable: false,
      message: "The Sage response did not match the expected schema.",
      ...context,
    };
  }

  if (isSageError(cause)) {
    const base = {
      message: sanitizeSurfaceMessage(cause.message),
      ...context,
      ...readStatus(cause),
    };
    const name = cause.name;

    switch (name) {
      case "SageValidationError":
        return { code: "VALIDATION_ERROR", retryable: false, ...base };

      case "SageAuthenticationError":
        return { code: "AUTHENTICATION_ERROR", retryable: false, ...base };

      case "SageAuthorizationError":
        return { code: "AUTHORIZATION_ERROR", retryable: false, ...base };

      case "SageNotFoundError":
        return { code: "NOT_FOUND", retryable: false, ...base };

      case "SageRateLimitError": {
        const retryAfterSeconds = readRateLimitDelay(cause);
        return {
          code: "RATE_LIMITED",
          retryable: true,
          ...base,
          ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        };
      }

      case "SageTimeoutError":
        return { code: "TIMEOUT", retryable: true, ...base };

      case "SageApiError":
      case "SageConflictError":
      case "SageResponseError":
      case "SageNetworkError":
        return { code: "UPSTREAM_ERROR", retryable: true, ...base };

      case "SageConfigurationError":
      default:
        // Configuration and unknown SDK failures: generic message only.
        return {
          code: "INTERNAL_ERROR",
          retryable: false,
          ...context,
          message: "The request could not be completed.",
        };
    }
  }

  // Non-SDK throwables: never forward their message (may embed internals).
  return {
    code: "INTERNAL_ERROR",
    retryable: false,
    ...context,
    message: "The request could not be completed.",
  };
}

/**
 * True when `value` is a {@link CapabilityInputError} (duck-typed on the
 * stable `name` so duplicate module copies still match).
 *
 * @param value - Value to check.
 * @internal
 */
function isCapabilityInputError(value: unknown): value is Error {
  return (
    value instanceof Error &&
    (value.name === "CapabilityInputError" || value instanceof CapabilityInputError)
  );
}

/**
 * True when `value` is a Zod parsing failure (duck-typed on `name` plus
 * the `issues` array so duplicate module copies still match).
 *
 * @param value - Value to check.
 * @internal
 */
function isZodError(value: unknown): value is Error {
  if (!(value instanceof Error) || value.name !== "ZodError") {
    return false;
  }
  return Array.isArray((value as { issues?: unknown }).issues);
}

/**
 * True when `value` is an SDK error instance.
 *
 * Uses duck typing on `name` plus the SDK base-error shape so the check keeps
 * working when the error classes are loaded from a different module copy.
 *
 * @param value - Value to check.
 * @internal
 */
function isSageError(value: unknown): value is Error {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as { name?: unknown; message?: unknown };
  return (
    typeof candidate.name === "string" &&
    candidate.name.startsWith("Sage") &&
    typeof candidate.message === "string"
  );
}

/**
 * Reads the upstream HTTP status from an SDK error when present.
 *
 * @param error - The SDK error instance.
 * @returns A `status` field for the payload, or an empty object.
 * @internal
 */
function readStatus(error: unknown): { status?: number } {
  if (typeof error !== "object" || error === null) {
    return {};
  }
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && Number.isFinite(status) ? { status } : {};
}

/**
 * Reads `retryAfterSeconds` from a rate-limit error when present.
 *
 * @param error - The rate-limit error instance.
 * @internal
 */
function readRateLimitDelay(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const delay = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof delay === "number" && Number.isFinite(delay) && delay >= 0 ? delay : undefined;
}
