# Releasing

Tooling: Changesets (ADR-014). Policy: spec §23.4.

## Flow

```bash
pnpm changeset          # describe the change (major/minor/patch) — with the PR
pnpm version-packages   # apply changesets -> version bump + CHANGELOG update (or CI does it)
pnpm release            # build + changeset publish
```

CI (`.github/workflows/release.yml`) on push to `main`:

1. Nix environment + frozen-lockfile install
2. `pnpm verify` (must pass)
3. `changesets/action` — opens a **Version PR** while changesets accumulate; when merged with publish configured, publishes to npm

## Requirements before first publish

- [ ] `NPM_TOKEN` repository secret configured
- [ ] npm package name `@bytemoney/sage-one-accounting-api` access confirmed (org publishing rights)
- [ ] README/CHANGELOG/LICENSE/NOTICE in package `files` (already set)
- [ ] `pnpm verify` green including `attw`

## MCP package — independent release (M009-S05)

`@bytemoney/sage-one-accounting-mcp` versions on its own changeset line
(`.changeset/config.json` sets `privatePackages: { version: true, tag: false }`):
its changesets bump only that package and author
`packages/mcp-server/CHANGELOG.md`.

- **The package is `private: true`.** `changeset publish` skips private
  packages (publish-side filter), so the *single* gate-crossing step for the
  MCP package is flipping `private: false` — which must not happen until
  M008 is accepted (WP008.4/WP008.5) or a documented exception is approved.
- **`.changeset/pre/` must only contain changesets whose package names
  exist in the workspace.** Changesets v3 reads that folder as *pending*
  changesets on every `status`/`version` run; consumed/historical changesets
  belong in `.changeset/archive/` (see its README — the M009-S05 preflight
  found the release pipeline blocked by exactly this).
- SDK compatibility is declared by the exact `@bytemoney/sage-one-accounting-api`
  dependency resolved from the workspace at pack time and asserted by
  `tests/e2e/mcp-packed-consumer.test.ts`.

Preflight evidence (M009-S05, 2026-12-05): `changeset status` →
`minor: @bytemoney/sage-one-accounting-mcp`; `changeset version` →
`0.1.0 → 0.2.0-next.0` + CHANGELOG entry, then **reverted** (no publish);
`changeset publish-plan` → `No projects to publish or tag`.

## Rules

- Semantic versioning; a public TypeScript interface change may be breaking even when Sage's API did not change (spec §23.4).
- Updated changelog + passing CI required for every release.
- Version compatibility review: does the SDK still target the intended Sage API version (`SAGE_API_VERSION`)?
- Release notes generated from changesets.
- Pre-1.0: minor bumps may break; documented in SUPPORT.md.
