/**
 * Controlled-mutation tool registration (M009-S04).
 *
 * Registers the three S04 tools alongside the read-only catalogue:
 *
 * - `customers.prepare_update` (write) — validate + preview; never
 *   touches Sage mutably (one GET for the `from` values).
 * - `customers.commit_update` (write) — the single, never-retried
 *   `POST /Customer/Save` for one prepared operation.
 * - `operations.get` (read) — status and `outcome_unknown` recovery via
 *   read-only re-verification (verify-without-retry).
 *
 * Every handler runs through the shared {@link CapabilityGuard} like the
 * read tools: permission registry, company binding, rate limit, timeout,
 * output bound and audit. The mutation runtime is built from the same
 * {@link CapabilityDeps}, so guard and handlers share one trusted
 * context, one clock, one audit sink and one operation store.
 */

import type { McpServer } from "@modelcontextprotocol/server";

import { CUSTOMER_UPDATE_DEFINITION } from "../mutations/customer-update.js";
import { commitOperation, getOperation, prepareOperation } from "../mutations/handlers.js";
import { createMutationRuntime, type MutationRuntime } from "../mutations/runtime.js";
import {
  CustomerUpdateInputSchema,
  CommitUpdateOutputSchema,
  OperationGetOutputSchema,
  OperationIdInputSchema,
  PrepareUpdateOutputSchema,
} from "../schemas/index.js";
import type { CapabilityDeps, CapabilityGuard } from "./handler.js";

/**
 * The exact mutation tool names registered by
 * {@link registerMutationTools} (M009-S04). Part of
 * `SAGE_MCP_TOOL_NAMES`; single source of truth for registrations,
 * protocol tests and `docs/mcp/mutations.md`.
 *
 * @public
 */
export const SAGE_MCP_MUTATION_TOOL_NAMES = [
  "customers.prepare_update",
  "customers.commit_update",
  "operations.get",
] as const;

/**
 * Annotations for `customers.prepare_update`: creates a server-side
 * operation record and performs one GET, but changes nothing in Sage.
 *
 * Not `readOnlyHint` (a record is created) and not idempotent (each call
 * prepares a fresh operation).
 */
const PREPARE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: true,
} as const;

/**
 * Annotations for `customers.commit_update`: the one destructive,
 * non-idempotent tool — it sends the financial mutation exactly once.
 * A retry is refused server-side by the state machine.
 */
const COMMIT_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: true,
} as const;

/**
 * Registers the M009-S04 mutation tools on the server.
 *
 * @param server - The MCP server to register on.
 * @param guard - The per-server capability guard (authorization + limits).
 * @param deps - Capability dependencies (same object the guard received),
 * used to build the shared mutation runtime.
 * @public
 */
export function registerMutationTools(
  server: McpServer,
  guard: CapabilityGuard,
  deps: CapabilityDeps,
): void {
  const runtime: MutationRuntime = createMutationRuntime({
    store: deps.operationStore,
    security: deps.security,
    audit: deps.audit,
    clock: deps.clock,
    ttlMs: deps.operationTtlMs,
    client: deps.client,
    mutations: deps.mutations,
  });

  server.registerTool(
    "customers.prepare_update",
    {
      title: "Prepare customer update",
      description:
        "Validates a customer update payload, loads the current customer for a from/to preview and returns a server-issued operation reference. Changes nothing in Sage. Requires the write scope; commit with customers.commit_update after review.",
      inputSchema: CustomerUpdateInputSchema,
      outputSchema: PrepareUpdateOutputSchema,
      annotations: PREPARE_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("customers.prepare_update", ({ correlationId }) =>
        prepareOperation(runtime, CUSTOMER_UPDATE_DEFINITION, args, correlationId),
      ),
  );

  server.registerTool(
    "customers.commit_update",
    {
      title: "Commit customer update",
      description:
        "Commits exactly one prepared operation: re-checks expiry, principal/company binding and payload integrity, then performs a single POST /Customer/Save. Never retried automatically — a lost response answers OUTCOME_UNKNOWN; reconcile with operations.get, never by re-committing.",
      inputSchema: OperationIdInputSchema,
      outputSchema: CommitUpdateOutputSchema,
      annotations: COMMIT_ANNOTATIONS,
    },
    (args) =>
      guard.runTool("customers.commit_update", ({ correlationId }) =>
        commitOperation(runtime, CUSTOMER_UPDATE_DEFINITION, args, correlationId),
      ),
  );

  server.registerTool(
    "operations.get",
    {
      title: "Get operation status",
      description:
        "Returns the state of a prepared/committed operation and, when its outcome is unknown, re-verifies it with read-only requests (no mutation is repeated). Use after OUTCOME_UNKNOWN or a lost response.",
      inputSchema: OperationIdInputSchema,
      outputSchema: OperationGetOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    (args) =>
      guard.runTool("operations.get", ({ correlationId }) =>
        getOperation(runtime, args, correlationId),
      ),
  );
}
