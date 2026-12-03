/**
 * Audit event model and sinks for the MCP server (M009-S03).
 *
 * See `docs/mcp/security.md` ("Audit") for the event contract and the
 * redaction guarantees.
 */
export {
  UNRESOLVED_AUDIT_ID,
  type AuditCapabilityKind,
  type AuditEvent,
  type AuditOutcome,
  type AuditReason,
} from "./types.js";
export {
  createLoggerAuditSink,
  createStderrAuditSink,
  createStderrRedactingLogger,
  NOOP_AUDIT_SINK,
  type AuditSink,
} from "./sink.js";
