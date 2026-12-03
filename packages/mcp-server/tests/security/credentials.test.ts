/**
 * Security tests: credential provider and secret handling (M009-S03,
 * task 3).
 *
 * Proves credentials are resolved server-side only, that credential
 * material resists every accidental serialisation path, and that no
 * secret value ever appears in resolution problems, client-construction
 * problems or errors. Offline; fake environment values only — no real
 * credentials, no network.
 */
import { describe, expect, it } from "vitest";

import {
  CREDENTIAL_MATERIAL_REDACTED,
  CredentialMaterial,
  createLocalSecurityContext,
  LocalSingleOperatorCredentialProvider,
} from "../../src/security/index.js";
import { createSageOneClientFromEnv } from "../../src/server/client-from-env.js";

const API_KEY_SECRET = "unit-test-api-key-8f2b-secret";
const PASSWORD_SECRET = "unit-test-password-c71d-secret";
const USERNAME_VALUE = "unit-test-operator@example.test";

describe("LocalSingleOperatorCredentialProvider", () => {
  it("declares the explicit local single-operator mode", () => {
    const provider = new LocalSingleOperatorCredentialProvider({});
    expect(provider.mode).toBe("local-single-operator");
    expect(provider.id).toBe("local-single-operator-env");
  });

  it("resolves the API-key scheme server-side", () => {
    const provider = new LocalSingleOperatorCredentialProvider({
      SAGE_COMPANY_ID: "42",
      SAGE_API_KEY: API_KEY_SECRET,
    });
    const resolution = provider.resolve();
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) return;
    expect(resolution.providerId).toBe("local-single-operator-env");
    expect(resolution.companyId).toBe(42);
    expect(resolution.material.kind).toBe("apiKey");
    // Positive control: the secret really is inside the material…
    expect(resolution.material.toClientAuth()).toEqual({ apiKey: API_KEY_SECRET });
  });

  it("resolves the username/password scheme server-side", () => {
    const provider = new LocalSingleOperatorCredentialProvider({
      SAGE_COMPANY_ID: "42",
      SAGE_USERNAME: USERNAME_VALUE,
      SAGE_PASSWORD: PASSWORD_SECRET,
    });
    const resolution = provider.resolve();
    expect(resolution.ok).toBe(true);
    if (!resolution.ok) return;
    expect(resolution.material.kind).toBe("userPass");
    expect(resolution.material.toClientAuth()).toEqual({
      credentials: { username: USERNAME_VALUE, password: PASSWORD_SECRET },
    });
  });

  it("reports missing configuration by variable name only", () => {
    const missingCompany = new LocalSingleOperatorCredentialProvider({}).resolve();
    expect(missingCompany.ok).toBe(false);
    if (missingCompany.ok) return;
    expect(missingCompany.problems).toContain("SAGE_COMPANY_ID is not set");

    const missingAuth = new LocalSingleOperatorCredentialProvider({
      SAGE_COMPANY_ID: "1",
    }).resolve();
    expect(missingAuth.ok).toBe(false);
    if (missingAuth.ok) return;
    expect(missingAuth.problems.join(" ")).toContain("SAGE_API_KEY");
  });

  it("never includes environment values in problems", () => {
    const resolution = new LocalSingleOperatorCredentialProvider({
      SAGE_COMPANY_ID: "not-a-company",
      SAGE_API_KEY: API_KEY_SECRET,
      SAGE_USERNAME: USERNAME_VALUE,
      SAGE_PASSWORD: PASSWORD_SECRET,
    }).resolve();
    expect(resolution.ok).toBe(false);
    if (resolution.ok) return;
    const text = resolution.problems.join(" ");
    expect(text).not.toContain(API_KEY_SECRET);
    expect(text).not.toContain(PASSWORD_SECRET);
    expect(text).not.toContain(USERNAME_VALUE);
    expect(text).not.toContain("not-a-company");
  });
});

describe("CredentialMaterial redaction", () => {
  it("yields only [REDACTED] through every serialisation path", () => {
    const material = CredentialMaterial.fromApiKey(API_KEY_SECRET);

    expect(material.toJSON()).toBe(CREDENTIAL_MATERIAL_REDACTED);
    expect(JSON.stringify(material)).toBe(`"${CREDENTIAL_MATERIAL_REDACTED}"`);
    expect(String(material)).toBe(CREDENTIAL_MATERIAL_REDACTED);
    expect(`${material}`).toBe(CREDENTIAL_MATERIAL_REDACTED);
    expect(JSON.stringify({ material })).toBe(`{"material":"${CREDENTIAL_MATERIAL_REDACTED}"}`);
    expect(JSON.stringify([material])).toBe(`["${CREDENTIAL_MATERIAL_REDACTED}"]`);
  });

  it("keeps no enumerable own keys (spread and Object.keys leak nothing)", () => {
    const material = CredentialMaterial.fromUserPassword(USERNAME_VALUE, PASSWORD_SECRET);
    expect(Object.keys(material)).toEqual([]);
    expect({ ...material }).toEqual({});
    expect(JSON.stringify({ ...material })).toBe("{}");
  });

  it("resists util.inspect-style formatting used by loggers", () => {
    const material = CredentialMaterial.fromApiKey(API_KEY_SECRET);
    // Node logs objects via JSON-ish inspection of own enumerable props:
    // none exist, and the custom toJSON/toString are the only string paths.
    const inspected = JSON.stringify(Object.getOwnPropertyNames(material));
    expect(inspected).toBe("[]");
    expect(String(material)).not.toContain(API_KEY_SECRET);
  });
});

describe("server-side resolution wiring", () => {
  it("links the local context to the credential provider id", () => {
    const env: NodeJS.ProcessEnv = {
      SAGE_COMPANY_ID: "42",
      SAGE_API_KEY: API_KEY_SECRET,
    };
    const provider = new LocalSingleOperatorCredentialProvider(env);
    const resolution = provider.resolve();
    expect(resolution.ok).toBe(true);

    const { context } = createLocalSecurityContext(env);
    expect(context?.credentialProviderId).toBe(resolution.ok ? resolution.providerId : "");
    expect(context?.binding.companyId).toBe(resolution.ok ? resolution.companyId : -1);
  });

  it("builds the SDK client without surfacing secrets in problems", () => {
    const good = createSageOneClientFromEnv({
      SAGE_COMPANY_ID: "42",
      SAGE_API_KEY: API_KEY_SECRET,
    });
    expect(good.client).toBeDefined();
    expect(good.problems).toEqual([]);
    expect(good.client?.config.companyId).toBe(42);

    const badUrl = createSageOneClientFromEnv({
      SAGE_COMPANY_ID: "42",
      SAGE_API_KEY: API_KEY_SECRET,
      // Malformed scheme: `new URL` rejects it, and the raw value embeds
      // the secret — proving problems echo neither.
      SAGE_BASE_URL: `ht tp://${API_KEY_SECRET}`,
    });
    expect(badUrl.client).toBeUndefined();
    expect(badUrl.problems).toContain("SAGE_BASE_URL is not a valid URL");
    // The malformed URL (which embeds the secret) is never echoed.
    expect(badUrl.problems.join(" ")).not.toContain(API_KEY_SECRET);
  });

  it("never embeds credential material in client-construction failures", () => {
    const result = createSageOneClientFromEnv({
      SAGE_COMPANY_ID: "42",
      SAGE_API_KEY: API_KEY_SECRET,
      SAGE_BASE_URL: "definitely-not-a-url",
    });
    expect(result.client).toBeUndefined();
    const text = result.problems.join(" ");
    expect(text).not.toContain(API_KEY_SECRET);
    expect(text).not.toContain("definitely-not-a-url");
  });
});
