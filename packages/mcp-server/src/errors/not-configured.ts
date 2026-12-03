/**
 * Error thrown by capability code when the MCP server was started without
 * a configured Sage client (missing/incomplete `SAGE_*` environment).
 *
 * Mapped to the stable `NOT_CONFIGURED` code by `toMcpErrorPayload`. The
 * message names the environment variables only — never their values — so
 * it is safe to surface verbatim.
 *
 * @public
 */
export class NotConfiguredError extends Error {
  /**
   * @param message - Safe, human-readable configuration message.
   */
  constructor(message: string) {
    super(message);
    this.name = "NotConfiguredError";
  }
}

/**
 * The message surfaced for {@link NotConfiguredError}.
 *
 * Environment variable names only; no values, hosts or identifiers.
 */
export const NOT_CONFIGURED_MESSAGE =
  "Sage One client is not configured. Set SAGE_COMPANY_ID and SAGE_API_KEY " +
  "(or SAGE_USERNAME and SAGE_PASSWORD), then restart the server.";
