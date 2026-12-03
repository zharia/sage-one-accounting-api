# @bytemoney/sage-one-accounting-mcp

MCP (Model Context Protocol) server exposing a curated set of Sage One
Accounting capabilities to MCP-compatible clients, built on the
[`@bytemoney/sage-one-accounting-api`](../../README.md) SDK.

> **Status:** pre-release / **private** — M009-S01 + M009-S02 + M009-S03.
> This package starts an MCP server over **stdio** with a curated
> **read-only** capability set: 10 tools and 5 resources (see
> [`docs/mcp/capabilities.md`](../../docs/mcp/capabilities.md)),
> registered through a narrow `SageReadOnlyClient` slice of the
> [`@bytemoney/sage-one-accounting-api`](../../README.md) SDK.
> Initialization, capability discovery, invocation, error envelopes and
> clean shutdown are protocol-tested. Every capability invocation runs
> through a fail-closed guard enforcing a trusted security context,
> capability permissions, company binding, request limits and audit
> events (see [`docs/mcp/security.md`](../../docs/mcp/security.md)).
> Nothing here is published to npm, and **no capability has been
> verified against the live Sage API** (evidence: `fixture-verified`).
> Prompts and mutations are not implemented yet, and the remote
> transport stays disabled until M009-S05. See
> [ADR-019](../../docs/architecture/adr/ADR-019-mcp-package-boundary.md)
> for the package boundary and SDK pinning decisions.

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

## Layout

```text
src/
├── index.ts                    # Public package exports
├── cli.ts                      # Executable entry (bin: sage-one-accounting-mcp)
├── capabilities/               # Read-only capability layer (S02)
│   ├── client.ts               # Narrow SageReadOnlyClient interface + compile-time assertion
│   ├── query.ts                # Bounded OData query builder ($top/$skip/Active eq)
│   ├── operations.ts           # One SDK read → Zod projection, per capability
│   ├── handler.ts              # runTool / readResourceJson error envelopes
│   ├── tools.ts                # 10 tool registrations + name/annotation constants
│   └── resources.ts            # 5 resource registrations + URI constants
├── schemas/                    # Strict inputs + allowlist output projections (Zod)
├── errors/                     # Stable error codes, mapping, sanitisation
└── server/
    ├── create-server.ts        # Server factory (single construction path)
    ├── register-capabilities.ts# Sole capability-registration point
    ├── client-from-env.ts      # SAGE_* env → read-only client (names only)
    └── run-stdio.ts            # stdio startup + signal handling
tests/
├── protocol/                   # Spawned dist/cli.js over a pipe (offline)
├── integration/                # Operations/handlers + read-only reachability
├── unit/                       # Error mapping, schemas, type contract
└── helpers/                    # Fake SDK client, in-memory MCP session
```

Further documentation: [`docs/mcp/`](../../docs/mcp/README.md) —
start with [`capabilities.md`](../../docs/mcp/capabilities.md) (the
tool/resource matrix with SDK routes, evidence and exclusions).

## Dependency policy

- The official MCP server SDK (`@modelcontextprotocol/server`, exact
  pinned version — see `package.json`) and `zod` (exact pinned) are
  dependencies of **this package** only, never of the root SDK.
- The Sage SDK is a `workspace:*` dependency of this package; all Sage
  HTTP execution stays inside the SDK. This package never constructs
  its own HTTP client, never logs credentials and never retries
  financial mutations (there are none in S02).
