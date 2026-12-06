/**
 * Audit sinks (M009-S03, task 5).
 *
 * Every event flows through the SDK's {@link RedactingLogger} pattern
 * (`src/logging/index.ts` in the root package): sensitive keys
 * (`password`, `token`, `authorization`, `cookie`, `api_key`, …) and
 * credential-shaped values (`Basic …`, `Bearer …`, `?apikey=…`) are
 * redacted **before** any delegate logger sees them. The audit event
 * schema itself contains no payload field, so redaction here is
 * defence in depth, not the only control.
 *
 * `stdout` carries JSON-RPC only (stdio hygiene), so the production sink
 * writes single-line JSON to **stderr**.
 */

import { RedactingLogger, type SageLogger } from "@bytemoney/sage-one-accounting-api";

import type { AuditEvent } from "./types.js";

/**
 * Destination for audit events.
 *
 * @public
 */
export interface AuditSink {
  /** Records one event; implementations must never throw. */
  record(event: AuditEvent): void;
}

/**
 * Sink that discards events (default for {@link createSageMcpServer}
 * when no sink is supplied — production wiring in `run-stdio.ts` installs
 * the stderr sink).
 *
 * @public
 */
export const NOOP_AUDIT_SINK: AuditSink = Object.freeze({
  record(): void {
    /* discard */
  },
});

/**
 * Wraps a {@link SageLogger} as an audit sink.
 *
 * The logger should itself be a `RedactingLogger` (the production sink
 * builds one); events are emitted as `mcp.audit` messages with the event
 * under the `audit` key.
 *
 * @param logger - Logger to emit through.
 * @returns The sink.
 * @public
 */
export function createLoggerAuditSink(logger: SageLogger): AuditSink {
  return {
    record(event: AuditEvent): void {
      logger.info("mcp.audit", { audit: event });
    },
  };
}

/**
 * Builds a stderr JSON-line {@link SageLogger} wrapped in the SDK's
 * `RedactingLogger` (level `info`).
 *
 * @returns The redacting stderr logger.
 * @public
 */
export function createStderrRedactingLogger(): SageLogger {
  const write =
    (level: "debug" | "info" | "warn" | "error") =>
    (message: string, context?: Record<string, unknown>): void => {
      const line = JSON.stringify({
        level,
        time: new Date().toISOString(),
        msg: message,
        ...(context ?? {}),
      });
      console.error(line);
    };
  return new RedactingLogger(
    {
      debug: write("debug"),
      info: write("info"),
      warn: write("warn"),
      error: write("error"),
    },
    "info",
  );
}

/**
 * Production audit sink: single-line JSON on stderr, fully redacted.
 *
 * @returns The sink used by `run-stdio.ts`.
 * @public
 */
export function createStderrAuditSink(): AuditSink {
  return createLoggerAuditSink(createStderrRedactingLogger());
}
