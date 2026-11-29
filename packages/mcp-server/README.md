# @bytemoney/sage-one-accounting-mcp

MCP (Model Context Protocol) server exposing a curated set of Sage One
Accounting capabilities to MCP-compatible clients, built on the
[`@bytemoney/sage-one-accounting-api`](../../README.md) SDK.

> **Status:** pre-release / **private** — foundation only (M009-S01).
> This package currently starts an MCP server over **stdio with an
> approved-empty capability set**: initialization and clean shutdown work
> and are protocol-tested, but **no tools, resources or prompts are
> registered yet**. Nothing here is published to npm, and no capability
> has been verified against the live Sage API. See
> [ADR-019](../../docs/architecture/adr/ADR-019-mcp-package-boundary.md)
> for the package boundary and SDK pinning decisions.

## Requirements

- Node.js >= 24 (package `engines`)
- pnpm (workspace root `packageManager`)

## Commands (from the repository root)

| Command | Effect |
|---|---|
| `pnpm install` | Install workspace dependencies (root + `packages/*`) |
| `pnpm test:mcp` | Build and run the MCP protocol test suite |
| `pnpm verify:mcp` | Typecheck + build + tests for this package |
| `pnpm --filter @bytemoney/sage-one-accounting-mcp run build` | Emit `dist/` |
| `pnpm verify` | Full repository verification (root SDK + this package) |

Inside `packages/mcp-server/`: `pnpm typecheck`, `pnpm build`,
`pnpm test`, `pnpm verify`.

## Run the server locally (stdio)

```bash
pnpm --filter @bytemoney/sage-one-accounting-mcp run build
node packages/mcp-server/dist/cli.js
```

The process speaks JSON-RPC on stdout and logs diagnostics on stderr.
It exits with code 0 when stdin reaches EOF (client disconnect) or on
SIGINT/SIGTERM. No Sage credentials are read or required in this
foundation release — the server performs no network I/O.

Example MCP client wiring (not exercised or live-verified in this
sprint):

```json
{
  "mcpServers": {
    "sage-one-accounting": {
      "command": "node",
      "args": ["/absolute/path/to/repo/packages/mcp-server/dist/cli.js"]
    }
  }
}
```

## Layout

```text
src/
├── index.ts                    # Public package exports
├── cli.ts                      # Executable entry (bin: sage-one-accounting-mcp)
└── server/
    ├── create-server.ts        # Server factory (single construction path)
    ├── register-capabilities.ts# Sole capability-registration point (empty in S01)
    └── run-stdio.ts            # stdio startup + signal handling
tests/
└── protocol/                   # Offline protocol tests (spawn dist/cli.js)
```

Capability directories (`capabilities/`, `security/`, `transports/`, …)
arrive with M009-S02..S05 per the
[milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md) §5.

## Dependency policy

- The official MCP server SDK (`@modelcontextprotocol/server`, exact
  pinned version — see `package.json`) is a dependency of **this package
  only**, never of the root SDK.
- The Sage SDK will be added here as a workspace dependency when
  capability work starts (M009-S02); until then the package has no Sage
  code paths.

Further documentation: [`docs/mcp/`](../../docs/mcp/README.md).
