# Sprint M009-S05 — Remote Transport, Deployment and Independent Release

- **Milestone:** M009
- **Status:** planned
- **Dates:** opened — TBD / closed — TBD

## Sprint objective

Deliver authenticated Streamable HTTP operation, production deployment guidance and an independently consumable MCP package without weakening the local stdio implementation.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Verify official Streamable HTTP transport requirements and current MCP SDK APIs; record any additional protocol/security decisions | M009-S01 | | not-started |
| 2 | Implement Streamable HTTP using the same server factory and capability registry as stdio | 1, M009-S03 | | not-started |
| 3 | Define and implement remote authentication, session lifecycle, tenant binding and authorization integration | M009-S03 | | not-started |
| 4 | Enforce TLS deployment assumptions, origin/host validation, request/body limits, timeouts and per-principal/company throttling | 2–3 | | not-started |
| 5 | Implement graceful shutdown, health/readiness behaviour and structured operational telemetry | 2–4 | | not-started |
| 6 | Add remote protocol and security integration tests, including unauthenticated access, invalid origin, session fixation/reuse and tenant escape attempts | 2–5 | | not-started |
| 7 | Add clean consumer project test: install packed SDK and MCP packages, launch documented stdio command, initialize and invoke a read-only tool | M009-S02, M009-S03 | | not-started |
| 8 | Add independent Changesets release configuration, package metadata, README, changelog and SDK compatibility declaration | 7 | | not-started |
| 9 | Document deployment, reverse-proxy assumptions, secrets, monitoring, upgrades and rollback | 1–8 | | not-started |
| 10 | Complete release review against M008 evidence gates and M009 acceptance criteria | 1–9 | | not-started |

## Task dependencies

- Remote transport cannot be enabled without S03 security acceptance.
- The same capability registry and authorization pipeline must serve stdio and Streamable HTTP.
- Package release is independent of SDK release but must declare a tested SDK compatibility range.
- Production release is blocked until M008 is accepted or an explicit, documented exception is approved.

## Definition of Done

- [ ] Streamable HTTP transport works with the official MCP client implementation.
- [ ] Authentication, session and tenant context are enforced server-side.
- [ ] Origin/host validation and deployment controls are documented and tested.
- [ ] Stdio and HTTP expose identical approved capabilities and security semantics.
- [ ] Health/readiness, shutdown and operational telemetry are implemented.
- [ ] Remote security tests pass.
- [ ] Packed consumer project installs and launches both packages successfully.
- [ ] MCP package publishes independently with correct metadata and compatibility declaration.
- [ ] Deployment and operational documentation is complete.
- [ ] Production gates and residual risks are explicitly reviewed.

## Verification requirements

- Protocol interoperability test with official MCP client.
- Remote transport integration and adversarial security tests.
- Packed consumer install/launch test under Node 24.
- Changesets dry-run or equivalent package-release preflight.
- Root SDK `pnpm verify` and all MCP package checks.
- Live Sage tests only through dedicated sandbox configuration.

## Completion report

_Appended on close: transport/client evidence, security test results, package artifact and release evidence, compatibility range, deployment docs and residual debt._
