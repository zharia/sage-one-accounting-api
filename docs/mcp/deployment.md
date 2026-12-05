# MCP remote deployment (Streamable HTTP)

> **Status:** implemented (M009-S05). Evidence is **`fixture-verified`**: every
> remote control is covered by in-process tests with injected `fetch` and fake
> clocks (`packages/mcp-server/tests/http/`); **no remote deployment has been
> exercised against live Sage traffic (live = 0 until WP008.4)**. The package
> stays `private: true` — production publication is blocked until M008 is
> accepted or a documented exception is approved.

This document is the operator-facing contract for running
`@bytemoney/sage-one-accounting-mcp` over the **Streamable HTTP** transport.
The design and its official-specification sources are recorded in
[ADR-022](../architecture/adr/ADR-022-mcp-streamable-http-transport.md); the
security model, threat model and audit contract are in
[`security.md`](security.md).

## 1. Transports

| Transport | Selection | Use |
|---|---|---|
| **stdio** (default) | no flags/env | Local single-operator use from an MCP client on the same machine. Behaviour unchanged from previous releases. |
| **Streamable HTTP** | `SAGE_MCP_TRANSPORT=http`, or `--http` | Remote operation behind a TLS reverse proxy. |

Both transports run the **same** server factory and capability registry
(`createSageMcpServer`) behind the same fail-closed guard, so the approved
capabilities and authorization semantics are identical (asserted by
`tests/http/gate.test.ts`). `sage-one-accounting-mcp --help` prints this
transport contract without starting anything.

## 2. Prerequisites

- Node.js >= 24 (package `engines`), pnpm (workspace `packageManager`).
- A TLS-terminating reverse proxy in front of the listener. The process
  itself serves plain HTTP on a loopback address by default and **assumes TLS
  is terminated upstream** (ADR-022 §7).
- A principals file on disk (`SAGE_MCP_REMOTE_PRINCIPALS_FILE`) — required.
- Exactly **one** Sage company per deployment (`SAGE_COMPANY_ID`): multiple
  principals and tenants are supported, all bound to that one company.

## 3. Configuration reference

All values are read from the server-side environment only. Problems are
reported as **variable names and rules** — never values.

### 3.1 Required

| Variable | Rule |
|---|---|
| `SAGE_COMPANY_ID` | Positive integer; the single bound company. Every principal must match it — a mismatch refuses startup (fail closed). |
| `SAGE_MCP_REMOTE_PRINCIPALS_FILE` | Path to the principals JSON file (§4). Unset/unreadable/invalid ⇒ **no listener is opened**. |
| `SAGE_API_KEY`, or `SAGE_USERNAME` + `SAGE_PASSWORD` | Sage API credentials for the read/mutation client. Missing credentials ⇒ capabilities answer `NOT_CONFIGURED` and `/readyz` reports 503 (the process still starts so probes can observe it). |

### 3.2 Listener and endpoint

| Variable | Default | Meaning |
|---|---|---|
| `SAGE_MCP_TRANSPORT` | `stdio` | `http` selects the Streamable HTTP entry point (or pass `--http`). |
| `SAGE_MCP_HTTP_HOST` | `127.0.0.1` | Bind address. Loopback by default: expose off-host only by an explicit change. |
| `SAGE_MCP_HTTP_PORT` | `3000` | Bind port (positive integer). |
| `SAGE_MCP_HTTP_PATH` | `/mcp` | The single MCP endpoint (POST only). |
| `SAGE_BASE_URL` | SDK default | Sage base URL override (same contract as stdio). |

### 3.3 Deployment controls

| Variable | Default | Meaning |
|---|---|---|
| `SAGE_MCP_ALLOWED_HOSTNAMES` | SDK localhost allowlist (`localhost`, `127.0.0.1`, `[::1]`) | Comma-separated `Host` allowlist (DNS-rebinding defence). Set this to your public hostname(s) in production. |
| `SAGE_MCP_ALLOWED_ORIGIN_HOSTNAMES` | SDK localhost allowlist | Comma-separated `Origin` allowlist, hostnames only (no scheme/port; `[::1]` for IPv6). A missing `Origin` passes (non-browser clients). |
| `SAGE_MCP_HTTP_MAX_BODY_BYTES` | `4194304` (4 MiB) | Request-body bound; larger bodies get `413` and the connection is closed. |
| `SAGE_MCP_HTTP_REQUEST_TIMEOUT_MS` | `35000` | Hard time-to-response bound for one MCP exchange (`504` on expiry). |
| `SAGE_MCP_HTTP_RATE_MAX` / `SAGE_MCP_HTTP_RATE_WINDOW_MS` | `600` / `60000` | Global gate bucket, counted **before** authentication (flood control → `429` + `Retry-After`). Per-principal throttling runs separately behind the gate. |
| `SAGE_MCP_SESSION_IDLE_TTL_MS` | `1800000` (30 min) | Idle expiry of an application session. |
| `SAGE_MCP_SESSION_ABSOLUTE_TTL_MS` | `43200000` (12 h) | Absolute lifetime of an application session. |

Health routes are always served at `/healthz` and `/readyz` (GET only); any
other path is `404`.

## 4. Principals file

`SAGE_MCP_REMOTE_PRINCIPALS_FILE` points to a JSON **array**; each entry:

```json
[
  {
    "token": "replace-with-a-long-random-secret",
    "principalId": "ops-alice",
    "tenantId": "tenant-one",
    "companyId": 1,
    "scopes": ["read", "write"],
    "expiresAt": 1790000000000
  },
  {
    "token": "another-long-random-secret",
    "principalId": "analyst-bob",
    "tenantId": "tenant-one",
    "companyId": 1,
    "scopes": ["read"]
  }
]
```

Rules (validated at load; any violation refuses startup):

- `token`: at least 16 visible characters (`MIN_REMOTE_TOKEN_LENGTH`),
  unique across principals.
- `principalId`, `tenantId`: required, unique `principalId`.
- `companyId`: required and **equal to `SAGE_COMPANY_ID`** (one company per
  deployment).
- `scopes`: non-empty subset of `read`, `write` (`read` is the least-privilege
  default).
- `expiresAt`: optional token expiry in epoch **milliseconds**.

The request only proves possession of a token: principal, tenant, company and
scopes come from this file and never from a header, body or model output.
Tokens are held as salted SHA-256 digests and compared in constant time; no
configured or presented token is ever logged, echoed or embedded in an error
(rotation: edit the file and restart — see §8).

## 5. Reverse-proxy assumptions

The proxy, not the process, owns TLS and the public surface:

1. **TLS** terminated at the proxy (certificate management, HTTP→HTTPS
   redirect). The listener stays on `127.0.0.1` unless deliberately changed.
2. **`Host` preserved** (or rewritten to a name in
   `SAGE_MCP_ALLOWED_HOSTNAMES`); the gate validates it on every request.
3. **`Authorization` forwarded unchanged**; do not strip or rewrite it.
4. **`Accept`, `Content-Type`, `MCP-Protocol-Version`, `Sage-Session-Id`**
   forwarded unchanged (the session header is the server's own — never
   synthesise it).
5. **Body/time limits at least as large as the server's** so the server's
   `413`/`504` remain the authoritative answers; proxy idle timeout above
   `SAGE_MCP_HTTP_REQUEST_TIMEOUT_MS`.
6. **`/healthz` and `/readyz` reachable from internal health checks only**
   (they are unauthenticated by design: liveness/readiness carry no data).
7. **Do not** enable proxy-side retries on `POST /mcp` — a financial mutation
   is never retried automatically (repository hard rule); the MCP layer
   refuses replay of a committed operation.
8. One upstream only: sessions and rate windows are per-process (§9).

## 6. Startup, health and telemetry

Startup order (fail closed):

1. principals file + bound company validated — **invalid ⇒ exit 1 before any
   socket opens**;
2. Sage client resolved (missing ⇒ `NOT_CONFIGURED` posture, `/readyz` 503);
3. gate + `node:http` listener; a single stderr line records bind address and
   endpoint (no configuration values beyond the bind).

| Endpoint | Meaning |
|---|---|
| `GET /healthz` | Liveness — `200 {"status":"ok"}` while the process runs, even while draining. |
| `GET /readyz` | Readiness — `200 {"status":"ready"}`, or `503` with a `reason` (`client_not_configured`, draining). |

Observability (all on **stderr**; stdout is reserved for JSON-RPC under stdio):

- one redacting telemetry line per request: method, path, status, duration,
  denial reason — never credentials, bodies or tokens;
- one single-line JSON **audit event** per capability invocation (see
  [`security.md`](security.md) "Audit"), including denials, with
  `mode: "remote-http"`, principal, tenant and company ids;
- `401`/`403` responses carry `WWW-Authenticate`; `429` carries `Retry-After`.

Suggested monitors: `5xx rate` on `/mcp`, `401/403/429 counts`,
`/readyz` failures, drain duration, and audit `outcome=denied` by `reason`.

## 7. Security controls on the wire

Request ladder, in order (each step is tested in
`packages/mcp-server/tests/http/gate.test.ts`):

`Host` allowlist → `Origin` allowlist → routing (`/healthz`, `/readyz`, `/mcp`,
else 404) → draining gate (`503`) → global rate bound (`429`) → body bound
(`413`) → content type (`415`) → **bearer authentication** (`401`/`403`) →
trusted context stamping → session decision (`403` on reuse/tenant/company
mismatch) → dispatch with a response timeout (`504`) → telemetry line.

Notes:

- **Sessions** use the custom `Sage-Session-Id` header (server-minted,
  never `Mcp-Session-Id`, which the current specification removed); a client
  that never sends it simply stays on the stateless path. Sessions bind to a
  salted token fingerprint + principal + tenant + company, expire on idle and
  absolute TTLs, and die with the process.
- **No unauthenticated request can reach a capability** — authentication sits
  ahead of dispatch.
- **Mutations** keep the M009-S04 prepare → commit lifecycle and are never
  retried automatically; see [`mutations.md`](mutations.md).

## 8. Upgrade, rollback and rotation

1. **Upgrade:** deploy the new build on a new instance (or restart the single
   instance); probe `/readyz` before sending traffic. Sessions are
   per-process, so a restart invalidates them — clients simply re-initialise
   (stateless clients are unaffected).
2. **Drain:** `SIGINT`/`SIGTERM` flips `/readyz` to `503` and refuses new MCP
   traffic immediately, lets in-flight exchanges finish, closes the client and
   exits `0`. Configure the proxy's drain window to match.
3. **Rollback:** redeploy the previous build; no data migration exists
   (prepared operations live in memory with TTLs, so a rollback loses only
   in-flight preparations — operators re-prepare).
4. **Token rotation:** edit the principals file and restart (§4). There is no
   hot reload by design — configuration changes are only ever applied by a
   reviewed restart.
5. **Emergency stop:** terminate the process; the loopback bind and the proxy
   are the other two cut points.

## 9. Scope and known limitations

- **Single company per deployment** (one `SAGE_COMPANY_ID`); a multi-company
  client pool is explicitly out of scope (ADR-022 §7).
- **Per-process state:** sessions, rate windows and prepared operations do not
  coordinate across replicas (TD-009/TD-014; run one replica behind the proxy
  until a shared store exists).
- **No push egress:** the server calls Sage only; it opens no other
  connections.
- **Not published:** the package is `private: true`; the release gate
  (flip `private: false` after WP008.4 or an approved exception) is recorded in
  the M009-S05 completion report. `changeset publish` skips private packages.
- Evidence level for every statement here: `fixture-verified`.
