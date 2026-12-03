# MCP local development

> **Status:** M009-S01 + M009-S02. No credentials, no network and no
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
pnpm test          # build, then vitest run (tests/{protocol,integration,unit}/**)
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
deterministic, offline, no secrets, no sleeps.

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

### Environment variables (read-only client)

| Variable | Required | Meaning |
|---|---|---|
| `SAGE_COMPANY_ID` | yes (with auth) | Company the client is bound to |
| `SAGE_API_KEY` | one of the two | API-key authentication |
| `SAGE_USERNAME` / `SAGE_PASSWORD` | one of the two | Username/password authentication |
| `SAGE_BASE_URL` | no | Overrides the default Sage API base URL |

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
the handshake; `tools/list` then returns the 10 registered read-only
tools (see [`capabilities.md`](capabilities.md)); close stdin to shut
down.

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

- Prompts — M009-S04.
- Mutations — M009-S04.
- Streamable HTTP, deployment, publishing — M009-S05.

Security/tenant context, permissions and audit are implemented — see
[`security.md`](security.md) (M009-S03).

See the [M009 milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md)
and [ADR-019](../architecture/adr/ADR-019-mcp-package-boundary.md).
