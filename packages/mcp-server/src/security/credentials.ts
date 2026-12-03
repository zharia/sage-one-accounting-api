/**
 * Credential-provider abstraction (M009-S03, task 3).
 *
 * Credentials are resolved **server-side only**: the capability layer
 * never sees a provider, a resolution or a secret — a tool caller has no
 * code path that can retrieve credential material (the guard passes only
 * the constructed client downstream).
 *
 * The one shipped provider is the explicit **local single-operator**
 * provider: it reads the repository-standard `SAGE_*` environment of a
 * single operator's machine. It is deliberately *not* a hosted
 * multi-tenant design — no per-tenant credential store, no ambient
 * credentials, no secret injection from tool arguments
 * (`docs/mcp/security.md`).
 *
 * Secret-handling guarantees:
 *
 * - {@link CredentialMaterial} keeps its values in true JS private
 *   fields: they are absent from `Object.keys`, spread, `JSON.stringify`
 *   and template interpolation;
 * - `JSON.stringify(material)` and `String(material)` both yield
 *   `[REDACTED]`, so accidental logging of the object cannot leak;
 * - resolution problems name environment variables and rules only —
 *   never values.
 */

import type { SecurityMode } from "./types.js";

/** Placeholder emitted whenever credential material is stringified. */
export const CREDENTIAL_MATERIAL_REDACTED = "[REDACTED]";

/**
 * Opaque container for resolved credential secrets.
 *
 * Values are readable through getters for the sole purpose of building
 * the SDK client configuration inside this package; the object itself
 * resists accidental serialisation.
 *
 * @public
 */
export class CredentialMaterial {
  #apiKey: string | undefined;
  #username: string | undefined;
  #password: string | undefined;
  #kind: "apiKey" | "userPass";

  private constructor(kind: "apiKey" | "userPass") {
    this.#kind = kind;
  }

  /**
   * @param apiKey - Sage API key secret.
   * @returns Material wrapping the API-key scheme.
   * @public
   */
  static fromApiKey(apiKey: string): CredentialMaterial {
    const material = new CredentialMaterial("apiKey");
    material.#apiKey = apiKey;
    return material;
  }

  /**
   * @param username - Sage account username.
   * @param password - Sage account password secret.
   * @returns Material wrapping the username/password scheme.
   * @public
   */
  static fromUserPassword(username: string, password: string): CredentialMaterial {
    const material = new CredentialMaterial("userPass");
    material.#username = username;
    material.#password = password;
    return material;
  }

  /** Which authentication scheme this material carries. @public */
  get kind(): "apiKey" | "userPass" {
    return this.#kind;
  }

  /**
   * Reads the secrets back out **once**, to build the SDK client
   * configuration. This is the only code path that materialises the
   * values; every other view of the material (string, JSON, spread)
   * yields `[REDACTED]` or nothing.
   *
   * @returns The authentication fragment for `new SageOneClient(...)`.
   * @throws {Error} Only if the material was built inconsistently
   * (message carries no secret).
   * @public
   */
  toClientAuth(): { apiKey: string } | { credentials: { username: string; password: string } } {
    if (this.#kind === "apiKey" && this.#apiKey !== undefined && this.#apiKey !== "") {
      return { apiKey: this.#apiKey };
    }
    if (
      this.#username !== undefined &&
      this.#username !== "" &&
      this.#password !== undefined &&
      this.#password !== ""
    ) {
      return { credentials: { username: this.#username, password: this.#password } };
    }
    /* c8 ignore next 2 -- constructors keep this unreachable */
    throw new Error("credential material is incomplete");
  }

  /** Never emit secrets: `JSON.stringify(material)` is `"[REDACTED]"`. */
  toJSON(): string {
    return CREDENTIAL_MATERIAL_REDACTED;
  }

  /** Never emit secrets: `` `${material}` `` is `[REDACTED]`. */
  toString(): string {
    return CREDENTIAL_MATERIAL_REDACTED;
  }
}

/** Successful credential resolution. @public */
export interface ResolvedCredentials {
  readonly ok: true;
  /** Non-secret provider identifier (recorded on the security context). */
  readonly providerId: string;
  /** Company the credentials are bound to. */
  readonly companyId: number;
  /** Credential secrets; consumed once to build the SDK client. */
  readonly material: CredentialMaterial;
}

/** Failed credential resolution; `problems` name variables, never values. @public */
export interface FailedCredentialResolution {
  readonly ok: false;
  readonly problems: readonly string[];
}

/** Result of {@link CredentialProvider.resolve}. @public */
export type CredentialResolution = ResolvedCredentials | FailedCredentialResolution;

/**
 * Server-side source of credential secrets.
 *
 * Implementations must never expose secrets through their identifier,
 * problems or any value other than the {@link CredentialMaterial} handed
 * to client construction.
 *
 * @public
 */
export interface CredentialProvider {
  /** Non-secret, stable provider identifier. */
  readonly id: string;
  /** Deployment mode this provider belongs to. */
  readonly mode: SecurityMode;
  /** Resolves credentials from the provider's server-side source. */
  resolve(): CredentialResolution;
}

/**
 * Explicit local single-operator credential provider.
 *
 * Reads (names only in any message):
 *
 * - `SAGE_COMPANY_ID` — required, positive integer;
 * - `SAGE_API_KEY` **or** `SAGE_USERNAME` + `SAGE_PASSWORD`;
 * - `SAGE_BASE_URL` is *not* read here (endpoint concerns belong to
 *   client construction, `server/client-from-env.ts`).
 *
 * This is a local developer/operations configuration, not a hosted
 * multi-tenant credential store: exactly one credential set exists per
 * process, resolved from the process environment before any capability
 * can run.
 *
 * @public
 */
export class LocalSingleOperatorCredentialProvider implements CredentialProvider {
  /** Non-secret provider identifier recorded on security contexts. */
  readonly id = "local-single-operator-env";
  /** Only mode this provider supports. */
  readonly mode: SecurityMode = "local-single-operator";

  readonly #env: NodeJS.ProcessEnv;

  /**
   * @param env - Environment map (injectable for tests; defaults to `process.env`).
   */
  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.#env = env;
  }

  /**
   * Resolves the local credential set, or reports why it is missing.
   *
   * @returns Credentials on success; safe problem descriptions otherwise.
   * @public
   */
  resolve(): CredentialResolution {
    const problems: string[] = [];

    const companyRaw = this.#env["SAGE_COMPANY_ID"];
    let companyId: number | undefined;
    if (companyRaw === undefined || companyRaw.trim() === "") {
      problems.push("SAGE_COMPANY_ID is not set");
    } else if (!/^\d+$/.test(companyRaw.trim()) || Number(companyRaw.trim()) <= 0) {
      problems.push("SAGE_COMPANY_ID is not a positive integer");
    } else {
      companyId = Number(companyRaw.trim());
    }

    const apiKey = this.#env["SAGE_API_KEY"];
    const username = this.#env["SAGE_USERNAME"];
    const password = this.#env["SAGE_PASSWORD"];
    const hasApiKey = apiKey !== undefined && apiKey !== "";
    const hasUserPass =
      username !== undefined && username !== "" && password !== undefined && password !== "";
    if (!hasApiKey && !hasUserPass) {
      problems.push(
        "SAGE_API_KEY or both SAGE_USERNAME and SAGE_PASSWORD must be set for authentication",
      );
    }

    if (problems.length > 0 || companyId === undefined) {
      return { ok: false, problems };
    }

    if (hasApiKey && apiKey !== undefined) {
      return {
        ok: true,
        providerId: this.id,
        companyId,
        material: CredentialMaterial.fromApiKey(apiKey),
      };
    }
    if (hasUserPass && username !== undefined && password !== undefined) {
      return {
        ok: true,
        providerId: this.id,
        companyId,
        material: CredentialMaterial.fromUserPassword(username, password),
      };
    }
    /* c8 ignore next -- unreachable: problems would be non-empty above */
    return { ok: false, problems };
  }
}
