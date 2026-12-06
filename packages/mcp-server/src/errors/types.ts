/**
 * Stable error codes exposed by MCP tools and resources.
 *
 * Codes are part of the MCP server's contract: they stay stable across SDK
 * versions so clients can branch on `structuredContent.error.code` without
 * parsing messages. Messages are human-readable and are sanitised before
 * leaving the server (see {@link sanitizeErrorMessage}).
 *
 * The `OPERATION_*` and `OUTCOME_UNKNOWN` codes belong to the M009-S04
 * controlled-mutation workflow (`docs/mcp/mutations.md`); all of them are
 * `retryable: false` — a financial mutation is never retried
 * automatically.
 */
export const MCP_ERROR_CODES = [
  "VALIDATION_ERROR",
  "AUTHENTICATION_ERROR",
  "AUTHORIZATION_ERROR",
  "NOT_FOUND",
  "RATE_LIMITED",
  "UPSTREAM_ERROR",
  "TIMEOUT",
  "CANCELLED",
  "NOT_CONFIGURED",
  "OUTPUT_TOO_LARGE",
  "INTERNAL_ERROR",
  "OPERATION_NOT_FOUND",
  "OPERATION_EXPIRED",
  "OPERATION_CONFLICT",
  "OPERATION_INTEGRITY_ERROR",
  "OUTCOME_UNKNOWN",
] as const;

/** Stable error code for a read-only tool/resource failure. */
export type McpErrorCode = (typeof MCP_ERROR_CODES)[number];

/**
 * Error payload placed in `structuredContent.error` on failure results.
 *
 * All fields are optional except `code` and `message`; absent fields are
 * omitted entirely (never `null`) so the JSON shape stays predictable.
 */
export interface McpErrorPayload {
  readonly code: McpErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  /** Upstream request correlation id, when the SDK surfaced one. */
  readonly requestId?: string;
  /** Resource URI or logical resource name the failure relates to. */
  readonly resource?: string;
  /** Logical operation (tool name or resource read) the failure relates to. */
  readonly operation?: string;
  /** Upstream HTTP status, when known. */
  readonly status?: number;
  /** Seconds to wait before retrying, for rate limits. */
  readonly retryAfterSeconds?: number;
}

/**
 * Options for {@link toMcpErrorPayload}.
 *
 * @public
 */
export interface ToMcpErrorPayloadOptions {
  /** Logical operation (tool name or resource read) for context. */
  readonly operation?: string;
  /** Resource URI or logical resource name for context. */
  readonly resource?: string;
}
