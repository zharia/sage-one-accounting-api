# MCP local development

> **Status:** M009-S01 — foundation commands only. No credentials, no
> network and no Sage API access are required for anything on this page.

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
pnpm typecheck     # tsc -p tsconfig.json --noEmit (package-local strict config)
pnpm build         # tsc -p tsconfig.build.json → dist/
pnpm test          # build, then vitest run (tests/protocol/**/*.test.ts)
pnpm verify        # typecheck + build + tests
```

The MCP test suite (`packages/mcp-server/vitest.config.ts`) is separate
from the root `vitest.config.ts` on purpose: the root suite never picks
up MCP tests and vice versa. Tests spawn the built `dist/cli.js` over a
pipe — deterministic, offline, no secrets, no sleeps.

## Run the server

```bash
pnpm --filter @bytemoney/sage-one-accounting-mcp run build
node packages/mcp-server/dist/cli.js
```

- Speaks JSON-RPC 2.0 on **stdout**; logs to **stderr** (never write
  application output to stdout in a stdio MCP server).
- Exits with code 0 when stdin reaches EOF (client disconnect) or on
  SIGINT/SIGTERM.
- Reads no environment variables and performs no network I/O in this
  release; there are no capabilities registered yet.

To confirm the handshake manually, paste one line into stdin:

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"manual","version":"0.0.0"}}}
```

The response contains `serverInfo` (`sage-one-accounting-mcp`) and
`capabilities: {}`. Send `{"jsonrpc":"2.0","method":"notifications/initialized"}`
to complete the handshake; close stdin to shut down.

## Client configuration example

Not live-verified — wiring shape only:

```json
{
  "mcpServers": {
    "sage-one-accounting": {
      "command": "node",
      "args": ["/absolute/path/to/sage-one-accounting-api/packages/mcp-server/dist/cli.js"]
    }
  }
}
```

## What is deliberately absent

- Capability handlers (tools/resources/prompts) — M009-S02.
- Authorization, tenant/company context, audit — M009-S03.
- Mutations — M009-S04.
- Streamable HTTP, deployment, publishing — M009-S05.

See the [M009 milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md)
and [ADR-019](../architecture/adr/ADR-019-mcp-package-boundary.md).
