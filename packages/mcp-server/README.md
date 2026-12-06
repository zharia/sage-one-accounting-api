# @bytemoney/sage-one-accounting-mcp

MCP (Model Context Protocol) server exposing a curated set of Sage One
Accounting capabilities to MCP-compatible clients, built on the
[`@bytemoney/sage-one-accounting-api`](../../README.md) SDK.

> **Status:** pre-release / **private** — M009-S01 … M009-S05.
> This package serves a curated capability set (**10 read-only tools,
> 5 resources, 3 controlled-mutation tools** — see
> [`docs/mcp/capabilities.md`](../../docs/mcp/capabilities.md)) from one
> server factory registered through a narrow client slice of the
> [`@bytemoney/sage-one-accounting-api`](../../README.md) SDK, over two
> transports: **stdio** (default, local single-operator) and **Streamable
> HTTP** (opt-in, authenticated remote operation —
> [`docs/mcp/deployment.md`](../../docs/mcp/deployment.md)). Both expose the
> identical capability registry behind a fail-closed guard enforcing a
> trusted security context, capability permissions, company binding,
> request limits and audit events (see
> [`docs/mcp/security.md`](../../docs/mcp/security.md)). Initialization,
> capability discovery, invocation, error envelopes, the prepare → commit
> mutation lifecycle, remote gate controls and clean shutdown are tested.
> Nothing here is published to npm, and **no capability has been verified
> against the live Sage API** (evidence: `fixture-verified`). Prompts are not
> implemented. See
> [ADR-019](../../docs/architecture/adr/ADR-019-mcp-package-boundary.md)
> (package boundary, SDK pinning) and
> [ADR-022](../../docs/architecture/adr/ADR-022-mcp-streamable-http-transport.md)
> (remote transport).

## Requirements

- Node.js >= 24 (package `engines`)
- pnpm (workspace root `packageManager`)

## Commands (from the repository root)

| Command | Effect |
|---|---|
| `pnpm install` | Install workspace dependencies (root + `packages/*`) |
| `pnpm test:mcp` | Build and run the MCP test suite (protocol + integration + unit) |
| `pnpm verify:mcp` | Typecheck + build + tests for this package |
| `pnpm --filter @bytemoney/sage-one-accounting-mcp run build` | Build the root SDK, then emit `dist/` |
| `pnpm verify` | Full repository verification (root SDK + this package) |

Inside `packages/mcp-server/`: `pnpm typecheck`, `pnpm build`,
`pnpm test`, `pnpm verify`.

## Run the server locally (stdio)

```bash
pnpm --filter @bytemoney/sage-one-accounting-mcp run build
SAGE_COMPANY_ID=... SAGE_API_KEY=... node packages/mcp-server/dist/cli.js
```

The process speaks JSON-RPC on stdout and logs diagnostics on stderr.
It exits with code 0 when stdin reaches EOF (client disconnect) or on
SIGINT/SIGTERM (the Sage client is shut down first).

Configuration is read once from the environment at startup —
`SAGE_COMPANY_ID` plus either `SAGE_API_KEY` or
`SAGE_USERNAME`/`SAGE_PASSWORD`, optionally `SAGE_BASE_URL` (variable
**names** only in messages, never values). Local security context
variables: `SAGE_MCP_PRINCIPAL_ID` (default `local-operator`),
`SAGE_MCP_SCOPES` (subset of `read,write`; default `read`) and
`SAGE_MCP_CONTEXT_TTL_SECONDS` (optional context expiry) — see
[`docs/mcp/security.md`](../../docs/mcp/security.md). Without them the
server still starts and every capability answers with the stable
`NOT_CONFIGURED` error; no network I/O is attempted.

Example MCP client wiring (not exercised or live-verified in this
sprint; credentials belong in `env`, not in committed files):

```json
{
  "mcpServers": {
    "sage-one-accounting": {
      "command": "node",
      "args": ["/absolute/path/to/repo/packages/mcp-server/dist/cli.js"],
      "env": {
        "SAGE_COMPANY_ID": "your-company-id",
        "SAGE_API_KEY": "your-api-key"
      }
    }
  }
}
```

## Run the server remotely (Streamable HTTP)

```bash
pnpm --filter @bytemoney/sage-one-accounting-mcp run build
SAGE_COMPANY_ID=1 \
SAGE_MCP_REMOTE_PRINCIPALS_FILE=/etc/sage/mcp-principals.json \
SAGE_MCP_ALLOWED_HOSTNAMES=mcp.example.com \
SAGE_MCP_TRANSPORT=http SAGE_MCP_HTTP_PORT=3000 \
SAGE_API_KEY=... node packages/mcp-server/dist/cli.js
```

Requires a principals file and the usual `SAGE_*` variables, and **fails
closed**: without a valid principals/company configuration no listener is
opened (exit 1). The listener binds `127.0.0.1` by default — terminate TLS at
a reverse proxy. Endpoints: `POST /mcp` (MCP), `GET /healthz`, `GET /readyz`.
Every environment variable, the principals file schema, proxy assumptions,
telemetry, drain/upgrade/rollback and scope limits are documented in
[`docs/mcp/deployment.md`](../../docs/mcp/deployment.md); the design and its
specification sources are in
[ADR-022](../../docs/architecture/adr/ADR-022-mcp-streamable-http-transport.md).
`sage-one-accounting-mcp --help` prints the transport contract.

## Layout

```text
src/
├── index.ts                    # Public package exports
├── cli.ts                      # Executable entry (bin: sage-one-accounting-mcp)
│                               #   stdio by default; SAGE_MCP_TRANSPORT=http / --http
├── capabilities/               # Capability layer (S02/S04): guard, tools, resources, mutations
├── schemas/                    # Strict inputs + allowlist output projections (Zod)
├── errors/                     # Stable error codes, mapping, sanitisation
├── mutations/                  # prepare → commit lifecycle (S04)
├── security/                   # Context, permissions, credentials, limits, remote principals (S03/S05)
├── http/                       # Streamable HTTP gate, sessions, node adapter (S05)
├── audit/                      # Audit events + redacting stderr sink (S03)
└── server/
    ├── create-server.ts        # Server factory (single construction path)
    ├── register-capabilities.ts# Sole capability-registration point
    ├── client-from-env.ts      # SAGE_* env → client (names only)
    ├── run-stdio.ts            # stdio startup + signal handling
    └── run-http.ts             # HTTP startup: fail-closed config, health, drain (S05)
tests/
├── protocol/                   # Spawned dist/cli.js over a pipe (offline)
├── integration/                # Operations/handlers + read-only reachability
├── unit/                       # Error mapping, schemas, type contract
├── security/                   # Adversarial, isolation, limits, audit (S03/S04)
├── http/                       # Gate, sessions, adapter, official-client interop (S05)
└── helpers/                    # Fake SDK client, in-memory MCP session, fixtures
```

Further documentation: [`docs/mcp/`](../../docs/mcp/README.md) —
start with [`capabilities.md`](../../docs/mcp/capabilities.md) (the
tool/resource matrix with SDK routes, evidence and exclusions).

## Dependency policy

- The official MCP server SDK (`@modelcontextprotocol/server`, exact
  pinned version — see `package.json`) and `zod` (exact pinned) are
  dependencies of **this package** only, never of the root SDK.
- The Sage SDK is a `workspace:*` dependency of this package (the packed
  tarball resolves it to the exact workspace version — asserted by
  `tests/e2e/mcp-packed-consumer.test.ts`); all Sage HTTP execution stays
  inside the SDK. This package never constructs its own HTTP client, never
  logs credentials and never retries financial mutations.
- `@modelcontextprotocol/client` is a **devDependency** used only by the
  official-client interoperability test (`tests/http/interop.test.ts`).
