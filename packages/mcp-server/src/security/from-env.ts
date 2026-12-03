/**
 * Local security-context resolution from the environment (M009-S03,
 * task 2).
 *
 * Reads the trusted server-side environment **before** the SDK client is
 * constructed (`run-stdio.ts` calls this first) and produces the
 * {@link SecurityContext} every capability is authorized against.
 *
 * Environment variables (names and rules only — values never appear in
 * problems, logs or errors):
 *
 * - `SAGE_COMPANY_ID` — required; the single bound/allowed company.
 * - `SAGE_MCP_PRINCIPAL_ID` — optional; defaults to `local-operator`.
 * - `SAGE_MCP_SCOPES` — optional; comma-separated subset of `read,write`
 *   (default `read` — least privilege).
 * - `SAGE_MCP_CONTEXT_TTL_SECONDS` — optional positive integer; when set,
 *   the resolved context expires after that many seconds.
 *
 * The tenant is fixed to `local` and the mode to `local-single-operator`:
 * this is an explicit single-operator configuration, never a hosted
 * multi-tenant one (`docs/mcp/security.md`).
 */

import { resolveSecurityContext, SecurityConfigurationError } from "./context.js";
import type { PermissionScope, SecurityContext } from "./types.js";

/** Tenant id used by local single-operator mode. @public */
export const LOCAL_TENANT_ID = "local";

/** Default principal id for local single-operator mode. @public */
export const DEFAULT_LOCAL_PRINCIPAL_ID = "local-operator";

/** Non-secret credential provider id backing local contexts. @public */
export const LOCAL_CREDENTIAL_PROVIDER_ID = "local-single-operator-env";

/**
 * Result of {@link createLocalSecurityContext}: either a trusted context
 * or safe problem descriptions (variable names and rules only).
 *
 * @public
 */
export interface LocalSecurityContextResult {
  /** The resolved context, or `undefined` when configuration is invalid. */
  readonly context: SecurityContext | undefined;
  /** Safe problem descriptions; empty on success. */
  readonly problems: readonly string[];
}

/**
 * Resolves the local single-operator {@link SecurityContext} from `env`.
 *
 * Fails closed: any missing or invalid variable yields `undefined` plus
 * problems — never a partially trusted context.
 *
 * @param env - Environment map (injectable for tests; defaults to `process.env`).
 * @returns The trusted context, or safe problems.
 * @public
 */
export function createLocalSecurityContext(
  env: NodeJS.ProcessEnv = process.env,
): LocalSecurityContextResult {
  const problems: string[] = [];

  const companyRaw = env["SAGE_COMPANY_ID"];
  let companyId: number | undefined;
  if (companyRaw === undefined || companyRaw.trim() === "") {
    problems.push("SAGE_COMPANY_ID is not set");
  } else if (!/^\d+$/.test(companyRaw.trim()) || Number(companyRaw.trim()) <= 0) {
    problems.push("SAGE_COMPANY_ID is not a positive integer");
  } else {
    companyId = Number(companyRaw.trim());
  }

  const principalRaw = env["SAGE_MCP_PRINCIPAL_ID"];
  const principalId =
    principalRaw !== undefined && principalRaw.trim() !== ""
      ? principalRaw.trim()
      : DEFAULT_LOCAL_PRINCIPAL_ID;

  let scopes: PermissionScope[] = ["read"];
  const scopesRaw = env["SAGE_MCP_SCOPES"];
  if (scopesRaw !== undefined && scopesRaw.trim() !== "") {
    const parts = scopesRaw
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part !== "");
    const invalid = parts.filter((part) => part !== "read" && part !== "write");
    if (parts.length === 0 || invalid.length > 0) {
      problems.push("SAGE_MCP_SCOPES must be a comma-separated subset of: read, write");
    } else {
      scopes = [...new Set(parts)] as PermissionScope[];
    }
  }

  let expiresAt: number | undefined;
  const ttlRaw = env["SAGE_MCP_CONTEXT_TTL_SECONDS"];
  if (ttlRaw !== undefined && ttlRaw.trim() !== "") {
    if (!/^\d+$/.test(ttlRaw.trim()) || Number(ttlRaw.trim()) <= 0) {
      problems.push("SAGE_MCP_CONTEXT_TTL_SECONDS is not a positive integer");
    } else {
      expiresAt = Date.now() + Number(ttlRaw.trim()) * 1000;
    }
  }

  if (problems.length > 0 || companyId === undefined) {
    return { context: undefined, problems };
  }

  try {
    const context = resolveSecurityContext({
      mode: "local-single-operator",
      principal: { id: principalId },
      tenant: { id: LOCAL_TENANT_ID },
      binding: { companyId, source: "server-environment" },
      allowedCompanyIds: [companyId],
      scopes,
      expiresAt,
      credentialProviderId: LOCAL_CREDENTIAL_PROVIDER_ID,
    });
    return { context, problems: [] };
  } catch (cause) {
    // Messages are authored by resolveSecurityContext (field names only).
    const message =
      cause instanceof SecurityConfigurationError
        ? `security context rejected: ${cause.message}`
        : "security context could not be resolved";
    return { context: undefined, problems: [message] };
  }
}
