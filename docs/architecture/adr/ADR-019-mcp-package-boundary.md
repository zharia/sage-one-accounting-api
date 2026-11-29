# ADR-019: MCP package boundary, SDK pinning and transport strategy

- **Status:** accepted
- **Date:** 2026-11-29
- **Milestone:** M009-S01 (WP009.1)

## Context

M009 (Sage Accounting MCP Service) requires a separately packaged MCP
server that reuses the existing SDK without touching its public surface
(milestone spec §2, §5). The repository today is a single published
package at the root (`@bytemoney/sage-one-accounting-api`, pnpm workspace
`packages: ["."]`), built and verified by the ten-step `scripts/verification/verify.sh`
pipeline. Before any MCP code could be written, four things had to be
decided and recorded: the monorepo boundary, the package identity, which
official MCP TypeScript SDK package/major to pin, and the transport
strategy. The milestone spec (§6) explicitly warns against copying stale
v1 imports into a v2 implementation or mixing SDK major versions, and
requires verification against official documentation with exact pinned
versions.

## Problem

How do we add an MCP server to this repository without destabilising the
published root SDK, and which official MCP SDK artefacts (package name,
major version, APIs, Node/Zod compatibility) are safe to build on?

## Options considered

**Boundary**

1. **Separate repository** for the MCP server.
2. **Monorepo workspace package** under `packages/*`, root SDK untouched
   (spec §2's chosen direction).
3. **Embed MCP into the root SDK package** as an optional export.

**MCP SDK**

1. **v2 split packages** — `@modelcontextprotocol/server` (current stable
   release line, MCP spec 2026-07-28).
2. **v1 monolith** — `@modelcontextprotocol/sdk` (maintenance line, MCP
   spec up to 2025-11-25).

**Transport**

1. **stdio first**, Streamable HTTP later against the same server factory.
2. **Both transports from day one**.
3. **stdio + legacy SSE**.

## Decision

### 1. Monorepo boundary (options: B)

- Extend the pnpm workspace to `packages: [".", "packages/*"]`; the root
  package stays exactly where it is with its name, exports, `files`,
  release scripts and Changesets flow untouched.
- The MCP server lives in `packages/mcp-server/` as
  `@bytemoney/sage-one-accounting-mcp` with its own `package.json`,
  `tsconfig.json`/`tsconfig.build.json`, `vitest.config.ts`, build output,
  tests and `bin` entry. The root `tsconfig.json` and `vitest.config.ts`
  are not modified to accommodate it.
- Root tooling (ESLint, Prettier) already covers `packages/**` via the
  `**/*.ts` pattern; no flat-config change was required.
- The MCP package depends on the SDK **not at all yet** (S01 has no Sage
  code); when capability work starts (M009-S02) it will consume the SDK
  through a workspace dependency per milestone spec §2.

### 2. Package identity and publish posture

- Name: `@bytemoney/sage-one-accounting-mcp`; directory:
  `packages/mcp-server/`; CLI bin: `sage-one-accounting-mcp`.
- `"private": true` **now**. The milestone spec §11 forbids publishing
  the MCP package until the package-consumer test, security acceptance
  and the M008 SDK live-verification gate pass. `private` makes an
  accidental publish impossible while `pnpm pack` still produces the
  artifact for inspection. It will be flipped to publishable in M009-S05
  when those gates apply; the package is *publishable later, not
  published now*.
- Version starts at `0.1.0` with independent semver from the root SDK
  (spec §11); `serverInfo.version` is asserted equal to `package.json`
  by a protocol test so the two cannot drift silently.

### 3. Official MCP SDK pinning (options: A)

Pinned in `packages/mcp-server/package.json` **dependencies** (never in
root `dependencies`):

| Package | Version | Role |
|---|---|---|
| `@modelcontextprotocol/server` | `2.4.0` (exact) | Server SDK — `McpServer`, `serveStdio` |
| `@modelcontextprotocol/core` | `2.4.0` | transitive (pinned by the server package) |

Verified from official sources on **2026-11-29**:

- npm registry metadata for `@modelcontextprotocol/server@2.4.0`
  (`https://registry.npmjs.org/@modelcontextprotocol/server/2.4.0`):
  `engines.node >=20`, `type: module`, direct dependency
  `zod: ^4.2.0`, exports `.` and `./stdio`.
- Official GitHub releases (`github.com/modelcontextprotocol/typescript-sdk`,
  tag `v2.4.0`, 2026-10-23): v2 is the stable line split into
  `@modelcontextprotocol/server` / `@modelcontextprotocol/client` /
  `@modelcontextprotocol/core`; `@modelcontextprotocol/sdk@1.32.2` is the
  v1 maintenance line (bug-fix/security support for at least six months
  after the v2 release of 2026-07-27).
- Official documentation (`modelcontextprotocol.io`, 2026-07-28
  revision, "Build an MCP server", accessed 2026-11-29):
  `new McpServer({ name, version })`, `server.registerTool(...)`,
  `serveStdio(factory, options)` from `@modelcontextprotocol/server/stdio`
  where the factory must return a fresh `McpServer` per connection, and
  stdio servers must never write to stdout (JSON-RPC channel) — diagnostics
  go to stderr.

API facts actually used by S01 (all confirmed against the shipped 2.4.0
type declarations in `node_modules`, not guessed): `McpServer`
constructor, `serveStdio(factory, { onerror })`, `StdioServerHandle.close()`.
`registerTool` is documented but deliberately unused in S01 (capability
handlers are out of scope).

**Zod:** `@modelcontextprotocol/server@2.4.0` depends on `zod ^4.2.0` as
a regular dependency (not a peer). This repository pins `zod@4.6.7`,
which satisfies `^4.2.0`, so the workspace stays on a single Zod 4 major
— no v3/v4 mixing. The MCP package does not yet import Zod directly;
it will declare its own exact Zod dependency when schemas arrive in S02.

**Node:** the MCP SDK requires `>=20`; the repository requires `>=24`.
The MCP package therefore sets `engines.node >=24.0.0` (stricter than the
SDK, consistent with the root package). The npm README for v2 also notes
that TypeScript ≥6.0 needs an explicit `"types": ["node"]` in
`tsconfig.json` — the package tsconfig sets it.

### 4. Transport strategy (options: 1)

- **stdio first** (S01): `src/server/run-stdio.ts` is the only startup
  path; it owns signals and the `serveStdio` handle.
- **Streamable HTTP later (M009-S05)** must reuse
  `createSageMcpServer()` + `registerCapabilities()` — one capability
  registry, one server factory, no second implementation (milestone
  spec §6). The exact HTTP entry point (`@modelcontextprotocol/node`
  `IncomingMessage`/`ServerResponse` wrapper, or an official framework
  adapter such as `@modelcontextprotocol/express@2.0.2`, all peer-depending
  on `@modelcontextprotocol/server ^2.3.0`) is **not selected here**; it
  will be verified and decided in S05 before implementation — nothing
  beyond package existence is claimed about it today.
- **No SSE** as a parallel legacy transport unless a future ADR
  establishes a concrete compatibility requirement (milestone spec §6).

### 5. Verification integration

- New root scripts: `pnpm test:mcp` (package tests) and
  `pnpm verify:mcp` (package typecheck + build + tests).
- `scripts/verification/verify.sh` keeps all ten steps and their
  numbering; `pnpm verify:mcp` is appended **inside step 4** with a
  comment, so the existing CI (`nix develop --command pnpm verify`)
  covers `packages/*` without restructuring the pipeline.
- The Node engines matrix CI job still runs only root
  `typecheck`/`test`/`build`; that gap is tracked as TD-012.

## Rationale

- The spec mandates the workspace shape (§2) and forbids moving the root
  package; option B is the only one that satisfies it with minimal churn.
- v2 is the current stable line implementing the 2026-07-28 spec; v1 is
  explicitly a maintenance line. Pinning v1 would bake in the stale-major
  hazard the spec warns about (§6) and strand the server on an EOL-bound
  protocol revision.
- Exact pinning (no ranges) matches the repository's `save-exact=true`
  convention and makes protocol-test failures reproducible.
- stdio-first defers authentication/session/origin concerns (spec §8)
  to the sprint that is scoped for them, while the factory/registry split
  guarantees the later HTTP transport cannot fork the capability
  definitions.
- `private: true` now converts the spec's publish gate (§11) from a
  process convention into a mechanical guarantee.

## Consequences

- Root package identity, exports, `files`, release scripts and the
  ten-step verify pipeline remain intact; `pnpm-lock.yaml` gains only the
  `@modelcontextprotocol/*` entries (and dedupes onto `zod@4.6.7`).
- `flake.nix`/`flake.lock` are unchanged: the environment already pins
  Node 24 + pnpm 11.26.0, which satisfy the new package.
- Contributors run MCP checks via `pnpm test:mcp` / `pnpm verify:mcp`
  (documented in `docs/mcp/` and the package README); `pnpm verify` now
  runs them too, inside step 4.
- With zero registered capabilities, capability discovery methods
  (`tools/list`, `resources/list`, `prompts/list`) are undeclared and
  answer `-32601 Method not found`; this pinned-SDK behaviour is locked
  in by protocol tests and will change (by design) in M009-S02.
- The MCP package ships `dist/` + `README.md` only, mirroring the root
  package's minimal `files` policy.

## Rejected alternatives

- **Separate repository (option 1):** the spec explicitly forbids a new
  repository (§2) and wants shared CI, lockfile and review history.
- **Embedding MCP in the root SDK (option 3):** would put MCP protocol
  dependencies on the published SDK's surface, violating spec §1 ("must
  not be embedded into the SDK's public runtime surface") and bloating
  every SDK consumer's install.
- **v1 `@modelcontextprotocol/sdk` (option 2):** maintenance line
  implementing only spec ≤2025-11-25; the project would start on a
  frozen major and immediately face a migration (the exact hazard spec
  §6 warns against).
- **Both transports from day one (transport option 2):** remote HTTP
  requires an accepted authentication/authorization design first
  (spec §8); shipping it early would create an unauthenticated
  data-exfiltration surface (M009 risk table).
- **stdio + legacy SSE (transport option 3):** SSE is deprecated in the
  2025-03-26+ specification; adding it needs a recorded compatibility
  requirement and its own ADR (spec §6).

## References

- M009 milestone spec §2, §5, §6, §8, §11:
  `milestones/milestones/M009-sage-accounting-mcp.md`
- Sprint M009-S01: `milestones/sprints/M009-S01-mcp-foundation.md`
- npm registry metadata for `@modelcontextprotocol/server@2.4.0` —
  `https://registry.npmjs.org/@modelcontextprotocol/server/2.4.0`
  (accessed 2026-11-29)
- npm registry metadata for `@modelcontextprotocol/sdk@1.32.2` and npm
  package README (v1 maintenance-line notice) —
  `https://registry.npmjs.org/@modelcontextprotocol/sdk` (accessed 2026-11-29)
- Official TypeScript SDK releases, tag `v2.4.0` (2026-10-23) —
  `https://github.com/modelcontextprotocol/typescript-sdk/releases`
  (accessed 2026-11-29)
- Official documentation, "Build an MCP server", MCP spec revision
  2026-07-28 —
  `https://modelcontextprotocol.io/docs/2026-07-28/develop/build-server.md`
  (accessed 2026-11-29)
- ADR-014 (build/release tooling), ADR-018 (toolchain retention) —
  house ADR format precedents
