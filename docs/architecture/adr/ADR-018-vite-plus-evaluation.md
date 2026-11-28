# ADR-018: Vite+ evaluation — retain the discrete toolchain

- **Status:** accepted
- **Date:** 2026-11-27
- **Amends:** ADR-014 (discharges the "Vite+ evaluation gate before M007")

## Context

Spec §4.4 asks the project to evaluate Vite+ (VoidZero's unified toolchain)
where stable. ADR-014 deferred that evaluation to an explicit gate before
M007 and recorded the interim stance (discrete `tsc` + Vitest + ESLint +
Prettier). M008 WP008.6 §5.6.3 requires the outstanding decision to be
resolved in an ADR.

The evaluation material has changed since ADR-014 was written:

- Vite+ 1.0 was released **2026-09-28**: stable, MIT-licensed, free
  (announcement: voidzero.dev/posts/announcing-vite-plus-1-0).
- Current release at evaluation date: **v1.8.0 (2026-11-24)**.
- `vp` exposes nine commands (`create`, `install`, `dev`, `check`, `test`,
  `build`, `pack`, `run`, `env`), configured from one `vite.config.ts`.
- `vp check` = Oxfmt + Oxlint + type checks; `vp test` wraps Vitest;
  `vp pack` wraps tsdown; `vp build`/`vp dev` are Vite 8 + Rolldown;
  `vp run` is a caching task runner; `vp hooks` provides git hooks.
- The CLI installs via a `curl | bash` installer, manages its own Node
  runtime and package manager by default, and offers `setup-vp` for
  GitHub Actions / GitLab CI.

**Vitest and Vite+ are not the same thing.** This repository already uses
Vitest (the test runner); that fact alone does not satisfy the Vite+
evaluation requirement (spec §4.4, WP008.6 §5.6.3).

## Problem

Does Vite+ provide a material advantage for this SDK, and is adopting it
compatible with the project's Nix + pnpm environment, reproducibility
requirements, CI, test runner, and maintenance budget?

## Options considered

1. **Adopt Vite+ fully** — run `vp migrate`, replace ESLint/Prettier with
   Oxlint/Oxfmt, drive build/test/lint/format through `vp`.
2. **Retain the discrete toolchain** — keep `tsc` + Vitest + ESLint +
   Prettier + Changesets inside the Nix shell, and re-evaluate Vite+ later
   under an explicit condition.
3. **Partial adoption** — add Vite+ for selected commands (e.g. `vp check`)
   while keeping the rest.

## Decision

**Option 2 — retain the existing toolchain**, evaluated against the six
considerations required by WP008.6 §5.6.3:

### 1. Material advantage

This repository ships a **Node library**, not an application. There is no
dev server, no HMR, no browser bundle: the build is `tsc -p
tsconfig.build.json` emitting ESM + `.d.ts` (ADR-002), where bundling would
only risk output-fidelity loss. The genuine candidates for advantage are
`vp check` (Oxlint is vendor-benchmarked 50–100× faster than ESLint) and
`vp run` task caching. The lint surface here is small — typescript-eslint
recommended plus ~8 project rules (`eslint.config.js`) and one custom
architectural-boundary script — so the absolute saving is seconds per run.
`vp test` wraps the Vitest already in use, and our `verify.sh` already runs
the full suite in one script. **No material advantage for this project
shape today.**

### 2. Nix and pnpm compatibility

The environment is pinned by `flake.nix`/`flake.lock`: Node 24 +
corepack-enforced `pnpm@11.26.0`, with CI entering it via `nix develop`.
Vite+ by default **takes over runtime and package-manager resolution**
(`vp env`), installing tools into its own directories, and is itself
installed by a global `curl | bash` script outside the flake. Running it
`vp env off`-style inside the Nix shell discards most of its value while
still adding a second source of tool versions. Adopting it would mean
either unpinning the environment from Nix or running a toolchain manager
that fights the pin. **Poor fit.**

### 3. Build reproducibility

Today every tool version is exact (`save-exact=true`) and locked twice:
`pnpm-lock.yaml` and `flake.lock`. A single `vite-plus` dependency tested
as a unit is a real maintenance plus, but the global `vp` CLI and its
runtime installer sit outside both locks; CI would depend on whatever the
installer resolves that day unless the CLI itself is pinned/vendored —
work Vite+ does not yet provide a documented Nix packaging path for.

### 4. CI integration

CI has three workflows built around Nix and pnpm: `nix flake check` +
`nix develop --command pnpm verify`, a Node engines matrix (24/26) using
`pnpm/action-setup` + `setup-node`, plus CodeQL and documentation checks.
`setup-vp` would replace the Node/pnpm setup steps but not the Nix steps,
so migration means rewriting both job styles and re-proving the release
workflow (just repaired in WP008.5) against a new runner stack — mid-milestone.

### 5. Test-runner compatibility

Vitest 5.1.x is already the runner for unit, integration, contract and type
tests (`vitest.config.ts`, `vitest.live.config.ts`, typecheck mode, v8
coverage thresholds). `vp test` delegates to the same runner, so adoption
changes invocation, not capability. Nothing in the test strategy requires
Vite+; nothing is blocked without it.

### 6. Migration cost and maintenance

Cost: repo-wide reformat (Prettier → Oxfmt), re-validating the hard
`no-explicit-any` ban (AGENTS.md rule 7) and typescript-eslint rules under
Oxlint equivalents, rewriting `verify.sh` steps 1–2, Dependabot config,
`docs/development/toolchain.md`, contributor/agent instructions, and
re-proving CI + release — all while M008 (the quality milestone) is
in flight. Maintenance saving for a single-package repo with weekly
Dependabot PRs is marginal: the current cluster is five well-understood,
individually replaceable tools.

## Consequences

- **TD-005 disposition changes from `schedule → M007` to `accept`**: the
  evaluation is complete and the current toolchain is retained; rationale
  lives here.
- `docs/development/toolchain.md` and `docs/api/known-limitations.md`
  record the outcome instead of "evaluated at M007".
- **Explicit review condition** (re-evaluate when either holds, not later
  than the M007/1.0 milestone review):
  1. Vite+ reaches its announced feature-complete scope (`vp release`,
     `vp docs`, remote caching) **and** offers a reproducible install path
     that can be pinned by `flake.lock` (version-pinned installer or a
     packaged `vp`); or
  2. the project takes on an application/monorepo build where
     `vp dev`/`vp build`/`vp run` caching become material.
- `scripts/verification/verify.sh` abstracts tool choice, so a later
  migration stays a tooling-only change (as ADR-014 anticipated).
- Vitest remains the test runner under either outcome.

## Rejected alternatives

- **Option 1 (full adoption now):** no material gain for a `tsc`-built
  Node library, direct conflict with the Nix pin, and large mid-milestone
  churn across lint/format/CI/docs. Spec §4.4 explicitly warns against
  adopting unstable tooling for fashion; 1.0 is described by its authors
  as "far from feature-complete".
- **Option 3 (partial adoption):** two parallel lint/format/tool-version
  surfaces (ESLint+Prettier *and* Oxlint+Oxfmt) double the documentation
  and instruction burden for no measurable benefit.

## References

Spec §4.4, §4.5, §18; ADR-002 (module/packaging), ADR-013 (testing),
ADR-014 (build/release tooling, amended by this ADR);
`docs/development/toolchain.md`; `milestones/technical-debt.md` TD-005;
VoidZero, *Announcing Vite+ 1.0* (2026-09-28);
`voidzero-dev/vite-plus` releases through v1.8.0 (2026-11-24).
