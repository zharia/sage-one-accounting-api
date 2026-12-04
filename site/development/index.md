---
layout: documentation
title: Development
description: The repository's reproducible toolchain, verification model, test suites and contribution expectations.
section: ENGINEERING / CONTRIBUTORS
permalink: /development/
---

The SDK is developed as a contract-driven TypeScript project. Changes to public behaviour should be accompanied by the corresponding API contract, schema, tests and documentation updates.

## Toolchain

The repository uses:

- TypeScript with strict compiler settings and native ESM output.
- Node.js 24 as the pinned development runtime.
- pnpm 11.26.0, pinned through the package metadata.
- Nix flakes for a reproducible local and CI environment.
- Vitest for unit, integration, contract, property and type tests.
- MSW and injected Fetch implementations for controlled transport tests.
- ESLint and Prettier for static quality gates.

## Start a development environment

~~~bash
git clone https://github.com/zharia/sage-one-accounting-api.git
cd sage-one-accounting-api

nix develop
pnpm install
pnpm verify
~~~

The Nix development shell provides the pinned Node.js and pnpm toolchain. The project does not require NixOS; Nix is used to make the environment reproducible.

## Useful commands

| Command | Purpose |
|---|---|
| pnpm build | Compile ESM output, declaration files and source maps |
| pnpm typecheck | Run strict TypeScript checks |
| pnpm test | Run the non-live test suites |
| pnpm test:live | Run the separately gated live API suite |
| pnpm lint | Run ESLint |
| pnpm format | Format the repository with Prettier |
| pnpm verify | Run the comprehensive verification pipeline |
| pnpm discover:models | Discover missing model and enum documentation |
| pnpm generate:domains | Regenerate domain modules and the client from the endpoint catalogue |

## Verification is evidence, not a badge

The project classifies verification by what each test establishes:

| Level | Evidence | Meaning |
|---|---|---|
| V0 | Static and compile-time | Type constraints, module boundaries and code-quality checks |
| V1 | Unit | Isolated function/component correctness |
| V2 | Generated contract | Schema/type correctness against recorded source contracts |
| V3 | Fixture integration | Behaviour against representative recorded request/response fixtures |
| V4 | Mocked transport integration | Behaviour across SDK components using controlled simulated responses |
| V5 | Live API integration | Compatibility against the actual Sage API |

The ordinary test and verification pipelines do not imply V5 live verification. The live suite is separate, explicitly opted into and requires dedicated Sage credentials and a suitable test company. Destructive and financial operations are not enabled by default.

## Test suites

- **Unit:** isolated client, transport, scheduler, schema and utility behaviour.
- **Integration:** multi-component flows using a mocked transport.
- **Contract:** every discovered operation is checked against its recorded fixture contract.
- **Type:** compile-time public API assertions.
- **Property:** invariants such as decimal, OData and pagination behaviour.
- **Live:** opt-in read-only checks against the actual service, separately gated.

## Contribution expectations

Before changing a service or operation, inspect the endpoint catalogue and the existing domain module. Preserve the public module boundaries. A change should include the evidence appropriate to the affected layer and update its documentation in the same change.

Never use production accounting data in fixtures, tests or issue reports. Do not submit credentials, API keys, customer information or financial records to public issues.

## Canonical contributor material

- [Repository contribution guide](https://github.com/zharia/sage-one-accounting-api/blob/main/CONTRIBUTING.md)
- [Agent and implementation guides](https://github.com/zharia/sage-one-accounting-api/tree/main/docs/agents)
- [Verification levels](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/verification-levels.md)
- [Testing policy](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/development/testing.md)
- [Milestone roadmap](https://github.com/zharia/sage-one-accounting-api/blob/main/milestones/roadmap.md)
