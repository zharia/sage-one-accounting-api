# Model Context Protocol (MCP)

The MCP server is a separately packaged adapter over the Sage One Accounting SDK. It exposes a curated set of accounting capabilities to MCP-compatible clients; it does not reimplement Sage API access or move MCP concerns into the SDK.

> **Status:** planned — M009. This documentation index is established before implementation. Do not treat the proposed capability catalogue as implemented or live-verified.

## Architecture

- [M009 milestone specification](../../milestones/milestones/M009-sage-accounting-mcp.md)
- [M009 sprint plan](../../milestones/sprints/README.md)
- Package target: `packages/mcp-server/`
- Package name: `@bytemoney/sage-one-accounting-mcp`

## Planned documentation

| Document | Purpose |
|---|---|
| `architecture.md` | Package boundary, server lifecycle, capability registration and SDK integration |
| `capabilities.md` | Tool/resource/prompt catalogue and SDK-operation evidence matrix |
| `security.md` | Principal, tenant/company isolation, permissions, credentials and audit |
| `local-development.md` | stdio setup, environment configuration and local client configuration |
| `remote-deployment.md` | Streamable HTTP, authentication, TLS, origin validation, sessions and operations |
| `testing.md` | Protocol, integration, security, consumer and live verification |

These documents are created alongside their corresponding implementation work. The milestone specification is authoritative until then.
