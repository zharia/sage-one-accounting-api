import type { McpServer } from "@modelcontextprotocol/server";

import type { CapabilityDeps } from "../capabilities/handler.js";
import { createCapabilityGuard } from "../capabilities/handler.js";
import { registerMutationTools } from "../capabilities/mutation-tools.js";
import { registerResources } from "../capabilities/resources.js";
import { registerTools } from "../capabilities/tools.js";

/**
 * The single capability-registration entry point for the MCP server
 * (M009 milestone spec §5: startup must be separated from capability
 * registration so every transport reuses one registry).
 *
 * M009-S02 populates the registry with the curated read-only catalogue
 * documented in `docs/mcp/capabilities.md`. M009-S03 wraps every
 * registration in a {@link CapabilityGuard}: one guard per server
 * enforces the trusted security context, capability permission registry,
 * company binding, rate limit, timeout, output bound and audit emission
 * for all of them. M009-S04 adds the controlled-mutation tools
 * (`docs/mcp/mutations.md`): prepare → commit → verify with a shared
 * in-memory operation store built from the same `deps`.
 *
 * @param server - The MCP server to register capabilities on.
 * @param deps - Capability dependencies: the trusted security context,
 * the read-only client, the mutation client, audit sink, limits, clock
 * and operation-store overrides. Without a configured security context
 * or client every handler fails closed with the stable `NOT_CONFIGURED`
 * error instead of calling Sage.
 * @public
 */
export function registerCapabilities(server: McpServer, deps: CapabilityDeps = {}): void {
  const guard = createCapabilityGuard(deps);
  registerTools(server, guard);
  registerMutationTools(server, guard, deps);
  registerResources(server, guard);
}
