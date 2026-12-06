# MCP local development

> **Status:** M009-S01 through M009-S04. No credentials, no network and no
> Sage API access are required for anything on this page — the test
> suite runs fully offline (spawned `SAGE_*`-stripped CLI, fake SDK
> client, in-memory transport).

## Prerequisites

```bash
nix develop        # Node 24 LTS + pinned pnpm (repo standard)
pnpm install       # installs root + packages/* workspace dependencies
```

## Build, typecheck and test

From the repository root:

| Command | Effect |
|---|---|
| `pnpm test:mcp` | Build the MCP package and run its protocol test suite |
| `pnpm verify:mcp` | Typecheck + build + tests in one go (what `pnpm verify` runs in step 4) |
| `pnpm verify` | Full repository verification — root SDK **and** MCP package |

Or scoped from inside `packages/mcp-server/`:

```bash
pnpm typecheck     # sdk:build, then tsc -p tsconfig.json --noEmit (src + tests)
pnpm build         # sdk:build, then tsc -p tsconfig.build.json → dist/
pnpm test          # build, then vitest run (tests/{protocol,integration,
                   # unit,security}/**)
pnpm verify        # typecheck + build + tests
```

Build order: the MCP package's `build`/`typecheck` first run `sdk:build`
(`pnpm --dir ../.. run build`) so `dist/` of the root SDK exists before
the MCP package compiles against its declarations — never build the MCP
package against a stale SDK.

The MCP test suite (`packages/mcp-server/vitest.config.ts`) is separate
from the root `vitest.config.ts` on purpose: the root suite never picks
up MCP tests and vice versa. Protocol tests spawn the built `dist/cli.js`
over a pipe with every `SAGE_*` variable stripped; integration/unit tests
use an in-process fake SDK client and an in-memory transport — all
deterministic, offline, no secrets, no sleeps. This holds for the
mutation suites too: the controlled-mutation tests (`mutation-lifecycle`,
`mutation-adversarial`) drive the prepare → commit → verify lifecycle
against the fake client with an injected clock — no network, no
credentials, no sleeps, and never a real Sage mutation.

## Run the server

```bash
pnpm --filter @bytemoney/sage-one-accounting-mcp run build
node packages/mcp-server/dist/cli.js
```

- Speaks JSON-RPC 2.0 on **stdout**; logs to **stderr** (never write
  application output to stdout in a stdio MCP server).
- Exits with code 0 when stdin reaches EOF (client disconnect) or on
  SIGINT/SIGTERM (the Sage client is shut down first).
- Reads `SAGE_*` environment variables at startup (see below). Without
  them the server still starts and every capability answers with the
  stable `NOT_CONFIGURED` error — no network I/O is attempted.

### Environment variables

| Variable | Required | Meaning |
|---|---|---|
| `SAGE_COMPANY_ID` | yes (with auth) | Company the client is bound to |
| `SAGE_API_KEY` | one of the two | API-key authentication |
| `SAGE_USERNAME` / `SAGE_PASSWORD` | one of the two | Username/password authentication |
| `SAGE_BASE_URL` | no | Overrides the default Sage API base URL |
| `SAGE_MCP_PRINCIPAL_ID` | no | Trusted principal id (default `local-operator`) |
| `SAGE_MCP_SCOPES` | no | Comma-separated subset of `read,write` (default `read` — the mutation tools `customers.prepare_update`/`customers.commit_update` require `write`; `operations.get` is read) |
| `SAGE_MCP_CONTEXT_TTL_SECONDS` | no | Optional trusted-context expiry |

Only the **names** of these variables ever appear in logs, errors or
tests — never their values. Incomplete configuration is reported as
problems on stderr (variable names and rules only).

To confirm the handshake manually, paste one line into stdin:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"manual","version":"0.0.0"}}}
```

The response contains `serverInfo` (`sage-one-accounting-mcp`) and
`capabilities: { "tools": { "listChanged": true }, "resources": {
"listChanged": true } }`. Send
`{"jsonrpc":"2.0","method":"notifications/initialized"}` to complete
the handshake; `tools/list` then returns the 13 registered tools —
10 read-only (see [`capabilities.md`](capabilities.md)) plus the 3
controlled-mutation tools (see [`mutations.md`](mutations.md)); close
stdin to shut down.

## Client configuration example

Not live-verified — wiring shape only (credentials go in the
environment, not in this file):

```json
{
  "mcpServers": {
    "sage-one-accounting": {
      "command": "node",
      "args": ["/absolute/path/to/sage-one-accounting-api/packages/mcp-server/dist/cli.js"],
      "env": {
        "SAGE_COMPANY_ID": "your-company-id",
        "SAGE_API_KEY": "your-api-key"
      }
    }
  }
}
```

## What is deliberately absent

- Prompts — optional milestone feature (spec §7.4); not in S01–S05.

Implemented: read-only capabilities (M009-S02), security/tenant context,
permissions and audit (M009-S03, [`security.md`](security.md)), the
controlled-mutation lifecycle (M009-S04, [`mutations.md`](mutations.md)) and
the Streamable HTTP remote transport (M009-S05,
[`deployment.md`](deployment.md)).

See the [M009 milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md)
and [ADR-019](../architecture/adr/ADR-019-mcp-package-boundary.md).
