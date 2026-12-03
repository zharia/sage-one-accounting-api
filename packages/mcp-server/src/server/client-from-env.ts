import { SageConfigurationError, SageOneClient } from "@bytemoney/sage-one-accounting-api";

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
 * Reads (names only, values never logged or returned):
 *
 * - `SAGE_COMPANY_ID` — required, positive integer; the client is bound to
 *   exactly one company (M009 §8: no model-supplied company switching).
 * - `SAGE_API_KEY` **or** `SAGE_USERNAME` + `SAGE_PASSWORD` — required
 *   authentication (one of the two schemes).
 * - `SAGE_BASE_URL` — optional endpoint override.
 *
 * The SDK's own configuration reader never touches `process.env`; this is
 * the only environment-to-config mapping in the MCP package.
 *
 * @param env - Environment map (injectable for tests; defaults to `process.env`).
 * @returns The configured client, or `undefined` with safe problem descriptions.
 * @public
 */
export function createSageOneClientFromEnv(env: NodeJS.ProcessEnv = process.env): EnvClientResult {
  const problems: string[] = [];

  const companyIdRaw = env["SAGE_COMPANY_ID"];
  let companyId: number | undefined;
  if (companyIdRaw === undefined || companyIdRaw.trim() === "") {
    problems.push("SAGE_COMPANY_ID is not set");
  } else if (!/^\d+$/.test(companyIdRaw.trim()) || Number(companyIdRaw.trim()) <= 0) {
    problems.push("SAGE_COMPANY_ID is not a positive integer");
  } else {
    companyId = Number(companyIdRaw.trim());
  }

  const apiKey = env["SAGE_API_KEY"];
  const username = env["SAGE_USERNAME"];
  const password = env["SAGE_PASSWORD"];
  const hasApiKey = apiKey !== undefined && apiKey !== "";
  const hasUserPass =
    username !== undefined && username !== "" && password !== undefined && password !== "";
  if (!hasApiKey && !hasUserPass) {
    problems.push(
      "SAGE_API_KEY or both SAGE_USERNAME and SAGE_PASSWORD must be set for authentication",
    );
  }

  const baseUrl = env["SAGE_BASE_URL"];
  if (baseUrl !== undefined && baseUrl.trim() !== "" && problems.length === 0) {
    // Validate eagerly so an unusable URL is reported by name, not by a
    // thrown config error carrying the raw value.
    if (tryParseUrl(baseUrl.trim()) === undefined) {
      problems.push("SAGE_BASE_URL is not a valid URL");
    }
  }

  if (problems.length > 0 || companyId === undefined) {
    return { client: undefined, problems };
  }

  try {
    const client = new SageOneClient({
      companyId,
      ...(hasApiKey ? { apiKey } : {}),
      ...(hasUserPass ? { credentials: { username, password } } : {}),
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
