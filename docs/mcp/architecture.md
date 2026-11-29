# MCP architecture

> **Status:** reflects M009-S01 (package and protocol foundation) only.
> Sections marked *planned* describe target design from the
> [M009 milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md)
> and are not implemented yet. Authoritative decisions live in
> [ADR-019](../architecture/adr/ADR-019-mcp-package-boundary.md).

## Package boundary

The repository is a pnpm workspace (`pnpm-workspace.yaml`: `"."` +
`"packages/*"`) with two independently built packages:

| Package | Location | Role | Published |
|---|---|---|---|
| `@bytemoney/sage-one-accounting-api` | repository root | Reusable Sage domain SDK | yes (existing release flow, unchanged) |
| `@bytemoney/sage-one-accounting-mcp` | `packages/mcp-server/` | MCP protocol server (this docs tree) | no — `"private": true` until M009 §11 gates pass |

Rules that hold today:

- The root SDK keeps its location, `name`, `exports`, `files`, scripts
  and Changesets release flow. MCP code never moves into `src/`.
- MCP dependencies (currently only `@modelcontextprotocol/server`, exact
  pinned) live in the MCP package's `package.json` only.
- Each package owns its own `tsconfig.json` (strict, standalone — the
  root tsconfig is untouched) and test configuration.
- When capability work starts (M009-S02), the MCP package consumes the
  SDK as a workspace dependency; all Sage HTTP execution stays inside
  the SDK (milestone spec §2).

## Server lifecycle (implemented)

```text
src/cli.ts                    executable entry (bin: sage-one-accounting-mcp)
  └── runStdioServer()        src/server/run-stdio.ts
        ├── serveStdio(factory, { onerror })   ← @modelcontextprotocol/server/stdio
        ├── stderr readiness + diagnostics     (stdout = JSON-RPC only)
        └── SIGINT/SIGTERM → handle.close() → exit 0
              │
              └── factory: () => createSageMcpServer()   src/server/create-server.ts
                    ├── new McpServer({ name, version })
                    └── registerCapabilities(server)     src/server/register-capabilities.ts
```

Key properties:

- **Startup is separated from capability registration** (spec §5):
  `run-stdio.ts` owns transport/signals; `register-capabilities.ts` is
  the single place capabilities are attached. Every future transport
  must reuse `createSageMcpServer()` — one factory, one registry.
- **Fresh instance per connection**: `serveStdio` calls the factory for
  each connection (and for its discovery probe), so the factory returns
  a new `McpServer` every call.
- **Shutdown**: stdin EOF closes the stdio connection and the process
  exits naturally (MCP stdio guidance); SIGINT/SIGTERM close the handle
  explicitly and exit 0. Both paths are protocol-tested.
- **stdio hygiene**: nothing is written to stdout except JSON-RPC;
  diagnostics go to stderr (official SDK guidance).

## Capability registry (implemented as empty)

`registerCapabilities(server)` is intentionally empty in M009-S01 —
capability handlers are out of scope for this sprint. Observable
behaviour (locked in by `packages/mcp-server/tests/protocol/`):

- `initialize` succeeds and advertises `capabilities: {}`;
- `tools/list`, `resources/list`, `prompts/list` are undeclared and
  answer `-32601 Method not found`;
- malformed input never corrupts the session;
- clean shutdown on EOF/SIGINT.

M009-S02 registers the curated read-only catalogue (spec §7.1) here;
each capability must be checked against verified SDK surface before
registration.

## SDK integration *(planned — M009-S02+)*

```text
MCP capability handler  →  @bytemoney/sage-one-accounting-api (SDK)  →  Sage API
   (this package)              workspace dependency (not yet added)
```

- Identity/tenant/company resolution and authorization are enforced
  server-side before any SDK client is constructed (spec §8, M009-S03).
- Mutations follow prepare → validate → authorize → commit → verify
  (spec §7.2, M009-S04); no automatic retries of financial mutations
  (AGENTS.md rule 3).

## Transports

- **stdio** — implemented (S01), the only supported transport.
- **Streamable HTTP** *(planned — M009-S05)*: reuses
  `createSageMcpServer()` + `registerCapabilities()`; the concrete entry
  point (`@modelcontextprotocol/node` vs a framework adapter) will be
  verified from official docs in S05 before any code is written.
- **SSE**: not supported; requires a future ADR (spec §6, ADR-019).
