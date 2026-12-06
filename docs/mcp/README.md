# Model Context Protocol (MCP)

The MCP server is a separately packaged adapter over the Sage One Accounting SDK. It exposes a curated set of accounting capabilities to MCP-compatible clients; it does not reimplement Sage API access or move MCP concerns into the SDK.

> **Status:** implemented — M009-S01 (package and protocol foundation),
> M009-S02 (read-only capabilities), M009-S03 (security/principal context),
> M009-S04 (controlled mutations) and M009-S05 (Streamable HTTP remote
> transport, deployment controls, independent release preflight) are
> implemented: the workspace package, stdio and HTTP servers, the
> 13-tool / 5-resource registry (10 read-only + 3 controlled-mutation tools),
> schemas, guard/permissions/audit, the prepare → commit → verify mutation
> lifecycle, the remote gate (host/origin, auth, sessions, limits, health,
> shutdown) and their protocol/integration/unit/security tests are green.
> The package is still private and **nothing is live-verified against Sage**
> (evidence level: `fixture-verified`).

## Architecture

- [M009 milestone specification](../../milestones/milestones/M009-sage-accounting-mcp.md)
- [M009 sprint plan](../../milestones/sprints/README.md)
- [ADR-019 — MCP package boundary, SDK pinning and transport strategy](../architecture/adr/ADR-019-mcp-package-boundary.md) *(authoritative for package naming, pinned SDK versions, transports)*
- [ADR-022 — Streamable HTTP gate, server-side principals, application sessions](../architecture/adr/ADR-022-mcp-streamable-http-transport.md) *(authoritative for the remote transport)*
- Package: [`packages/mcp-server/`](../../packages/mcp-server/README.md)
- Package name: `@bytemoney/sage-one-accounting-mcp` (private; not published)

## Implemented documentation

| Document | Purpose |
|---|---|
| [`architecture.md`](architecture.md) | Package boundary, server lifecycle, capability registration and SDK integration |
| [`capabilities.md`](capabilities.md) | Tool/resource catalogue, SDK-operation evidence matrix, exclusions and error codes |
| [`mutations.md`](mutations.md) | Controlled mutations (M009-S04): selection, prepare → validate → authorize → commit → verify lifecycle, state machine, integrity, recovery, retention |
| [`local-development.md`](local-development.md) | Local stdio startup, build/test commands and client configuration |
| [`security.md`](security.md) | Threat model, trusted context, permissions, credentials, audit, limits and remote-mode controls |
| [`deployment.md`](deployment.md) | Streamable HTTP operation: transports, environment variables, principals file, reverse-proxy/TLS assumptions, health, telemetry, upgrade/rollback |
| [Package README](../../packages/mcp-server/README.md) | Package-scoped status, layout and commands |

## Planned documentation

| Document | Purpose |
|---|---|
| `testing.md` | Protocol, integration, security, consumer and live verification |

These documents are created alongside their corresponding implementation work. The milestone specification is authoritative until then.

## Commands

| Command | Effect |
|---|---|
| `pnpm test:mcp` | Build + run the MCP test suite (protocol + integration + unit + security; offline, no secrets) |
| `pnpm verify:mcp` | Typecheck + build + tests for the MCP package |
| `pnpm verify` | Full repository verification — includes `pnpm verify:mcp` in step 4 |
