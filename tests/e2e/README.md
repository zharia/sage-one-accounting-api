# End-to-end tests (`tests/e2e/`)

Consumer-level verification added by **M008 WP008.6 §5.6.4**.

## What runs here

| File | Purpose |
|---|---|
| `packed-consumer.test.ts` | Builds the SDK, packs it (`pnpm pack`), installs the tarball into a throwaway project, runs the consumer program against it. |
| `consumer/consumer.mjs` | The consumer program: imports the SDK **as a package** (never repository source), configures auth against a controlled mock transport, calls a representative domain service (`customers.list` / `customers.get`), asserts request shaping (apikey, `CompanyId`, `Authorization: Basic`), model validation, request/response validation failures, typed HTTP error propagation (401/404/500), no-retry of financial mutations, no credential leakage in errors, and graceful shutdown. |

Included in `pnpm test` (and therefore `pnpm verify` and every CI run).

## How it differs from the other test layers

- **Contract tests** (`tests/contract/`) import source directly and prove
  request/response fidelity to recorded fixtures (`contracts/fixtures/`).
- **E2E tests** (here) prove the *published artefact* works for an external
  consumer: pack → install → import → call → typed errors. Transport is a
  controlled mock; no request reaches Sage.
- **Live tests** (`tests/live/`, opt-in `pnpm test:live`, WP008.4) call the
  real Sage API and need sandbox credentials.

## Requirements

- Network on first run only (pnpm store must hold the SDK's runtime deps
  `pino` + `zod`; the repository install already provides them).
- `pnpm build` runs inside the test — `dist/` is packed from scratch.
