import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createSageOneClientFromEnv } from "./client-from-env.js";
import { createSageMcpServer } from "./create-server.js";

/**
 * Starts the MCP server over the stdio transport (M009-S01's only transport;
 * Streamable HTTP arrives in M009-S05 reusing {@link createSageMcpServer}).
 *
 * Lifecycle:
 * - The read-only Sage client is resolved once from the environment
 *   (`SAGE_COMPANY_ID` + `SAGE_API_KEY` or `SAGE_USERNAME`/`SAGE_PASSWORD`,
 *   optional `SAGE_BASE_URL`; names only — values are never logged). Without
 *   it, every capability answers with the stable `NOT_CONFIGURED` error.
 * - `serveStdio` owns the transport. On stdin EOF it closes the connection
 *   and the process exits naturally (no keep-alive handles are held).
 * - SIGINT/SIGTERM are handled explicitly: in-flight reads are abandoned,
 *   the client is shut down, the connection is closed and the process
 *   exits with code 0.
 *
 * stdout carries JSON-RPC only; diagnostics go to stderr.
 */
export function runStdioServer(): void {
  const { client, problems } = createSageOneClientFromEnv();
  for (const problem of problems) {
    // Environment variable names and rules only — never values.
    console.error(`[sage-one-accounting-mcp] configuration: ${problem}`);
  }
  if (client === undefined) {
    console.error(
      "[sage-one-accounting-mcp] no Sage client configured; capabilities return NOT_CONFIGURED",
    );
  }

  const handle = serveStdio(() => createSageMcpServer({ client }), {
    onerror: (error: Error) => {
      console.error(`[sage-one-accounting-mcp] transport error: ${error.message}`);
    },
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    console.error(`[sage-one-accounting-mcp] received ${signal}; shutting down`);
    const clientShutdown = client === undefined ? Promise.resolve() : client.shutdown();
    void clientShutdown
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[sage-one-accounting-mcp] client shutdown error: ${message}`);
      })
      .then(() => handle.close())
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error(`[sage-one-accounting-mcp] shutdown error: ${message}`);
      })
      .finally(() => {
        process.exit(0);
      });
  };

  // Handlers must be installed before the readiness marker: the marker is
  // the signal protocol tests use to decide it is safe to send SIGINT, so
  // printing it first would race the default signal disposition.
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Readiness marker on stderr (stdout is JSON-RPC only); also lets protocol
  // tests wait until signal handlers are installed before interrupting.
  console.error("[sage-one-accounting-mcp] serving MCP over stdio");
}
