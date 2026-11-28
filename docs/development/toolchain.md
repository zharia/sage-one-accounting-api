# Toolchain

Pinned in `package.json` / `flake.nix` / `flake.lock`. Full rationale: ADR-014.

| Concern | Choice | Version (pinned) |
|---|---|---|
| Language | TypeScript (strict) | 6.0.3 — capped below 7.x until typescript-eslint supports the native compiler |
| Runtime | Node.js LTS | 24 (engines `>=24`; CI matrix also tests 26) |
| Package manager | pnpm | 11.26.0 (`packageManager`, corepack-enforced) |
| Environment | Nix Flakes | nixos-unstable locked |
| Testing | Vitest (+ MSW, fast-check, coverage-v8) | 5.1.x / 3.x / 4.x |
| HTTP | Native Fetch | Node built-in |
| Runtime schemas | Zod | 4.x |
| Logging | Pino (behind `SageLogger`) | 10.x |
| Lint / format | ESLint + typescript-eslint / Prettier | 10.x / 8.x / 3.x |
| Release | Changesets | 2.x |
| Package check | `@arethetypeswrong/cli` | 0.18.x |
| Docs API reference | TypeDoc | **deferred (M008 WP008.6 decision — TD-003, see below)** |
| Unified toolchain | Vite+ | **evaluated (WP008.6): retained discrete toolchain — [ADR-018](../architecture/adr/ADR-018-vite-plus-evaluation.md)** |

## Rules

- pnpm only — never npm/yarn; `pnpm-lock.yaml` committed; `--frozen-lockfile` in CI.
- Exact versions (`save-exact=true` in `.npmrc`).
- No dev dependencies in runtime `dependencies`.
- Upgrades are deliberate PRs: Dependabot weekly, review + `pnpm verify`.

## Type tests

Vitest type testing (`--typecheck`, `*.test-d.ts`) — chosen over `tsd` to keep one runner (ADR-013).

## Vite+ boundary

Spec §4.4 prefers Vite+ where stable. This project uses Vite-ecosystem tooling (Vitest) already. **Vite+ was evaluated in M008 (WP008.6) against the six required considerations and the discrete toolchain is retained** — see [ADR-018](../architecture/adr/ADR-018-vite-plus-evaluation.md) for the full rationale and the explicit re-evaluation condition. The verification script abstracts tool choice so a later migration stays cheap.

## TypeDoc (deferred — WP008.6 §5.6.5 decision, 2026-11-27)

TypeDoc was wired in M003 per the original plan but never produced a site;
`docs/reference/` is hand-curated instead. **Decision: keep deferring.**

Reason:

- Doc-comment coverage is ~2% (17 of 837 exported symbols carry TSDoc).
  Generating now would publish a skeletal, mostly descriptionless reference
  that reads as authoritative — worse than the curated tables.
- Hosting is undecided (GitHub Pages vs in-repo HTML vs release artefact);
  that belongs with the 1.0 release-pipeline decision (M007), not mid-M008.

**Future acceptance condition (M007):** either

1. TypeDoc is wired — `typedoc` dev dependency, `pnpm docs` script, a CI
   step that builds the site, `--excludeInternal` so internals stay hidden,
   TSDoc present on ≥95% of the exports reachable from `src/index.ts`, and
   a published location for the HTML — **or**
2. TD-003 is closed as `wontfix` with a recorded rationale if the curated
   reference remains the chosen format.

Until one of those lands, TD-003 stays open.
