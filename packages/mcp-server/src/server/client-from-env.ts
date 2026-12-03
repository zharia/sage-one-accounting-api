import { SageConfigurationError, SageOneClient } from "@bytemoney/sage-one-accounting-api";

import {
  LocalSingleOperatorCredentialProvider,
  type CredentialResolution,
} from "../security/credentials.js";

/**
 * Result of {@link createSageOneClientFromEnv}.
 *
 * `problems` names environment variables (and their rules) only — never
 * their values — so it is safe to write to stderr or test fixtures.
 *
 * @public
 */
export type EnvClientResult =
  | {
      readonly client: SageOneClient;
      readonly problems: readonly [];
    }
  | {
      readonly client: undefined;
      readonly problems: readonly string[];
    };

/**
 * Builds the real {@link SageOneClient} from the repository-standard
 * environment variables, or reports why it could not be built.
 *
 * Credential resolution is delegated to the server-side
 * {@link LocalSingleOperatorCredentialProvider} (M009-S03, task 3): it
 * reads (names only, values never logged or returned):
 *
 * - `SAGE_COMPANY_ID` — required, positive integer; the client is bound
 *   to exactly one company (M009 §8: no model-supplied company switching).
 * - `SAGE_API_KEY` **or** `SAGE_USERNAME` + `SAGE_PASSWORD` — required
 *   authentication (one of the two schemes).
 *
 * This function additionally validates `SAGE_BASE_URL` (optional
 * endpoint override) and constructs the client from the resolved
 * credential material — the material itself never leaves this call.
 *
 * The SDK's own configuration reader never touches `process.env`; the
 * environment-to-config mapping lives in the credential provider plus
 * this function only.
 *
 * @param env - Environment map (injectable for tests; defaults to `process.env`).
 * @returns The configured client, or `undefined` with safe problem descriptions.
 * @public
 */
export function createSageOneClientFromEnv(env: NodeJS.ProcessEnv = process.env): EnvClientResult {
  const resolution: CredentialResolution = new LocalSingleOperatorCredentialProvider(env).resolve();
  if (!resolution.ok) {
    return { client: undefined, problems: resolution.problems };
  }
  const problems: string[] = [];

  const baseUrl = env["SAGE_BASE_URL"];
  if (baseUrl !== undefined && baseUrl.trim() !== "") {
    // Validate eagerly so an unusable URL is reported by name, not by a
    // thrown config error carrying the raw value.
    if (tryParseUrl(baseUrl.trim()) === undefined) {
      problems.push("SAGE_BASE_URL is not a valid URL");
    }
  }

  if (problems.length > 0) {
    return { client: undefined, problems };
  }

  try {
    const client = new SageOneClient({
      companyId: resolution.companyId,
      ...resolution.material.toClientAuth(),
      ...(baseUrl !== undefined && baseUrl.trim() !== "" ? { baseUrl: baseUrl.trim() } : {}),
    });
    return { client, problems: [] };
  } catch (cause) {
    // Never forward the raw cause: report the stable configuration field
    // when the SDK identified one, otherwise a generic message.
    if (cause instanceof SageConfigurationError) {
      const field = cause.fieldPath;
      problems.push(
        field !== undefined && field !== ""
          ? `Sage client configuration rejected at "${field}"`
          : "Sage client configuration rejected",
      );
    } else {
      problems.push("Sage client could not be constructed");
    }
    return { client: undefined, problems };
  }
}

/** Parses a URL, returning `undefined` instead of throwing. */
function tryParseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
