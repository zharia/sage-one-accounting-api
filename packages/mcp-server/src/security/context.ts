/**
 * Trusted security-context resolution (M009-S03, task 2).
 *
 * `resolveSecurityContext` is the only constructor of a
 * {@link SecurityContext}. It validates a server-side configuration
 * object and fails closed on anything inconsistent (company binding
 * outside the allowed set, unknown mode, empty scopes, malformed ids).
 *
 * Resolution inputs come from trusted server-side sources only —
 * environment/configuration maps, never MCP tool arguments.
 */

import type {
  CompanyBinding,
  PermissionScope,
  Principal,
  SecurityContext,
  SecurityMode,
  Tenant,
} from "./types.js";

/**
 * Server-side configuration a {@link SecurityContext} is resolved from.
 *
 * @public
 */
export interface SecurityContextConfig {
  /** Deployment mode; only `local-single-operator` is supported in S03. */
  readonly mode: SecurityMode;
  /** Who is acting (server-resolved). */
  readonly principal: Principal;
  /** Tenancy boundary (server-resolved). */
  readonly tenant: Tenant;
  /** Fixed company binding with its trusted source. */
  readonly binding: CompanyBinding;
  /** Every company id this context may act against. */
  readonly allowedCompanyIds: readonly number[];
  /** Requested permission scopes (validated against the known set). */
  readonly scopes: readonly PermissionScope[];
  /** Optional expiry (epoch ms). */
  readonly expiresAt?: number | undefined;
  /** Non-secret credential-provider identifier for audit/diagnostics. */
  readonly credentialProviderId: string;
}

/**
 * Thrown when a security context cannot be resolved from configuration.
 *
 * Messages are authored here from configuration **field names and rules**
 * only — never values — so they are safe to surface on stderr.
 *
 * @public
 */
export class SecurityConfigurationError extends Error {
  /**
   * @param message - Safe, human-readable configuration message.
   */
  constructor(message: string) {
    super(message);
    this.name = "SecurityConfigurationError";
  }
}

const KNOWN_SCOPES: readonly PermissionScope[] = ["read", "write"];
const KNOWN_MODES: readonly SecurityMode[] = ["local-single-operator", "remote-http"];

/**
 * Validates configuration and returns an immutable trusted
 * {@link SecurityContext}.
 *
 * Checks (all fail closed):
 *
 * - mode is a supported {@link SecurityMode};
 * - principal and tenant identifiers are non-empty;
 * - binding company id and every allowed company id are positive integers;
 * - the binding is a member of the allowed set (a context that cannot
 *   name its own company is refused at resolution time);
 * - scopes are a non-empty subset of `read`/`write`;
 * - `expiresAt`, when present, is a positive finite epoch-ms value;
 * - `credentialProviderId` is non-empty.
 *
 * @param config - Server-side configuration.
 * @returns The validated, trusted context.
 * @throws {SecurityConfigurationError} When any invariant fails.
 * @public
 */
export function resolveSecurityContext(config: SecurityContextConfig): SecurityContext {
  if (!KNOWN_MODES.includes(config.mode)) {
    throw new SecurityConfigurationError(
      `unsupported security mode (expected one of: ${KNOWN_MODES.join(", ")})`,
    );
  }

  if (config.principal.id.trim() === "") {
    throw new SecurityConfigurationError("principal id must be a non-empty string");
  }

  if (config.tenant.id.trim() === "") {
    throw new SecurityConfigurationError("tenant id must be a non-empty string");
  }

  if (!isPositiveInteger(config.binding.companyId)) {
    throw new SecurityConfigurationError("company binding must be a positive integer");
  }

  if (config.allowedCompanyIds.length === 0) {
    throw new SecurityConfigurationError("allowed company list must not be empty");
  }
  for (const companyId of config.allowedCompanyIds) {
    if (!isPositiveInteger(companyId)) {
      throw new SecurityConfigurationError("allowed company ids must be positive integers");
    }
  }
  if (!config.allowedCompanyIds.includes(config.binding.companyId)) {
    throw new SecurityConfigurationError(
      "company binding must be a member of the allowed company list",
    );
  }

  if (config.scopes.length === 0) {
    throw new SecurityConfigurationError("at least one permission scope must be granted");
  }
  for (const scope of config.scopes) {
    if (!KNOWN_SCOPES.includes(scope)) {
      throw new SecurityConfigurationError(`unknown permission scope "${String(scope)}"`);
    }
  }

  if (config.expiresAt !== undefined) {
    if (!Number.isFinite(config.expiresAt) || config.expiresAt <= 0) {
      throw new SecurityConfigurationError("context expiry must be a positive epoch-ms value");
    }
  }

  if (config.credentialProviderId.trim() === "") {
    throw new SecurityConfigurationError("credential provider id must be a non-empty string");
  }

  return {
    mode: config.mode,
    principal: { id: config.principal.id, ...optionalDisplay(config.principal) },
    tenant: { id: config.tenant.id },
    binding: { companyId: config.binding.companyId, source: config.binding.source },
    allowedCompanyIds: [...config.allowedCompanyIds],
    scopes: [...config.scopes],
    expiresAt: config.expiresAt,
    credentialProviderId: config.credentialProviderId,
  };
}

/**
 * True when the context exists and is past its expiry at `now`.
 *
 * A context with no `expiresAt` never expires (explicit local-operator
 * default; remote contexts always carry an expiry — see
 * `resolveRemoteSecurityContext`, M009-S05).
 *
 * @param context - The resolved context (may be `undefined`).
 * @param now - Current epoch ms (injectable clock; defaults to `Date.now`).
 * @returns Whether the context must be rejected as expired.
 * @public
 */
export function isSecurityContextExpired(
  context: SecurityContext | undefined,
  now: number = Date.now(),
): boolean {
  if (context === undefined) return false;
  if (context.expiresAt === undefined) return false;
  return now >= context.expiresAt;
}

/**
 * True when `companyId` is inside the context's allowed company list.
 *
 * @param context - The resolved context.
 * @param companyId - Company id to test.
 * @public
 */
export function contextAllowsCompany(context: SecurityContext, companyId: number): boolean {
  return context.allowedCompanyIds.includes(companyId);
}

/** True for positive, safe integers. */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Spreads an optional display name without emitting the key when absent. */
function optionalDisplay(principal: Principal): { displayName?: string | undefined } {
  return principal.displayName !== undefined ? { displayName: principal.displayName } : {};
}
