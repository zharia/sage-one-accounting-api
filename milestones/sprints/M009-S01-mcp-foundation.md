# Sprint M009-S01 — MCP Architecture, Package and Protocol Foundation

- **Milestone:** M009
- **Status:** completed
- **Dates:** opened 2026-11-29 / closed 2026-11-29

## Sprint objective

Establish the MCP package boundary and a minimal, independently testable stdio server without moving or destabilising the existing SDK.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Inspect current package scripts, TS configs, test conventions, exports and Nix environment; document compatibility constraints | — | | done |
| 2 | Verify official MCP TypeScript SDK stable version, package names, Node 24 support, transport API and Zod compatibility | 1 | | done |
| 3 | Record ADR for monorepo boundary, package naming, MCP SDK major version and transport strategy | 1–2 | | done |
| 4 | Extend pnpm workspace to include `packages/*`; preserve root SDK as a package | 3 | | done |
| 5 | Create `@bytemoney/sage-one-accounting-mcp` package with independent TS config, build, test and package exports | 4 | | done |
| 6 | Implement server factory and minimal stdio executable; keep startup separate from capability registration | 5 | | done |
| 7 | Add protocol tests for initialize, server metadata, empty capability discovery, malformed input and clean shutdown | 6 | | done |
| 8 | Verify root SDK build/test/package remains unchanged; update lockfile and Nix only when necessary | 4–7 | | done |
| 9 | Add MCP architecture and local-development documentation | 5–8 | | done |

## Task dependencies

- SDK version and official MCP package/API verification must precede dependency pinning.
- The root package must remain at repository root; no package relocation or mass refactor.
- Capability handlers are deliberately excluded from this sprint.

## Definition of Done

- [x] Independent MCP workspace package exists and builds.
- [x] Root SDK package identity, exports and release scripts remain intact.
- [x] Exact MCP SDK package versions are pinned and documented in an ADR.
- [x] Stdio server starts, initializes and shuts down cleanly.
- [x] Protocol tests cover initialization and lifecycle.
- [x] Root SDK and MCP package both pass their relevant checks.
- [x] No secrets or Sage credentials are required for protocol tests.
- [x] `pnpm-lock.yaml`, Nix and workspace files are reproducible.
- [x] Docs describe package boundaries and local startup.

## Verification requirements

- `pnpm install --frozen-lockfile`
- Root SDK `pnpm verify`
- MCP package build, typecheck and Vitest suite
- Packed-package inspection for the MCP package
- Protocol-level stdio initialize/shutdown test

## Completion report

_Appended on close: files changed, exact MCP SDK version, ADR reference, commands and results, package artifact evidence, deviations and debt._

### Files changed

**New — `packages/mcp-server/` (independent workspace package)**
- `package.json` — `@bytemoney/sage-one-accounting-mcp@0.1.0`, `"private": true`, ESM, `engines.node >=24.0.0`, `bin: sage-one-accounting-mcp → dist/cli.js`, own `build`/`typecheck`/`test`/`verify` scripts; only MCP-SDK dependency, never in root `dependencies`.
- `tsconfig.json` + `tsconfig.build.json` — standalone strict configs mirroring root settings (root `tsconfig.json` untouched).
- `vitest.config.ts` — package-local suite (`tests/protocol/**/*.test.ts`), documented choice: separate from root `vitest.config.ts` so neither suite picks up the other's tests.
- `src/index.ts` (minimal exports), `src/cli.ts` (executable entry, shebang preserved in `dist/cli.js`), `src/server/create-server.ts` (server factory), `src/server/register-capabilities.ts` (sole capability-registration point — empty/approved-empty in S01), `src/server/run-stdio.ts` (startup, signals — separated from registration per spec §5).
- `tests/protocol/helpers.ts` + `initialize.test.ts`, `empty-capabilities.test.ts`, `malformed-input.test.ts`, `shutdown.test.ts` — 12 tests.
- `README.md` — pre-release status, layout, commands.

**Modified**
- `pnpm-workspace.yaml` — added `packages/*` alongside `"."`.
- `package.json` (root) — additive scripts only: `test:mcp`, `verify:mcp`; `name`/`version`/`exports`/`files`/release scripts untouched.
- `scripts/verification/verify.sh` — `pnpm verify:mcp` appended inside step 4 (10 steps and numbering intact; comment in file justifies it so CI covers `packages/*`).
- `eslint.config.js` — ignore patterns generalised `dist/**`/`coverage/**` → `**/dist/**`/`**/coverage/**` (root `eslint .` started covering `packages/*/dist`); no rule changes.
- `pnpm-lock.yaml` — +23 lines: new `packages/mcp-server` importer, `@modelcontextprotocol/server@2.4.0`, `@modelcontextprotocol/core@2.4.0`; `zod` dedupes onto existing `4.6.7`; root importer untouched.
- `docs/mcp/README.md` — status now "in progress — M009-S01", links ADR-019, package and commands; implemented vs planned docs split.
- `docs/decisions/decision-index.md` — ADR-019 row + closing prose updated.
- `milestones/technical-debt.md` — TD-012 added (engines-matrix CI gap).

**New docs**
- `docs/architecture/adr/ADR-019-mcp-package-boundary.md`
- `docs/mcp/architecture.md` — package boundary, lifecycle, capability registry, transports (implemented vs planned clearly marked).
- `docs/mcp/local-development.md` — build/test/run commands, manual handshake snippet, client wiring example (flagged as not live-verified).

### Exact MCP SDK version and sources (accessed 2026-11-29)

- Pinned: **`@modelcontextprotocol/server` `2.4.0`** (exact, MCP package `dependencies` only); transitive `@modelcontextprotocol/core@2.4.0`. Current stable **v2** line implementing MCP spec **2026-07-28**; v1 `@modelcontextprotocol/sdk@1.32.2` is the maintenance line (not used).
- Sources verified:
  - `https://registry.npmjs.org/@modelcontextprotocol/server/2.4.0` — `engines.node >=20`, `type: module`, `zod ^4.2.0` regular dependency, exports `.` and `./stdio`.
  - `https://github.com/modelcontextprotocol/typescript-sdk/releases` tag `v2.4.0` (2026-10-23) — split-package layout and v1 maintenance notice.
  - `https://modelcontextprotocol.io/docs/2026-07-28/develop/build-server.md` — `McpServer` constructor, `registerTool`, `serveStdio(factory, options)`, stdio stdout hygiene.
  - API facts additionally confirmed against the shipped 2.4.0 `.d.mts` declarations in `node_modules` (not guessed): `serveStdio` → `StdioServerHandle.close()`, factory signature, stdin-EOF close semantics.
- Zod: SDK needs `^4.2.0`; repo pins `4.6.7` → single Zod 4 major, no mixing. Node: SDK `>=20`, repo `>=24` → package `>=24.0.0`. TS ≥6 note from official npm README (needs `"types": ["node"]`) satisfied by package tsconfig.

### ADR reference

- **ADR-019** — `docs/architecture/adr/ADR-019-mcp-package-boundary.md` (accepted, 2026-11-29): workspace boundary, package naming + private-now/publishable-later posture (spec §11 gates), exact SDK pinning with sources, stdio-first/Streamable-HTTP-later/no-SSE transport strategy, Node/Zod conclusions, verify integration choice. Indexed in `docs/decisions/decision-index.md`.

### Commands run and results

| Command | Result |
|---|---|
| `pnpm install` | OK — 2 workspace projects; lockfile +23 lines |
| `pnpm install --frozen-lockfile` | OK — "Already up to date" (reproducible) |
| `pnpm lint` / `pnpm format:check` | OK — exit 0 |
| Root `pnpm verify` (run twice) | **Exit 0, "All verification steps passed"** — all 10 steps; step 4 = root 107 tests (12 files) **+** MCP `typecheck+build` + 4 files/12 tests; steps 6 `build`, 7 `attw`, 9 `pack --dry-run` unchanged |
| `pnpm test:mcp` / `pnpm verify:mcp` (package) | OK — `tsc --noEmit` clean, `tsc` build emits `dist/`, **12/12 protocol tests pass** (~0.7s, offline) |
| `pnpm pack --dry-run` (in `packages/mcp-server/`) | Tarball `bytemoney-sage-one-accounting-mcp-0.1.0.tgz`: `dist/**` (js+dts+maps), `LICENSE`, `package.json`, `README.md` only |

### Package artifact evidence

`pnpm pack --dry-run` output above: `bin` resolves to `dist/cli.js` (shebang `#!/usr/bin/env node` preserved — verified), `files` whitelist limits payload to `dist` + `README.md` (+ LICENSE auto-included), no source, tests or secrets in the tarball.

### Deviations from the sprint text

1. **`verify.sh` step 4 extended** with `pnpm verify:mcp` (allowed by task 8: all 10 steps and numbering kept intact, comment in file documents the justification). Chosen over a separate 11th step to keep the documented "10 steps" contract and give CI coverage of `packages/*`.
2. **`eslint.config.js` ignore patterns** generalised to `**/dist/**`/`**/coverage/**` — mechanical necessity once `packages/*` exists (root `eslint .` otherwise lints built output); no rule or `languageOptions` changes were needed.
3. **Root `package.json` gained two additive scripts** (`test:mcp`, `verify:mcp`) — package identity/exports/files/release untouched.
4. **`server/discover` (2026-07-28 modern-era opening) answered `-32601`** against this pinned build, both with and without a `protocolVersion` claim, although official docs describe a discovery probe on `serveStdio`. Characterised but **not asserted by tests**; deferred for verification in M009-S05 (remote/era work). No modern-era claims are made anywhere in docs.
5. Package is **`private: true`** rather than versioned-for-publish: spec §11 forbids publishing before consumer/security/M008 gates; `pnpm pack` still works for artifact inspection. Justified in ADR-019 §2.
6. Local environment ran Node v26.8.2 (≥24); CI engines matrix (24/26) and Nix shell pin remain authoritative.

### Open debt and questions

- **TD-012** (low, `schedule` → M009-S05): engines-matrix CI job runs only root checks; MCP checks run in the Nix `pnpm verify` job (step 4).
- Modern-era (`server/discover`) protocol opening unverified — investigate against official docs/SDK before S05 (see deviation 4).
- No capability, security, mutation, HTTP or release work claimed; `docs/mcp/` planned docs (`capabilities.md`, `security.md`, `remote-deployment.md`, `testing.md`) remain unwritten by design.
