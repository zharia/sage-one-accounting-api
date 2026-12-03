/**
 * Error thrown by capability code for client-side input problems
 * (e.g. an unsupported `select` field) before any upstream request is made.
 *
 * Mapped to `VALIDATION_ERROR` by {@link toMcpErrorPayload}; the message is
 * authored by this package and contains no upstream or credential data.
 *
 * @public
 */
export class CapabilityInputError extends Error {
  /**
   * @param message - Human-readable, safe validation message.
   */
  constructor(message: string) {
    super(message);
    this.name = "CapabilityInputError";
  }
}
