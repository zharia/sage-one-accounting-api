/**
 * Core identity and authorization contracts (M009-S03, task 1).
 *
 * These types are deliberately **independent of MCP tool arguments**: a
 * {@link SecurityContext} can only be produced by server-side resolution
 * (`resolveSecurityContext`, `createLocalSecurityContext`) from trusted
 * configuration. Nothing a model sends through a tool call can construct,
 * extend or narrow one (the milestone spec §8: "Never accept a
 * model-supplied company ID as proof of authorization").
 */

/**
 * Permission scope granted to a principal for capability execution.
 *
 * - `read` — non-destructive capability execution (every capability
 *   registered in M009-S02/S03).
 * - `write` — mutating capability execution (reserved and registered in
 *   the permission registry for M009-S04; no write capability has a
 *   handler yet, so the scope is checked but never exercised).
 *
 * @public
 */
export type PermissionScope = "read" | "write";

/**
 * Deployment mode of the security model.
 *
 * Only `local-single-operator` exists today: one operator, one trusted
 * `SAGE_*` environment, one bound Sage company. Hosted/multi-tenant and
 * remote modes are explicitly **not** part of this type until M009-S05
 * designs authentication and authorization for Streamable HTTP
 * (`docs/mcp/security.md`, "Remote-mode prohibition").
 *
 * @public
 */
export type SecurityMode = "local-single-operator";

/**
 * The acting identity. Resolved server-side (fixed local operator in
 * `local-single-operator` mode); never derived from tool arguments or
 * model output.
 *
 * @public
 */
export interface Principal {
  /** Stable, non-secret principal identifier (appears in audit events). */
  readonly id: string;
  /** Optional human-readable label; never a credential. */
  readonly displayName?: string | undefined;
}

/**
 * Tenant the principal belongs to.
 *
 * Local mode has exactly one implicit tenant (`local`); the field exists
 * so audit events and future remote modes carry an explicit tenancy
 * boundary instead of assuming one.
 *
 * @public
 */
export interface Tenant {
  /** Stable, non-secret tenant identifier. */
  readonly id: string;
}

/**
 * Where a company binding came from.
 *
 * A closed union on purpose: tool arguments, model output and request
 * payloads are **not** sources and can never be added here without an
 * explicit contract change.
 *
 * @public
 */
export type CompanyBindingSource = "server-environment" | "test-fixture";

/**
 * The single Sage company the SDK client is bound to, plus the trusted
 * source it was resolved from.
 *
 * @public
 */
export interface CompanyBinding {
  /** Positive integer Sage company id. */
  readonly companyId: number;
  /** Trusted origin of the binding (server-side configuration only). */
  readonly source: CompanyBindingSource;
}

/**
 * Resolved, trusted security context for one server instance.
 *
 * Produced before SDK client construction or capability invocation
 * (`run-stdio.ts` resolves the context first, then the client) and
 * checked by the capability guard on every tool/resource call.
 *
 * @public
 */
export interface SecurityContext {
  /** Deployment mode; only `local-single-operator` is supported (S03). */
  readonly mode: SecurityMode;
  /** Who is acting (server-resolved). */
  readonly principal: Principal;
  /** Tenancy boundary (server-resolved). */
  readonly tenant: Tenant;
  /** Fixed company the client is bound to (server-resolved). */
  readonly binding: CompanyBinding;
  /** Every company id this context may act against; must include `binding`. */
  readonly allowedCompanyIds: readonly number[];
  /** Granted permission scopes (least privilege; default `["read"]`). */
  readonly scopes: readonly PermissionScope[];
  /** Epoch ms after which the context must be rejected; `undefined` = no expiry. */
  readonly expiresAt: number | undefined;
  /**
   * Identifier of the credential provider that backed this context
   * (non-secret, e.g. `local-single-operator-env`); audit/diagnostics only.
   */
  readonly credentialProviderId: string;
}
