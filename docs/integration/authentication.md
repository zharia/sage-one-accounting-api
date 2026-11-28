# Authentication guide

> **Status: implemented; contract-verified, live confirmation pending (WP008.4).** Auth was discovered and verified in M002 from Sage's Developer Program page and `/api/2.0.0/help`: `Authorization: Basic <base64(username:password)>` (153 of 162 services), `apikey` query parameter, `CompanyId` query parameter. The SDK applies all three on every request (`src/auth/`). What has *not* yet happened is a live call against the real API (WP008.4 / TD-006). Full details: `docs/api/authentication.md`.

## Usage

```typescript
const sage = new SageOneClient({
  credentials: { username, password },
  companyId,
});

// or custom implementation
const sage = new SageOneClient({
  authenticator: myAuthenticator, // implements SageAuthenticator
});
```

## Guarantees (binding regardless of mechanism)

- Credentials supplied by your application — never hard-coded, never read from env implicitly.
- Never logged, never exposed in errors or debug output.
- Concurrent requests share authentication safely (single-flight — no duplicate logins).
- Custom `SageAuthenticator` implementations supported.

## Verification operation

`client.verifyAuthentication()` issues `POST /Login/Validate` (single-flight) — usable as a startup health check. It confirms the credentials are accepted by the live service when you call it; the SDK's own suite does not make that call (WP008.4).

## What you should NOT assume

- No OAuth — Sage documents Basic + API key only.
- No token format/lifetime: the mechanism is stateless request auth, not a session token.
- Do not build retry-on-401 logic: 401 means bad credentials; the SDK surfaces `SageAuthenticationError` and does not retry.
