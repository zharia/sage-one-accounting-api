import { McpServer } from "@modelcontextprotocol/server";
import { registerCapabilities } from "./register-capabilities.js";

/** MCP `serverInfo.name` advertised during the initialize handshake. */
export const MCP_SERVER_NAME = "sage-one-accounting-mcp";

/**
 * MCP `serverInfo.version` advertised during the initialize handshake.
 * Keep in sync with `package.json` `version` (both are bumped together).
 */
export const MCP_SERVER_VERSION = "0.1.0";

/** Construction options for {@link createSageMcpServer}. */
export interface SageMcpServerOptions {
  /** Overrides {@link MCP_SERVER_NAME}; primarily for tests. */
  readonly name?: string;
  /** Overrides {@link MCP_SERVER_VERSION}; primarily for tests. */
  readonly version?: string;
}

/**
 * Builds a configured, not-yet-connected {@link McpServer}.
 *
 * This is the single server-construction path for every transport (stdio now,
 * Streamable HTTP later — ADR-019): capability registration happens here and
 * nowhere else, so both transports share one capability registry. The caller
 * owns transport startup.
 *
 * M009-S01: no capabilities are registered yet (approved-empty registry);
 * tools/resources/prompts arrive in later M009 sprints.
 */
export function createSageMcpServer(options: SageMcpServerOptions = {}): McpServer {
  const server = new McpServer({
    name: options.name ?? MCP_SERVER_NAME,
    version: options.version ?? MCP_SERVER_VERSION,
  });
  registerCapabilities(server);
  return server;
}
