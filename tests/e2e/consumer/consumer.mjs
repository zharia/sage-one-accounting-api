/**
 * Consumer-level end-to-end check (M008 WP008.6 §5.6.4).
 *
 * This file runs in a *separate throwaway project* that installs the packed
 * npm tarball (`pnpm pack` output) — it never imports repository source.
 * Everything below therefore exercises the published surface only: package
 * name, `exports` map, emitted `dist/`, public types at runtime.
 *
 * Distinct from `tests/live/`: the transport is a controlled mock fetch, so
 * no network call reaches the Sage API. Live verification is WP008.4.
 *
 * Exits non-zero on any failed assertion; prints `E2E_CONSUMER_OK` on success.
 */

import assert from "node:assert/strict";

import {
  DEFAULT_BASE_URL,
  SageApiError,
  SageAuthenticationError,
  SageNotFoundError,
  SageOneClient,
  SageResponseError,
  SageValidationError,
} from "@bytemoney/sage-one-accounting-api";

const API_KEY = "{00000000-0000-0000-0000-000000000001}";
const USERNAME = "e2e-consumer@example.com";
const PASSWORD = "correct-horse-battery-staple";

/** Every request the SDK performs, in order. */
const calls = [];

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Controlled transport: maps Sage routes to canned responses. */
async function mockFetch(url, init) {
  const parsed = new URL(url);
  calls.push({ url: parsed, init, path: parsed.pathname });

  const path = parsed.pathname;
  const byId = path.match(/\/Customer\/Get\/([^/]+)$/);

  if (path.endsWith("/Login/Validate")) {
    const body = JSON.parse(init.body ?? "{}");
    const ok = body.Username === USERNAME && body.Password === PASSWORD;
    return ok ? jsonResponse(200, true) : jsonResponse(401, { Message: "Unauthorized" });
  }
  if (path.endsWith("/Customer/Get") && byId === null) {
    return jsonResponse(200, {
      TotalResults: 1,
      ReturnedResults: 1,
      Results: [{ ID: 7, Name: "Acme (Pty) Ltd", Active: true, Balance: 123.45 }],
    });
  }
  if (byId !== null) {
    const id = byId[1];
    if (id === "404") return jsonResponse(404, { Message: "Customer not found" });
    if (id === "401") return jsonResponse(401, { Message: "Unauthorized" });
    if (id === "500") return jsonResponse(500, { Message: "Unexpected server error" });
    if (id === "999") return jsonResponse(200, { Name: 12345 }); // Name must be a string
    return jsonResponse(200, { ID: Number(id), Name: "Acme (Pty) Ltd", Active: true });
  }
  if (path.endsWith("/Customer/Save")) {
    return jsonResponse(500, { Message: "persist failed" });
  }
  return jsonResponse(404, { Message: `Unmocked route: ${path}` });
}

const client = new SageOneClient({
  credentials: { username: USERNAME, password: PASSWORD },
  apiKey: API_KEY,
  companyId: 4242,
  // Retry budget is enabled on purpose: financial mutations must still never
  // auto-retry (spec §10.1), which we assert below by counting transport calls.
  retry: { enabled: true, maxAttempts: 3, baseDelayMs: 1 },
  scheduler: { minIntervalMs: 0 }, // pacing is a real-time safeguard; no wall-clock waits here
  transport: { fetch: mockFetch },
  logging: { enabled: false },
});

// 1. Authentication against a controlled mock equivalent -------------------
const auth = await client.verifyAuthentication();
assert.equal(auth.authenticated, true);
assert.match(calls.at(-1).path, /\/Login\/Validate$/);

// 2. Representative domain service + auth injection on the wire -------------
const page = await client.customers.list();
assert.equal(page.TotalResults, 1);
assert.equal(page.Results.length, 1);
assert.equal(page.Results[0].Name, "Acme (Pty) Ltd");

const listCall = calls.at(-1);
assert.equal(listCall.url.searchParams.get("apikey"), API_KEY);
assert.equal(listCall.url.searchParams.get("CompanyId"), "4242");
assert.match(new Headers(listCall.init.headers).get("authorization") ?? "", /^Basic /);
assert.equal(listCall.url.origin + "", new URL(DEFAULT_BASE_URL).origin + "");

// 3. Single-resource read: returned model validated and usable -------------
const customer = await client.customers.get(4242);
assert.equal(customer.ID, 4242);
assert.equal(typeof customer.Name, "string");
assert.equal(customer.Active, true);

// 4. Response validation: malformed 2xx rejects with a typed SDK error ------
await assert.rejects(
  () => client.customers.get(999),
  (error) =>
    error instanceof SageResponseError &&
    Array.isArray(error.details) &&
    error.details.length > 0 &&
    String(error.details[0].path).includes("Name"),
  "malformed 2xx body must surface SageResponseError",
);

// 5. HTTP error propagation: 404 -> typed not-found -------------------------
await assert.rejects(
  () => client.customers.get(404),
  (error) => error instanceof SageNotFoundError && /404/.test(error.message),
);

// 6. HTTP error propagation: 500 -> typed API error ------------------------
await assert.rejects(
  () => client.customers.get(500),
  (error) => error instanceof SageApiError,
);

// 7. HTTP error propagation: 401 -> typed auth error, secrets never leak ---
await assert.rejects(
  () => client.customers.get(401),
  (error) =>
    error instanceof SageAuthenticationError &&
    !JSON.stringify({ message: error.message, status: error.status }).includes(PASSWORD) &&
    !String(error.message).includes(PASSWORD),
);
let authError = null;
const badClient = new SageOneClient({
  credentials: { username: USERNAME, password: "wrong-password-xyz" },
  apiKey: API_KEY,
  companyId: 4242,
  scheduler: { minIntervalMs: 0 },
  transport: { fetch: mockFetch },
  logging: { enabled: false },
});
try {
  await badClient.verifyAuthentication();
} catch (error) {
  authError = error;
}
assert.ok(authError instanceof SageAuthenticationError, "bad credentials must reject");
const serialisedAuthError = JSON.stringify(authError, Object.getOwnPropertyNames(authError));
assert.ok(
  !serialisedAuthError.includes("wrong-password-xyz"),
  "password must never appear in an error payload",
);
await badClient.shutdown();

// 8. Request validation happens before any network call ---------------------
const beforeInvalid = calls.length;
await assert.rejects(
  () => client.customers.save({ Name: 12345 }),
  (error) => error instanceof SageValidationError,
);
assert.equal(calls.length, beforeInvalid, "invalid request must not reach the transport");

// 9. Financial mutation never auto-retried (spec §10.1) ---------------------
const beforeSave = calls.filter((call) => call.path.endsWith("/Customer/Save")).length;
await assert.rejects(
  () => client.customers.save({ Name: "E2E New Customer" }),
  (error) => error instanceof SageApiError && /500/.test(error.message),
);
const saveCalls = calls.filter((call) => call.path.endsWith("/Customer/Save")).length;
assert.equal(
  saveCalls - beforeSave,
  1,
  "financial mutation must produce exactly one transport call",
);

// 10. Graceful shutdown ------------------------------------------------------
const snapshot = client.schedulerSnapshot();
assert.equal(typeof snapshot.running, "boolean");
await client.shutdown();
assert.equal(client.schedulerSnapshot().running, false);

console.log("E2E_CONSUMER_OK");
