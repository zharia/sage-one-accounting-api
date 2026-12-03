import type { CallToolResult, ReadResourceResult } from "@modelcontextprotocol/server";

import type { SageReadOnlyClient } from "./client.js";
import { NOT_CONFIGURED_MESSAGE, NotConfiguredError, toMcpErrorPayload } from "../errors/index.js";
import { errorEnvelope, toJsonText } from "../schemas/common.js";

/**
 * Capability registration dependencies: the read-only Sage client, when
 * one was configured. An absent client means every handler fails with the
 * stable `NOT_CONFIGURED` error instead of throwing.
 *
 * @public
 */
export interface CapabilityDeps {
  readonly client?: SageReadOnlyClient | undefined;
}

/**
 * Returns the configured client or fails with {@link NotConfiguredError}.
 *
 * @param deps - Capability registration dependencies.
 * @param operation - Logical operation name (tool/resource) for errors.
 * @returns The configured read-only client.
 * @throws {NotConfiguredError} When no client was configured.
 * @internal
 */
export function requireClient(deps: CapabilityDeps, operation: string): SageReadOnlyClient {
  if (deps.client === undefined) {
    throw new NotConfiguredError(`${NOT_CONFIGURED_MESSAGE} (operation: ${operation})`);
  }
  return deps.client;
}

/**
 * Runs a read-only operation for a tool handler and converts failures into
 * MCP error results.
 *
 * Contract (see `docs/mcp/capabilities.md`):
 *
 * - never throws: every failure becomes `isError: true`;
 * - `content[0].text` is the sanitised human-readable message;
 * - `structuredContent` carries `{ ok: false, error: { code, ... } }` with a
 *   stable error code;
 * - stacks and raw upstream payloads are never included.
 *
 * @param operation - Logical operation name (tool name) for error context.
 * @param run - The read-only operation; errors are mapped, not rethrown.
 * @returns A successful tool result, or an error tool result.
 * @public
 */
export async function runTool<T>(
  operation: string,
  run: () => Promise<T>,
): Promise<CallToolResult> {
  try {
    const value = await run();
    return {
      content: [{ type: "text", text: toJsonText(value) }],
      structuredContent: value,
    };
  } catch (cause) {
    const error = toMcpErrorPayload(cause, { operation });
    return {
      content: [{ type: "text", text: error.message }],
      isError: true,
      structuredContent: errorEnvelope(error),
    };
  }
}

/**
 * Runs a read-only resource read and converts it to MCP resource content.
 *
 * MCP's `ReadResourceResult` has no error channel (`isError` exists only on
 * tool results), so failures throw an `Error` whose message is the
 * sanitised message from {@link toMcpErrorPayload}; the MCP server turns it
 * into a JSON-RPC error. Stable error *codes* therefore apply to tools;
 * resource failures are identified by the sanitised message only. This
 * limitation is documented in `docs/mcp/capabilities.md`.
 *
 * @param resource - Resource URI for error context.
 * @param run - The read-only read (throws on failure).
 * @returns JSON resource content.
 * @throws {Error} Sanitised failure message (never a stack or raw payload).
 * @public
 */
export async function readResourceJson(
  resource: string,
  run: () => Promise<unknown>,
): Promise<ReadResourceResult> {
  let text: string;
  try {
    text = toJsonText(await run());
  } catch (cause) {
    const error = toMcpErrorPayload(cause, { resource });
    throw new Error(error.message, { cause });
  }
  return {
    contents: [{ uri: resource, mimeType: "application/json", text }],
  };
}
