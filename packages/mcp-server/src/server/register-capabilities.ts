import type { McpServer } from "@modelcontextprotocol/server";

import type { CapabilityDeps } from "../capabilities/handler.js";
import { registerResources } from "../capabilities/resources.js";
import { registerTools } from "../capabilities/tools.js";

/**
 * The single capability-registration entry point for the MCP server
 * (M009 milestone spec §5: startup must be separated from capability
 * registration so every transport reuses one registry).
 *
 * M009-S02 populates the registry with the curated read-only catalogue
 * documented in `docs/mcp/capabilities.md`: 10 tools and 5 resources.
 * Prompts, mutations and security/authorization context are out of scope
 * for this sprint (M009-S03/S04).
 *
 * @param server - The MCP server to register capabilities on.
 * @param deps - Capability dependencies; without a configured client every
 * handler fails with the stable `NOT_CONFIGURED` error instead of calling
 * Sage.
 * @public
 */
export function registerCapabilities(server: McpServer, deps: CapabilityDeps = {}): void {
  registerTools(server, deps);
  registerResources(server, deps);
}
