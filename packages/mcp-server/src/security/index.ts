/**
 * Security contracts and server-side resolution for the MCP server
 * (M009-S03).
 *
 * Layout (documented in `docs/mcp/security.md` and ADR-020):
 *
 * - `types.ts` — principal/tenant/company/permission contracts,
 *   independent of MCP tool arguments;
 * - `context.ts` — trusted {@link SecurityContext} resolution and expiry;
 * - `from-env.ts` — local single-operator context from `SAGE_*`;
 * - `credentials.ts` — credential-provider abstraction (server-side
 *   secrets only);
 * - `permissions.ts` — capability permission registry (read/write);
 * - `limits.ts` — rate, timeout and output bounds.
 */
export type {
  CompanyBinding,
  CompanyBindingSource,
  PermissionScope,
  Principal,
  SecurityContext,
  SecurityMode,
  Tenant,
} from "./types.js";
export {
  contextAllowsCompany,
  isSecurityContextExpired,
  resolveSecurityContext,
  SecurityConfigurationError,
  type SecurityContextConfig,
} from "./context.js";
export {
  MIN_REMOTE_TOKEN_LENGTH,
  parseRemotePrincipals,
  REMOTE_CREDENTIAL_PROVIDER_ID,
  remoteSecurityContextFromAuth,
  RemoteBearerTokenVerifier,
  REMOTE_SECURITY_CONTEXT_EXTRA_KEY,
  resolveBoundCompanyId,
  resolveRemoteSecurityContext,
  type RemoteAuthConfig,
  type RemoteAuthConfigResult,
  type RemotePrincipalConfig,
} from "./remote.js";
export {
  createLocalSecurityContext,
  DEFAULT_LOCAL_PRINCIPAL_ID,
  LOCAL_CREDENTIAL_PROVIDER_ID,
  LOCAL_TENANT_ID,
  type LocalSecurityContextResult,
} from "./from-env.js";
export {
  CREDENTIAL_MATERIAL_REDACTED,
  CredentialMaterial,
  LocalSingleOperatorCredentialProvider,
  type CredentialProvider,
  type CredentialResolution,
  type FailedCredentialResolution,
  type ResolvedCredentials,
} from "./credentials.js";
export {
  CAPABILITY_PERMISSIONS,
  checkCapabilityPermission,
  lookupCapabilityPermission,
  type CapabilityPermission,
  type PermissionCheck,
  type PermissionDenialReason,
} from "./permissions.js";
export {
  assertOutputBounded,
  DEFAULT_REQUEST_LIMITS,
  PrincipalKeyedRateLimiter,
  SlidingWindowRateLimiter,
  withTimeout,
  type RateLimitDecision,
  type RateLimiter,
  type RequestLimits,
} from "./limits.js";
