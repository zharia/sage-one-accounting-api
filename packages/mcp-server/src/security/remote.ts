/**
 * Remote (Streamable HTTP) authentication and context resolution
 * (M009-S05, tasks 3–4; ADR-022).
 *
 * Every input here is **server-side configuration**: the principals
 * file (`SAGE_MCP_REMOTE_PRINCIPALS_FILE`) maps bearer tokens to
 * principal, tenant, company binding and scopes. Nothing in a request
 * body, header (beyond the `Authorization` bearer credential itself) or
 * model output can add, widen or rebind any of it — the milestone's
 * load-bearing rule ("never accept a model-supplied company ID as proof
 * of authorization") is structurally preserved: the request only proves
 * possession of a token; the token's config decides everything else.
 *
 * Secret handling: configured tokens are held only as salted SHA-256
 * digests after construction, comparisons are constant-time, and no
 * value (configured or presented) is ever placed in an error, log or
 * audit event — problems are reported as **field names and rules only**.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { AuthInfo, OAuthTokenVerifier } from "@modelcontextprotocol/server";
import { OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server";

import { resolveSecurityContext } from "./context.js";
import type { PermissionScope, SecurityContext } from "./types.js";

/**
 * Non-secret credential-provider id recorded on every remote context
 * (audit/diagnostics only).
 *
 * @public
 */
export const REMOTE_CREDENTIAL_PROVIDER_ID = "remote-bearer-token";

/**
 * Minimum accepted length for a configured bearer token (16 visible
 * characters). Rejects trivially guessable tokens at configuration
 * time rather than at request time.
 *
 * @public
 */
export const MIN_REMOTE_TOKEN_LENGTH = 16;

/** `authInfo.extra` key the HTTP gate stamps the resolved context under. @internal */
export const REMOTE_SECURITY_CONTEXT_EXTRA_KEY = "sageMcpRemoteSecurityContext";

/**
 * One server-side principal binding: the token (a **secret**) and
 * everything the security context is resolved from.
 *
 * @public
 */
export interface RemotePrincipalConfig {
  /** Bearer token value; never logged, never returned by any code path. */
  readonly token: string;
  /** Stable non-secret principal id (audit-visible). */
  readonly principalId: string;
  /** Tenancy boundary this principal belongs to (server-assigned). */
  readonly tenantId: string;
  /** The one Sage company this principal may act against. */
  readonly companyId: number;
  /** Granted scopes (least privilege; `["read"]` unless configured). */
  readonly scopes: readonly PermissionScope[];
  /** Optional absolute expiry of the token itself (epoch ms). */
  readonly expiresAt?: number | undefined;
}

/**
 * Validated server-side remote authentication configuration.
 *
 * @public
 */
export interface RemoteAuthConfig {
  /** Every configured principal; `principalId` and `token` are unique. */
  readonly principals: readonly RemotePrincipalConfig[];
  /** The process-wide bound company (`SAGE_COMPANY_ID`). */
  readonly boundCompanyId: number;
}

/**
 * Result of {@link parseRemotePrincipals}: a valid config or safe
 * problem descriptions (field names and rules only — never values).
 *
 * @public
 */
export interface RemoteAuthConfigResult {
  /** The validated config, or `undefined` when invalid. */
  readonly config: RemoteAuthConfig | undefined;
  /** Safe problem descriptions; empty on success. */
  readonly problems: readonly string[];
}

const KNOWN_SCOPES: readonly PermissionScope[] = ["read", "write"];

/** Parsed JSON of the wrong shape is reported generically — no echoes. */
const MALFORMED = "SAGE_MCP_REMOTE_PRINCIPALS_FILE does not contain a JSON array of principals";

/**
 * Parses and validates the principals JSON document.
 *
 * Checks (all fail closed, problem text names fields/indexes only):
 *
 * - the document is a JSON array with at least one entry;
 * - `token` is a string of at least {@link MIN_REMOTE_TOKEN_LENGTH} characters;
 * - `principalId` and `tenantId` are non-empty strings;
 * - `companyId` is a positive integer **equal to `boundCompanyId`**
 *   (one deployment serves one Sage company — a mismatching entry would
 *   be permanently denied by the guard, so it is refused at load time
 *   instead);
 * - `scopes` is a non-empty subset of `read,write`;
 * - `expiresAt`, when present, is a positive epoch-ms value in the future;
 * - `principalId` and `token` are unique across entries.
 *
 * @param json - Raw JSON document (contents are never echoed back).
 * @param boundCompanyId - The process's `SAGE_COMPANY_ID`.
 * @returns The validated config, or safe problems.
 * @public
 */
export function parseRemotePrincipals(
  json: string,
  boundCompanyId: number,
): RemoteAuthConfigResult {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch {
    return { config: undefined, problems: [MALFORMED] };
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    return { config: undefined, problems: [MALFORMED] };
  }

  const principals: RemotePrincipalConfig[] = [];
  const seenPrincipals = new Set<string>();
  const seenTokens = new Set<string>();

  raw.forEach((entry, index) => {
    const at = `principals[${index}]`;
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push(`${at} must be an object`);
      return;
    }
    const record = entry as Record<string, unknown>;

    const token = record["token"];
    if (typeof token !== "string" || token.trim().length < MIN_REMOTE_TOKEN_LENGTH) {
      problems.push(
        `${at}.token must be a string of at least ${MIN_REMOTE_TOKEN_LENGTH} characters`,
      );
    } else if (seenTokens.has(token)) {
      problems.push(`${at}.token duplicates another entry`);
    } else {
      seenTokens.add(token);
    }

    const principalId = record["principalId"];
    if (typeof principalId !== "string" || principalId.trim() === "") {
      problems.push(`${at}.principalId must be a non-empty string`);
    } else if (seenPrincipals.has(principalId)) {
      problems.push(`${at}.principalId duplicates another entry`);
    } else {
      seenPrincipals.add(principalId);
    }

    const tenantId = record["tenantId"];
    if (typeof tenantId !== "string" || tenantId.trim() === "") {
      problems.push(`${at}.tenantId must be a non-empty string`);
    }

    const companyId = record["companyId"];
    if (typeof companyId !== "number" || !Number.isInteger(companyId) || companyId <= 0) {
      problems.push(`${at}.companyId must be a positive integer`);
    } else if (companyId !== boundCompanyId) {
      problems.push(`${at}.companyId must equal the configured SAGE_COMPANY_ID`);
    }

    const scopesRaw = record["scopes"];
    let scopes: PermissionScope[] | undefined;
    if (!Array.isArray(scopesRaw) || scopesRaw.length === 0) {
      problems.push(`${at}.scopes must be a non-empty array of: read, write`);
    } else if (scopesRaw.some((scope) => !KNOWN_SCOPES.includes(scope as PermissionScope))) {
      problems.push(`${at}.scopes must be a non-empty array of: read, write`);
    } else {
      scopes = [...new Set(scopesRaw as PermissionScope[])];
    }

    let expiresAt: number | undefined;
    if (record["expiresAt"] !== undefined) {
      const value = record["expiresAt"];
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        problems.push(`${at}.expiresAt must be a positive epoch-ms value`);
      } else {
        expiresAt = value;
      }
    }

    if (problems.length > 0) return; // any accumulated problem already failed this entry
    principals.push({
      token: token as string,
      principalId: principalId as string,
      tenantId: tenantId as string,
      companyId: companyId as number,
      scopes: scopes as PermissionScope[],
      ...(expiresAt !== undefined ? { expiresAt } : {}),
    });
  });

  if (problems.length > 0) return { config: undefined, problems };
  return { config: { principals, boundCompanyId }, problems: [] };
}

/**
 * Extracts the process-wide bound company id (`SAGE_COMPANY_ID`) from an
 * environment map. Remote deployments serve exactly one Sage company
 * (ADR-022), so this value is the anchor every principal is validated
 * against at load time.
 *
 * @param env - Environment map (injectable for tests; defaults to `process.env`).
 * @returns The company id, or `undefined` with safe problem descriptions.
 * @public
 */
export function resolveBoundCompanyId(env: NodeJS.ProcessEnv = process.env): {
  readonly companyId: number | undefined;
  readonly problems: readonly string[];
} {
  const raw = env["SAGE_COMPANY_ID"];
  if (raw === undefined || raw.trim() === "") {
    return { companyId: undefined, problems: ["SAGE_COMPANY_ID is not set"] };
  }
  if (!/^\d+$/.test(raw.trim()) || Number(raw.trim()) <= 0) {
    return { companyId: undefined, problems: ["SAGE_COMPANY_ID is not a positive integer"] };
  }
  return { companyId: Number(raw.trim()), problems: [] };
}

/**
 * Resolves the trusted remote {@link SecurityContext} for one verified
 * principal.
 *
 * Fails closed: unknown principal ids, expired tokens and inconsistent
 * configurations return `undefined` — the caller then refuses the
 * request; it never falls back to a degraded context.
 *
 * @param config - Validated principals configuration.
 * @param principalId - The verified `AuthInfo.clientId`.
 * @param now - Current epoch ms (injectable clock).
 * @param defaultTtlMs - Fallback lifetime for contexts of principals
 *   without their own `expiresAt` (the session absolute lifetime).
 * @returns The trusted context, or `undefined`.
 * @public
 */
export function resolveRemoteSecurityContext(
  config: RemoteAuthConfig,
  principalId: string,
  now: number,
  defaultTtlMs: number,
): SecurityContext | undefined {
  const principal = config.principals.find((entry) => entry.principalId === principalId);
  if (principal === undefined) return undefined;
  if (principal.expiresAt !== undefined && principal.expiresAt <= now) return undefined;

  const expiresAt = principal.expiresAt ?? now + defaultTtlMs;
  try {
    return resolveSecurityContext({
      mode: "remote-http",
      principal: { id: principal.principalId },
      tenant: { id: principal.tenantId },
      binding: { companyId: principal.companyId, source: "remote-principal-config" },
      allowedCompanyIds: [principal.companyId],
      scopes: principal.scopes,
      expiresAt,
      credentialProviderId: REMOTE_CREDENTIAL_PROVIDER_ID,
    });
  } catch {
    // Inconsistent configurations fail closed: no context, no execution.
    return undefined;
  }
}

/**
 * Extracts the context the HTTP gate stamped on a verified request.
 *
 * The gate is the only writer (see `src/http/gate.ts`); this reader
 * re-validates the shape so a malformed extra never reaches the
 * capability guard.
 *
 * @param authInfo - Pass-through auth info from the MCP handler factory.
 * @returns The trusted remote context, or `undefined`.
 * @public
 */
export function remoteSecurityContextFromAuth(
  authInfo: { readonly extra?: Record<string, unknown> } | undefined,
): SecurityContext | undefined {
  const value = authInfo?.extra?.[REMOTE_SECURITY_CONTEXT_EXTRA_KEY];
  if (value === null || typeof value !== "object") return undefined;
  const candidate = value as Partial<SecurityContext>;
  if (
    (candidate.mode !== "local-single-operator" && candidate.mode !== "remote-http") ||
    typeof candidate.principal?.id !== "string" ||
    typeof candidate.tenant?.id !== "string" ||
    typeof candidate.binding?.companyId !== "number" ||
    !Array.isArray(candidate.allowedCompanyIds) ||
    !Array.isArray(candidate.scopes) ||
    typeof candidate.credentialProviderId !== "string"
  ) {
    return undefined;
  }
  return candidate as SecurityContext;
}

/**
 * Server-side bearer-token verifier for Streamable HTTP.
 *
 * Implements the official `OAuthTokenVerifier` seam so
 * `verifyBearerToken` (parse header → verify → enforce expiry/scopes)
 * and `bearerAuthChallengeResponse` (401/403 + `WWW-Authenticate`) stay
 * the SDK's own code paths.
 *
 * Constant-time by construction: every configured token digest is
 * compared (no early exit on match), against salted SHA-256 digests
 * computed once at construction — the raw configured tokens are not
 * retained beyond the digest.
 *
 * @public
 */
export class RemoteBearerTokenVerifier implements OAuthTokenVerifier {
  readonly #digests: ReadonlyArray<{
    readonly principal: RemotePrincipalConfig;
    readonly digest: Buffer;
  }>;
  readonly #salt: Buffer;
  readonly #now: () => number;
  readonly #defaultTtlMs: number;

  /**
   * @param config - Validated principals configuration.
   * @param options - Injectable clock and the fallback token lifetime
   *   (used only for principals without their own `expiresAt`).
   */
  constructor(
    config: RemoteAuthConfig,
    options: { readonly now?: () => number; readonly defaultTtlMs: number },
  ) {
    this.#now = options.now ?? Date.now;
    this.#defaultTtlMs = options.defaultTtlMs;
    // Per-process salt: digests (and therefore sessions bound to them)
    // die with the process — restart invalidates everything derived.
    this.#salt = randomSalt();
    this.#digests = config.principals.map((principal) => ({
      principal,
      digest: digestToken(this.#salt, principal.token),
    }));
  }

  /**
   * Verifies a presented token against the server-side configuration.
   *
   * @param token - The token from the `Authorization: Bearer` header.
   * @returns The official `AuthInfo` (clientId = principal id).
   * @throws {OAuthError} `invalid_token` for unknown or expired tokens —
   *   the bearer helpers map it to the `401` challenge response.
   * @public
   */
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const now = this.#now();
    const presented = digestToken(this.#salt, token);
    let matched: RemotePrincipalConfig | undefined;
    // Compare every entry: no early return, so timing does not reveal
    // which (if any) principal matched.
    for (const entry of this.#digests) {
      if (timingSafeEqual(presented, entry.digest)) matched = entry.principal;
    }
    if (matched === undefined) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "invalid token");
    }
    if (matched.expiresAt !== undefined && matched.expiresAt <= now) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "token expired");
    }
    const expiresAtMs = matched.expiresAt ?? now + this.#defaultTtlMs;
    return {
      token,
      clientId: matched.principalId,
      scopes: [...matched.scopes],
      // The official helpers reject tokens without an expiry, so the
      // configured/derived absolute lifetime is always stamped here.
      expiresAt: Math.floor(expiresAtMs / 1000),
    };
  }
}

/** Salted token digest (raw tokens are never retained or compared directly). */
function digestToken(salt: Buffer, token: string): Buffer {
  return createHash("sha256").update(salt).update(token, "utf8").digest();
}

/** Fresh per-process salt. */
function randomSalt(): Buffer {
  return randomBytes(32);
}
