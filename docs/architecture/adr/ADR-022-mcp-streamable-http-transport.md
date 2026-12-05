# ADR-022: MCP Streamable HTTP — gate in front of the shared factory, server-side principals, application sessions

- **Status:** accepted
- **Date:** 2026-12-05
- **Milestone:** M009-S05

## Context

M009-S01…S04 built the MCP package on the stdio transport with one server
factory (`createSageMcpServer`), a fail-closed capability guard
(ADR-020) and controlled mutations (ADR-021). M009-S05 adds a remote
transport. The repository rules that shape this decision:

- the **same** capability registry and authorization pipeline must serve
  stdio and Streamable HTTP (sprint DoD);
- remote mode may now be enabled (S03 security is accepted), but stdio
  behaviour must not change;
- never invent MCP APIs: everything used here was read out of the shipped
  `@modelcontextprotocol/server@2.4.0` / `@modelcontextprotocol/client@2.4.0`
  `.d.mts`, or out of the official specification.

### Official sources (access dates)

| Source | URL / location | Accessed |
|---|---|---|
| MCP specification, *Streamable HTTP* (current revision `2026-07-28`) | `https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md` | 2026-12-04 |
| MCP specification, *Streamable HTTP* (revision `2025-06-18`, the `legacy` era) | `https://modelcontextprotocol.io/specification/2025-06-18/basic/transports` | 2026-12-04 |
| MCP specification index | `https://modelcontextprotocol.io/llms.txt` | 2026-12-04 |
| Shipped server typings (`createMcpHandler`, `McpHttpHandler`, `McpRequestContext`, `AuthInfo`, `OAuthTokenVerifier`, `verifyBearerToken`, `bearerAuthChallengeResponse`, `validateHostHeader`, `validateOriginHeader`, `hostHeaderValidationResponse`, `originValidationResponse`, `localhostAllowed*`, `DEFAULT_MAX_REQUEST_BODY_SIZE`) | `node_modules/@modelcontextprotocol/server@2.4.0/dist/index.d.mts` | 2026-12-04 |
| Shipped client typings (`Client`, `StreamableHTTPClientTransport`, `StreamableHTTPClientTransportOptions.fetch`, `AuthProvider.token`) | `node_modules/@modelcontextprotocol/client@2.4.0/dist/index.d.mts` | 2026-12-05 |

### Protocol facts that constrain the design

From the `2026-07-28` revision (the modern era the shipped server targets
by default): protocol-level sessions were **removed** — there is no `GET`
stream endpoint, no resumability, and `Mcp-Session-Id` must not be minted
or echoed; `GET`/`DELETE` on the endpoint answer `405`. The `2025-06-18`
revision (served through the shipped `legacy: 'stateless'` leg) *did* have
optional sessions. Both eras require: single `POST` endpoint,
`Accept: application/json, text/event-stream`, `Origin` validation on every
incoming connection, and host validation against DNS rebinding.

## Problem

Serve authenticated remote MCP with:

1. identical approved capabilities and guard semantics to stdio;
2. authentication, session, tenant and company binding enforced
   **server-side** — nothing a model or client sends can widen authority;
3. deployment controls (origin/host, body size, timeouts, per-principal
   throttling) the SDK deliberately leaves to the host;
4. health/readiness, graceful shutdown and redacted telemetry;
5. no dependence on the transport to weaken stdio.

## Options considered

1. **`@modelcontextprotocol/node`'s `toNodeHandler`.** Rejected: that
   package's highest published line is `2.1.2`, mismatched against the
   pinned `@modelcontextprotocol/server@2.4.0`; mixing SDK lines would risk
   protocol/schema drift (ADR-019 pins one SDK line).
2. **Sessionful 2025 wiring (own `WebStandardStreamableHTTPServerTransport`
   with `sessionIdGenerator`).** Rejected: it serves the retired session
   model, and the modern revision explicitly forbids minting
   `Mcp-Session-Id` — the deployment would advertise behaviour the current
   protocol disallows.
3. **A hand-written JSON-RPC HTTP server.** Rejected: it would re-implement
   protocol negotiation, and — more importantly — would give a second,
   independently-evolving capability/authorization path, breaking the DoD.
4. **Official `createMcpHandler(factory, …)` as the inner handler behind our
   own gate (chosen).** One official fetch-face handler owns protocol
   handling for both the modern envelope and the stateless 2025 leg; the
   gate owns only host concerns.

## Decision

### 1. One factory, two transports

`createSageMcpHttpHandler` builds
`createMcpHandler(options.factory, { legacy: "stateless", maxRequestBodySize, onerror })`
and passes it the **same** `createSageMcpServer` factory stdio uses
(`run-stdio.ts`, `run-http.ts`). Capability registry, guard, permission
registry and audit schema are therefore literally one code path; a test
asserts the HTTP `tools/list` equals the registry constant set that the
stdio protocol tests assert.

### 2. The gate ladder (in order, every request)

1. `Host` validation — official `validateHostHeader` rules. When the header
   is absent (HTTP/2 `:authority`, fetch-face `Request`) the URL host is
   used; the allowlist check is identical either way.
2. `Origin` validation — official `originValidationResponse` (spec MUST).
3. Routing: `/healthz`, `/readyz`, MCP endpoint, else `404`.
4. Draining: `503` on the MCP endpoint while shutting down.
5. Global gate rate bound (pre-auth flood control) → `429` + `Retry-After`.
6. Body bound (`413`) and `Content-Type` (`415`).
7. Bearer authentication via the official `verifyBearerToken` +
   `bearerAuthChallengeResponse` pair → `401`/`403` with
   `WWW-Authenticate`; no unauthenticated request reaches a capability.
8. Trusted context resolution stamped onto `authInfo.extra`.
9. Session decision (`Sage-Session-Id`, below).
10. Dispatch through the official handler under a hard time-to-response
    bound (`504` on timeout).
11. One redacting telemetry line per request (method, path, status,
    duration, reason — never credentials or bodies).

### 3. Remote authentication: server-side principals file

`SAGE_MCP_REMOTE_PRINCIPALS_FILE` points at a JSON array of
`{ token, principalId, tenantId, companyId, scopes, expiresAt? }`,
validated by `parseRemotePrincipals` against `SAGE_COMPANY_ID`
(**one company per deployment**, mismatch refused at load). The request
only proves possession of a token: principal, tenant, company and scopes
come from server-side configuration, never from headers, bodies or model
output — the milestone's load-bearing rule. Tokens are held as salted
SHA-256 digests and compared in a full loop with `timingSafeEqual`; no
configured or presented token is ever logged, returned or embedded in an
error. `RemoteBearerTokenVerifier` implements the official
`OAuthTokenVerifier` seam so parsing, expiry and scope enforcement stay
SDK code (`AuthInfo.expiresAt` is seconds; the verifier always stamps it).

New `SecurityMode = "local-single-operator" | "remote-http"` and
`CompanyBindingSource += "remote-principal-config"`.

### 4. Sessions are an *application* control, not a protocol one

The modern revision removed protocol sessions, but M009 requires session
lifecycle controls. They are implemented in a custom `Sage-Session-Id`
header (never `Mcp-Session-Id`):

- ids are server-minted (`randomBytes(24)`); a client-supplied id is
  **never adopted** — fixation is structurally impossible, an unknown id
  simply yields a fresh session;
- a session binds to a salted token fingerprint plus principal/tenant/
  company; a mismatch answers `403` (reuse across principals or tenants,
  company change);
- idle + absolute TTLs, bounded map with least-recently-active eviction,
  per-handler fingerprint salt, swept on every presentation;
- optional by design: a client that never sends it stays on the stateless
  path (still bearer-authenticated), so the official client interop is
  unaffected.

### 5. Context flow and throttling

The gate resolves the trusted `SecurityContext`
(`mode: "remote-http"`, expiry = session absolute lifetime or the
principal's own) and stamps it into `authInfo.extra`; the factory reads it
with `remoteSecurityContextFromAuth(ctx.authInfo)`. An absent context means
every capability denies `NOT_CONFIGURED` — never a local fallback.

Rate limiting has two layers: a global gate bucket (pre-auth) and a
`PrincipalKeyedRateLimiter` shared across requests, sliced per principal
through the existing `CapabilityDeps.rateLimiter` seam — one principal
exhausting its window never throttles another (per-principal half of
TD-014; cross-process coordination stays TD-009).

### 6. Host adapter, lifecycle, telemetry

`src/http/node-adapter.ts` is a deliberately minimal `node:http` ↔
`Request`/`Response` bridge (bounded body read, streaming/SSE write,
abort on client disconnect) — written because of the version mismatch in
option 1, not instead of the official handler. `run-http.ts` resolves
configuration **first and fails closed** (no principals file → no
listener), then the client, then builds gate + listener; SIGINT/SIGTERM
drain (`/readyz` → `503`, new MCP traffic refused), close in-flight
exchanges, shut the client down, exit 0. Health: `/healthz` = liveness,
`/readyz` = configuration + not draining.

### 7. TLS and scope

TLS is terminated at the reverse proxy; the listener defaults to
`127.0.0.1` and must be changed deliberately. Deployments are
**single-company**: multiple principals/tenants are supported, all bound
to the one `SAGE_COMPANY_ID`. A multi-company client pool is explicitly
out of scope.

## Rationale

- **Reuse the official handler for protocol, own only host concerns.**
  Protocol negotiation, era classification, content negotiation and
  JSON-RPC framing stay upstream code; the gate's ladder is small, ordered
  and testable.
- **One factory is the DoD.** Because the factory is passed through rather
  than re-implemented, capability parity is structural, not a test
  convention (the tests still check it).
- **Server-side principals** keep the authority surface identical to stdio:
  configuration is the only source of identity, and the credential itself
  never leaves the server process.
- **Custom session header** delivers the required session lifecycle without
  contradicting the current protocol's removal of `Mcp-Session-Id`.
- **Fail-closed startup** mirrors the local mode's `NOT_CONFIGURED`
  posture: an unusable configuration produces no listener at all.

## Consequences

- Remote mode requires TLS at a reverse proxy, an allowlisted
  `Host`/`Origin` and a principals file; documented in
  `docs/mcp/deployment.md`.
- The adapter is hand-written, so it carries its own tests
  (`tests/http/node-adapter.test.ts`) and is deliberately small.
- The gate's `413` path abandons an undici tee reader instead of awaiting
  `cancel()` (undici hangs on tee cancellation) — behaviour covered by test.
- Sessions are per-process and die with the restart; multi-process
  deployments need a shared store (technical debt).
- Rate windows are per-process (TD-009/TD-014 remain open).
- Evidence stays `fixture-verified`: all remote tests run in-process with
  injected `fetch` and fake clocks; live Sage traffic is still 0 until
  WP008.4.

## Rejected alternatives

- `@modelcontextprotocol/node` adapter (SDK version mismatch, option 1).
- Protocol sessions / `Mcp-Session-Id` (removed by the current spec).
- Client-supplied principal, tenant or company in headers or tool
  arguments (would move authorization into untrusted material).
- Minting sessions from a client-provided id (session fixation).
- A per-request local security fallback when the remote context is missing
  (would silently downgrade remote requests to local authority).

## Status

accepted — 2026-12-05 (M009-S05).
