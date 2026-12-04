/**
 * Error handling for read-only MCP capabilities.
 *
 * Tool and resource handlers never throw across the MCP SDK boundary: they
 * convert failures to stable {@link McpErrorPayload} codes with sanitised
 * messages (no credentials, tokens, Authorization headers or stacks).
 */
export type { McpErrorCode, McpErrorPayload, ToMcpErrorPayloadOptions } from "./types.js";
export { MCP_ERROR_CODES } from "./types.js";
export { CapabilityInputError } from "./input-error.js";
export { NotConfiguredError, NOT_CONFIGURED_MESSAGE } from "./not-configured.js";
export {
  AuthorizationDeniedError,
  ContextExpiredError,
  InvocationTimeoutError,
  OutputTooLargeError,
  RateLimitedError,
  type AuthorizationDenialReason,
} from "./security.js";
export {
  OperationConflictError,
  OperationExpiredError,
  OperationIntegrityError,
  OperationNotFoundError,
  OutcomeUnknownError,
  type OperationConflictReason,
} from "./mutation.js";
export { toMcpErrorPayload } from "./sage-error.js";
