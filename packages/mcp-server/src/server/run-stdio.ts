import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSageMcpServer } from "./create-server.js";

/**
 * Starts the MCP server over the stdio transport (M009-S01's only transport;
 * Streamable HTTP arrives in M009-S05 reusing {@link createSageMcpServer}).
 *
 * Lifecycle:
 * - `serveStdio` owns the transport. On stdin EOF it closes the connection
 *   and the process exits naturally (no keep-alive handles are held).
 * - SIGINT/SIGTERM are handled explicitly: the connection is closed and the
 *   process exits with code 0.
 *
 * stdout carries JSON-RPC only; diagnostics go to stderr.
 */
export function runStdioServer(): void {
  const handle = serveStdio(() => createSageMcpServer(), {
    onerror: (error: Error) => {
      console.error(`[sage-one-accounting-mcp] transport error: ${error.message}`);
    },
  });
  // Readiness marker on stderr (stdout is JSON-RPC only); also lets protocol
  // tests wait until signal handlers are installed before interrupting.
  console.error("[sage-one-accounting-mcp] serving MCP over stdio");

  const shutdown = (signal: NodeJS.Signals): void => {
    console.error(`[sage-one-accounting-mcp] received ${signal}; shutting down`);
    void handle
      .close()
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[sage-one-accounting-mcp] shutdown error: ${message}`);
      })
      .finally(() => {
        process.exit(0);
      });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
