/**
 * Runtime dependencies for the mutation handlers (M009-S04).
 *
 * Built once per server inside `registerMutationTools` from the same
 * {@link CapabilityDeps} the capability guard uses, so handlers and
 * guard share one trusted context, one clock, one audit sink and one
 * operation store.
 */

import type { AuditSink } from "../audit/index.js";
import { NOOP_AUDIT_SINK } from "../audit/index.js";
import type { SageReadOnlyClient } from "../capabilities/client.js";
import type { SecurityContext } from "../security/types.js";
import type { SageMutationClient } from "./client.js";
import { OperationStore } from "./store.js";
import { DEFAULT_OPERATION_TTL_MS } from "./types.js";

/** Options accepted by {@link createMutationRuntime}. @public */
export interface MutationRuntimeOptions {
  /** Shared operation store; a fresh in-memory store when absent. */
  readonly store?: OperationStore | undefined;
  /** Trusted security context; absent fails every handler closed. */
  readonly security?: SecurityContext | undefined;
  /** Audit sink; defaults to no-op. */
  readonly audit?: AuditSink | undefined;
  /** Injectable clock (tests use fake clocks). */
  readonly clock?: (() => number) | undefined;
  /** Approval-window length for prepared operations. */
  readonly ttlMs?: number | undefined;
  /** Read-only Sage client (previews and verification reads). */
  readonly client?: SageReadOnlyClient | undefined;
  /** Mutation client slice (the single upstream commit call). */
  readonly mutations?: SageMutationClient | undefined;
}

/** Resolved runtime handed to every mutation handler. @public */
export interface MutationRuntime {
  readonly store: OperationStore;
  readonly security: SecurityContext | undefined;
  readonly audit: AuditSink;
  readonly clock: () => number;
  readonly ttlMs: number;
  readonly client: SageReadOnlyClient | undefined;
  readonly mutations: SageMutationClient | undefined;
}

/**
 * Builds a runtime from registration options.
 *
 * @param options - Registration options (usually `CapabilityDeps`).
 * @returns The resolved runtime.
 * @public
 */
export function createMutationRuntime(options: MutationRuntimeOptions = {}): MutationRuntime {
  return {
    store: options.store ?? new OperationStore(options.clock ?? (() => Date.now())),
    security: options.security,
    audit: options.audit ?? NOOP_AUDIT_SINK,
    clock: options.clock ?? (() => Date.now()),
    ttlMs: options.ttlMs ?? DEFAULT_OPERATION_TTL_MS,
    client: options.client,
    mutations: options.mutations,
  };
}
