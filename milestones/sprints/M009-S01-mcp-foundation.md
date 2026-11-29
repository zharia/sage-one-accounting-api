# Sprint M009-S01 — MCP Architecture, Package and Protocol Foundation

- **Milestone:** M009
- **Status:** planned
- **Dates:** opened — TBD / closed — TBD

## Sprint objective

Establish the MCP package boundary and a minimal, independently testable stdio server without moving or destabilising the existing SDK.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Inspect current package scripts, TS configs, test conventions, exports and Nix environment; document compatibility constraints | — | | not-started |
| 2 | Verify official MCP TypeScript SDK stable version, package names, Node 24 support, transport API and Zod compatibility | 1 | | not-started |
| 3 | Record ADR for monorepo boundary, package naming, MCP SDK major version and transport strategy | 1–2 | | not-started |
| 4 | Extend pnpm workspace to include `packages/*`; preserve root SDK as a package | 3 | | not-started |
| 5 | Create `@bytemoney/sage-one-accounting-mcp` package with independent TS config, build, test and package exports | 4 | | not-started |
| 6 | Implement server factory and minimal stdio executable; keep startup separate from capability registration | 5 | | not-started |
| 7 | Add protocol tests for initialize, server metadata, empty capability discovery, malformed input and clean shutdown | 6 | | not-started |
| 8 | Verify root SDK build/test/package remains unchanged; update lockfile and Nix only when necessary | 4–7 | | not-started |
| 9 | Add MCP architecture and local-development documentation | 5–8 | | not-started |

## Task dependencies

- SDK version and official MCP package/API verification must precede dependency pinning.
- The root package must remain at repository root; no package relocation or mass refactor.
- Capability handlers are deliberately excluded from this sprint.

## Definition of Done

- [ ] Independent MCP workspace package exists and builds.
- [ ] Root SDK package identity, exports and release scripts remain intact.
- [ ] Exact MCP SDK package versions are pinned and documented in an ADR.
- [ ] Stdio server starts, initializes and shuts down cleanly.
- [ ] Protocol tests cover initialization and lifecycle.
- [ ] Root SDK and MCP package both pass their relevant checks.
- [ ] No secrets or Sage credentials are required for protocol tests.
- [ ] `pnpm-lock.yaml`, Nix and workspace files are reproducible.
- [ ] Docs describe package boundaries and local startup.

## Verification requirements

- `pnpm install --frozen-lockfile`
- Root SDK `pnpm verify`
- MCP package build, typecheck and Vitest suite
- Packed-package inspection for the MCP package
- Protocol-level stdio initialize/shutdown test

## Completion report

_Appended on close: files changed, exact MCP SDK version, ADR reference, commands and results, package artifact evidence, deviations and debt._
