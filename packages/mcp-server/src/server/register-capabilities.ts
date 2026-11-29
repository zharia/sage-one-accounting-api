import type { McpServer } from "@modelcontextprotocol/server";

/**
 * The single capability-registration entry point for the MCP server
 * (M009 milestone spec §5: startup must be separated from capability
 * registration so every transport reuses one registry).
 *
 * M009-S01: deliberately empty — capability handlers (tools, resources,
 * prompts) are out of scope for this sprint. The server therefore
 * advertises an approved-empty capability set: initialization succeeds
 * and capability discovery returns no tools/resources/prompts.
 *
 * M009-S02+ registers the curated catalogue here.
 */
export function registerCapabilities(_server: McpServer): void {
  // Intentionally empty in M009-S01.
}
