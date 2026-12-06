/**
 * Security and request-limit errors raised by the capability guard
 * (M009-S03, tasks 6–7).
 *
 * Messages are authored in this package from capability names and rules
 * only — never from upstream payloads, credentials or stacks — so they
 * are safe to surface verbatim through `toMcpErrorPayload`.
 */

/**
 * Raised when a capability executes after its security context expired.
 *
 * Mapped to the stable `AUTHENTICATION_ERROR` code (the context, not the
 * upstream API, rejected the request).
 *
 * @public
 */
export class ContextExpiredError extends Error {
  /**
   * @param message - Safe message; defaults to a generic description.
   */
  constructor(message = "The security context has expired.") {
    super(message);
    this.name = "ContextExpiredError";
  }
}

/** Why {@link AuthorizationDeniedError} denied execution. @public */
export type AuthorizationDenialReason =
  "unknown_capability" | "scope_not_granted" | "company_binding" | "operation_binding";

/**
 * Raised when the trusted context does not permit the capability or the
 * bound company.
 *
 * Mapped to the stable `AUTHORIZATION_ERROR` code.
 *
 * @public
 */
export class AuthorizationDeniedError extends Error {
  /**
   * @param capability - Tool name or resource URI that was denied.
   * @param reason - Machine-readable denial reason (non-secret).
   */
  constructor(
    readonly capability: string,
    readonly reason: AuthorizationDenialReason,
  ) {
    super(`Access denied for capability "${capability}" (${reason}).`);
    this.name = "AuthorizationDeniedError";
  }
}

/**
 * Raised when the server-side request-rate limit is exceeded.
 *
 * Mapped to the stable, retryable `RATE_LIMITED` code with
 * `retryAfterSeconds`.
 *
 * @public
 */
export class RateLimitedError extends Error {
  /**
   * @param retryAfterSeconds - Whole seconds until the oldest window entry expires.
   */
  constructor(readonly retryAfterSeconds: number) {
    super("Too many requests; the rate limit was exceeded. Retry later.");
    this.name = "RateLimitedError";
  }
}

/**
 * Raised when a capability invocation exceeds the server-side timeout.
 *
 * Mapped to the stable, retryable `TIMEOUT` code. Distinct from the
 * SDK's upstream `SageTimeoutError`: this one bounds the whole MCP
 * invocation.
 *
 * @public
 */
export class InvocationTimeoutError extends Error {
  /**
   * @param timeoutMs - The configured timeout that was exceeded.
   */
  constructor(readonly timeoutMs: number) {
    super("The operation timed out before completing.");
    this.name = "InvocationTimeoutError";
  }
}

/**
 * Raised when a tool's serialised output exceeds the server-side output
 * bound.
 *
 * Mapped to the stable `OUTPUT_TOO_LARGE` code; no fragment of the
 * oversized payload is included.
 *
 * @public
 */
export class OutputTooLargeError extends Error {
  /**
   * @param maxOutputBytes - The configured output bound that was exceeded.
   */
  constructor(readonly maxOutputBytes: number) {
    super("The response exceeded the configured output size limit.");
    this.name = "OutputTooLargeError";
  }
}
