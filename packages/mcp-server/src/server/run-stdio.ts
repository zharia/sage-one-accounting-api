import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createStderrAuditSink } from "../audit/index.js";
import { createSageOneClientFromEnv } from "./client-from-env.js";
import { createSageMcpServer } from "./create-server.js";
import { createLocalSecurityContext } from "../security/from-env.js";

/**
 * Starts the MCP server over the stdio transport (M009-S01's only transport;
 * Streamable HTTP arrives in M009-S05 reusing {@link createSageMcpServer}).
 *
 * Lifecycle (M009-S03 ordering — trusted context **before** client
 * construction):
 * 1. The trusted security context is resolved first from the environment
 *    (`SAGE_COMPANY_ID` + optional `SAGE_MCP_*`; names only — values are
 *    never logged). Without it every capability is denied with the stable
 *    `NOT_CONFIGURED` error (fail closed).
 * 2. The read-only Sage client is resolved next from the environment
 *    (`SAGE_COMPANY_ID` + `SAGE_API_KEY` or `SAGE_USERNAME`/`SAGE_PASSWORD`,
 *    optional `SAGE_BASE_URL`). Without it capabilities also answer
 *    `NOT_CONFIGURED`. The capability guard re-checks that the client's
 *    bound company matches the trusted context on every call.
 * 3. `serveStdio` owns the transport. On stdin EOF it closes the
 *    connection and the process exits naturally (no keep-alive handles
 *    are held).
 * 4. SIGINT/SIGTERM are handled explicitly: in-flight reads are abandoned,
 *    the client is shut down, the connection is closed and the process
 *    exits with code 0.
 *
 * stdout carries JSON-RPC only; configuration diagnostics and redacted
 * audit events (`mcp.audit`, single-line JSON) go to stderr.
 */
export function runStdioServer(): void {
  // 1. Trusted context first: identity/company authorization must exist
  //    before any SDK client is constructed (M009 §8).
  const securityResult = createLocalSecurityContext();
  for (const problem of securityResult.problems) {
    // Environment variable names and rules only — never values.
    console.error(`[sage-one-accounting-mcp] security: ${problem}`);
  }
  if (securityResult.context === undefined) {
    console.error(
      "[sage-one-accounting-mcp] no trusted security context resolved; capabilities deny with NOT_CONFIGURED",
    );
  }

  // 2. Then the read-only client (credentials stay server-side).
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

  const security = securityResult.context;
  const audit = createStderrAuditSink();
  const handle = serveStdio(
    () =>
      createSageMcpServer({
        client,
        // The real SDK client satisfies both interfaces: read-only slice
        // for previews/verification, mutation slice (`customers.save`)
        // for the single controlled commit (M009-S04).
        ...(client !== undefined ? { mutations: client } : {}),
        ...(security !== undefined ? { security } : {}),
        audit,
      }),
    {
      onerror: (error: Error) => {
        console.error(`[sage-one-accounting-mcp] transport error: ${error.message}`);
      },
    },
  );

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
