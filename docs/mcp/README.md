# Model Context Protocol (MCP)

The MCP server is a separately packaged adapter over the Sage One Accounting SDK. It exposes a curated set of accounting capabilities to MCP-compatible clients; it does not reimplement Sage API access or move MCP concerns into the SDK.

> **Status:** in progress — M009-S01 (package and protocol foundation) is implemented: the workspace package, stdio server and protocol tests exist and are green. Capability handlers, security, remote transport and release work are **not** implemented yet. Nothing is live-verified against Sage.

## Architecture

- [M009 milestone specification](../../milestones/milestones/M009-sage-accounting-mcp.md)
- [M009 sprint plan](../../milestones/sprints/README.md)
- [ADR-019 — MCP package boundary, SDK pinning and transport strategy](../architecture/adr/ADR-019-mcp-package-boundary.md) *(authoritative for package naming, pinned SDK versions, transports)*
- Package: [`packages/mcp-server/`](../../packages/mcp-server/README.md)
- Package name: `@bytemoney/sage-one-accounting-mcp` (private; not published)

## Implemented documentation

| Document | Purpose |
|---|---|
| [`architecture.md`](architecture.md) | Package boundary, server lifecycle, capability registration and SDK integration |
| [`local-development.md`](local-development.md) | Local stdio startup, build/test commands and client configuration |
| [Package README](../../packages/mcp-server/README.md) | Package-scoped status, layout and commands |

## Planned documentation

| Document | Purpose |
|---|---|
| `capabilities.md` | Tool/resource/prompt catalogue and SDK-operation evidence matrix |
| `security.md` | Principal, tenant/company isolation, permissions, credentials and audit |
| `remote-deployment.md` | Streamable HTTP, authentication, TLS, origin validation, sessions and operations |
| `testing.md` | Protocol, integration, security, consumer and live verification |

These documents are created alongside their corresponding implementation work. The milestone specification is authoritative until then.

## Commands

| Command | Effect |
|---|---|
| `pnpm test:mcp` | Build + run MCP protocol tests (offline, no secrets) |
| `pnpm verify:mcp` | Typecheck + build + tests for the MCP package |
| `pnpm verify` | Full repository verification — includes `pnpm verify:mcp` in step 4 |
