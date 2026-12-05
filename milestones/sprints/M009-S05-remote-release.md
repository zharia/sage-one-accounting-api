# Sprint M009-S05 — Remote Transport, Deployment and Independent Release

- **Milestone:** M009
- **Status:** complete
- **Dates:** opened — 2026-12-04 / closed — 2026-12-05

## Sprint objective

Deliver authenticated Streamable HTTP operation, production deployment guidance and an independently consumable MCP package without weakening the local stdio implementation.

## Included tasks

| # | Task | Depends on | Owner | State |
|---|---|---|---|---|
| 1 | Verify official Streamable HTTP transport requirements and current MCP SDK APIs; record any additional protocol/security decisions | M009-S01 | agent | complete |
| 2 | Implement Streamable HTTP using the same server factory and capability registry as stdio | 1, M009-S03 | agent | complete |
| 3 | Define and implement remote authentication, session lifecycle, tenant binding and authorization integration | M009-S03 | agent | complete |
| 4 | Enforce TLS deployment assumptions, origin/host validation, request/body limits, timeouts and per-principal/company throttling | 2–3 | agent | complete |
| 5 | Implement graceful shutdown, health/readiness behaviour and structured operational telemetry | 2–4 | agent | complete |
| 6 | Add remote protocol and security integration tests, including unauthenticated access, invalid origin, session fixation/reuse and tenant escape attempts | 2–5 | agent | complete |
| 7 | Add clean consumer project test: install packed SDK and MCP packages, launch documented stdio command, initialize and invoke a read-only tool | M009-S02, M009-S03 | agent | complete |
| 8 | Add independent Changesets release configuration, package metadata, README, changelog and SDK compatibility declaration | 7 | agent | complete |
| 9 | Document deployment, reverse-proxy assumptions, secrets, monitoring, upgrades and rollback | 1–8 | agent | complete |
| 10 | Complete release review against M008 evidence gates and M009 acceptance criteria | 1–9 | agent | complete |

## Task dependencies

- Remote transport cannot be enabled without S03 security acceptance. *(Satisfied: S03 closed at `82667d2`.)*
- The same capability registry and authorization pipeline must serve stdio and Streamable HTTP. *(Satisfied: one `createSageMcpServer` factory behind the official `createMcpHandler(factory)`; parity asserted in `tests/http/gate.test.ts`.)*
- Package release is independent of SDK release but must declare a tested SDK compatibility range. *(Satisfied: exact workspace SDK dependency, resolved to the packed tarball by the consumer test; `changeset status` shows the MCP package alone.)*
- Production release is blocked until M008 is accepted or an explicit, documented exception is approved. *(**Not satisfied** — no exception requested; see the release-review gate table.)*

## Definition of Done

- [x] Streamable HTTP transport works with the official MCP client implementation. — `tests/http/interop.test.ts` drives the shipped `@modelcontextprotocol/client@2.4.0` `StreamableHTTPClientTransport` (injected `fetch`, no sockets) through initialize → `tools/list` (matches `SAGE_MCP_TOOL_NAMES`) → `tools/call`, plus a rejected bad token. **2/2 green.**
- [x] Authentication, session and tenant context are enforced server-side. — Gate ladder in `src/http/gate.ts` (bearer auth via official `verifyBearerToken` before any dispatch); principals file `src/security/remote.ts` (`parseRemotePrincipals`, salted SHA-256 digests, `timingSafeEqual`, company must equal `SAGE_COMPANY_ID`, fail-closed load); sessions `src/http/sessions.ts` (server-minted `Sage-Session-Id`, token-fingerprint + principal/tenant/company binding, idle 30 min / absolute 12 h TTLs, bounded map). Tests: `tests/http/gate.test.ts` "authentication" + "session lifecycle" (fixation, reuse, tenant escape), `tests/http/session-registry.test.ts` (token/tenant/company mismatch, TTL, eviction, fingerprint salt).
- [x] Origin/host validation and deployment controls are documented and tested. — `docs/mcp/deployment.md` (§3 controls, §5 proxy, §7 wire ladder); tests assert `403` host, `403` origin, `413` body bound, `415` content type, `429` + `Retry-After`, `504` response bound, `503` draining, `405`/`404` routing.
- [x] Stdio and HTTP expose identical approved capabilities and security semantics. — Both transports build from `createSageMcpServer` + `registerCapabilities` (`run-stdio.ts` / `run-http.ts`); HTTP `tools/list` asserted equal to the stdio registry constant (`SAGE_MCP_TOOL_NAMES` = 13 names incl. mutations) and a read/write denial is audited with `mode: "remote-http"` through the same guard.
- [x] Health/readiness, shutdown and operational telemetry are implemented. — `GET /healthz` (liveness) and `GET /readyz` (503 while `client_not_configured` or draining) in the gate; `run-http.ts` drains on SIGINT/SIGTERM (`beginDraining` → refuse MCP traffic → close in-flight → close client → exit 0); one redacting telemetry line per request + payload-free JSON audit events on stderr.
- [x] Remote security tests pass. — `tests/http/` **4 files / 39 tests** green; whole security surface `tests/security/` **8 files / 90 tests** green; package total **29 files / 264 tests** (`pnpm verify:mcp`).
- [x] Packed consumer project installs and launches both packages successfully. — `tests/e2e/mcp-packed-consumer.test.ts` packs both tarballs, installs them into a throwaway pnpm consumer (workspace override pins the MCP package's SDK dependency to the **packed** tarball), spawns the documented `sage-one-accounting-mcp` bin and drives initialize → `tools/list` → `tools/call operations.get` → `OPERATION_NOT_FOUND`, with an empty stderr. **2/2 green (~20 s).**
- [x] MCP package publishes independently with correct metadata and compatibility declaration. — `.changeset/config.json` `privatePackages: { version: true, tag: false }`, pending changeset `.changeset/mcp-streamable-http.md` (minor), authored `packages/mcp-server/CHANGELOG.md`, package README metadata (`bin`, `exports`, `engines >= 24`, exact SDK dependency). Preflight: `changeset status` → `minor: @bytemoney/sage-one-accounting-mcp`; `changeset version` → `0.1.0 → 0.2.0-next.0` + CHANGELOG entry (then **reverted** — no publish); `changeset publish-plan` → `No projects to publish or tag`. Publishing stays blocked by `private: true`.
- [x] Deployment and operational documentation is complete. — New `docs/mcp/deployment.md` (env reference, principals file, proxy/TLS, secrets, health/telemetry, drain/upgrade/rollback/rotation, scope); updated `docs/mcp/{README,security,architecture,local-development,capabilities}.md`, `docs/development/releasing.md`, package README, ADR-022 + decision-index.
- [x] Production gates and residual risks are explicitly reviewed. — Release-review gate table below; WP008.4 remains unsatisfied and **no production release is claimed**; evidence language stays `fixture-verified` (live = 0).

## Verification requirements

- Protocol interoperability test with official MCP client. — `tests/http/interop.test.ts` (official `@modelcontextprotocol/client@2.4.0`, injected `fetch`).
- Remote transport integration and adversarial security tests. — `tests/http/{gate,session-registry,node-adapter,interop}.test.ts` (39) plus `tests/security/*` (90).
- Packed consumer install/launch test under Node 24. — `tests/e2e/mcp-packed-consumer.test.ts` (root suite, runs in `pnpm verify`; engines CI now runs `pnpm verify:mcp` under Node 24 **and** 26, TD-012).
- Changesets dry-run or equivalent package-release preflight. — `changeset status` / `changeset version` (reverted) / `publish-plan`, outputs in the report below.
- Root SDK `pnpm verify` and all MCP package checks. — both run on close (see completion report).
- Live Sage tests only through dedicated sandbox configuration. — **not run** (no sandbox credentials; TD-006/TD-019 → WP008.4). Live = 0.

## Completion report

**Appended 2026-12-05 — M009-S05 closed.**

### What was delivered (tasks 1–10)

| Task | Primary artefacts |
|---|---|
| 1 | `docs/architecture/adr/ADR-022-mcp-streamable-http-transport.md` (+ decision-index row) with the specification/SDK source table below |
| 2 | `src/http/gate.ts` (official `createMcpHandler(factory, { legacy: "stateless", … })` over the shared factory), `src/http/node-adapter.ts`, `src/server/run-http.ts`, transport selection in `src/cli.ts` (`SAGE_MCP_TRANSPORT=http` / `--http`, `--help`) |
| 3 | `src/security/remote.ts` (principals file, `RemoteBearerTokenVerifier`, `resolveRemoteSecurityContext`, `resolveBoundCompanyId`), `src/http/sessions.ts` (`Sage-Session-Id` registry), context flow `authInfo.extra` → `remoteSecurityContextFromAuth`; `SecurityMode += "remote-http"`, `CompanyBindingSource += "remote-principal-config"` |
| 4 | Gate validation ladder (Host/Origin/body/content-type/global + per-principal rate limits/response timeout); `PrincipalKeyedRateLimiter` wired through the new `CapabilityDeps.rateLimiter` |
| 5 | `/healthz`, `/readyz`, drain on SIGINT/SIGTERM, per-request redacting telemetry, audit events with `mode: "remote-http"` |
| 6 | `tests/http/` — 39 tests (details below) |
| 7 | `tests/e2e/mcp-packed-consumer.test.ts` + `tests/e2e/consumer/mcp-consumer.mjs` |
| 8 | `.changeset/config.json`, `.changeset/mcp-streamable-http.md`, `packages/mcp-server/CHANGELOG.md`, `.changeset/archive/README.md`, `docs/development/releasing.md` §MCP package |
| 9 | `docs/mcp/deployment.md` + doc updates; `.github/workflows/ci.yml` engines job (TD-012); `milestones/technical-debt.md` TD-012…TD-021 |
| 10 | This report |

### Streamable HTTP summary and official sources

One official fetch-face handler (`createMcpHandler(factory)`) sits behind a
host gate; the factory is the **same** `createSageMcpServer` stdio uses, so
capability parity and guard semantics are structural. Gate ladder per request:
`Host` → `Origin` → routing (`/healthz`, `/readyz`, `/mcp`, else 404) →
draining → global rate bucket → body bound → content type → **bearer
authentication** → trusted context stamping → session decision → dispatch with
a response bound → telemetry line.

| Source | Location | Accessed |
|---|---|---|
| MCP specification, *Streamable HTTP* (current revision `2026-07-28`) | `https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http.md` | 2026-12-04 |
| MCP specification, *Streamable HTTP* (revision `2025-06-18`, the `legacy` era) | `https://modelcontextprotocol.io/specification/2025-06-18/basic/transports` | 2026-12-04 |
| MCP specification index | `https://modelcontextprotocol.io/llms.txt` | 2026-12-04 |
| Shipped server typings: `createMcpHandler`, `McpHttpHandler`, `McpRequestContext`, `AuthInfo`, `OAuthTokenVerifier`, `verifyBearerToken`, `bearerAuthChallengeResponse`, `validateHostHeader`, `validateOriginHeader`, `hostHeaderValidationResponse`, `originValidationResponse`, `localhostAllowed*`, `DEFAULT_MAX_REQUEST_BODY_SIZE` | `node_modules/@modelcontextprotocol/server@2.4.0/dist/index.d.mts` | 2026-12-04 |
| Shipped client typings: `Client`, `StreamableHTTPClientTransport`, `StreamableHTTPClientTransportOptions.fetch`, `AuthProvider.token` | `node_modules/@modelcontextprotocol/client@2.4.0/dist/index.d.mts` | 2026-12-05 |

Protocol facts applied: the `2026-07-28` revision **removed** protocol
sessions (`Mcp-Session-Id`, `GET`/`DELETE` → `405`), so sessions are an
application control on a custom `Sage-Session-Id` header; `Accept:
application/json, text/event-stream`, `Origin` validation (spec MUST) and host
validation are enforced per request.

### Remote security tests and results

| Suite | Covers | Result |
|---|---|---|
| `tests/http/gate.test.ts` (24) | unauthenticated `401` + `WWW-Authenticate` (and no audit event), unknown token `401`, token never echoed in error bodies; `403` Host, `403` Origin, allowed/absent Origin; `413` body bound, `415` content type, `429` + `Retry-After`, `504` response bound, `503` draining with `/healthz` still 200, `404`/`405` routing; session minting, fixation refusal, cross-principal reuse, tenant escape, idle-TTL expiry, stateless path; capability parity, guarded read, read-only principal denied a write tool | **24/24 green** |
| `tests/http/session-registry.test.ts` (8) | server-side mint vs client-supplied id, token-fingerprint mismatch, tenant mismatch, company mismatch, idle/absolute TTL expiry, bounded eviction, per-process fingerprint salt | **8/8 green** |
| `tests/http/node-adapter.test.ts` (5) | GET/POST conversion, streaming write, `413` for declared **and** chunked over-sized bodies, fixed `500` without echoing details | **5/5 green** |
| `tests/http/interop.test.ts` (2) | official MCP client over the gate; bad bearer token rejected at connect | **2/2 green** |
| `tests/security/*` (8 files, 90) | pre-existing S03/S04 adversarial, isolation, authorization-matrix, credentials, audit, limits, context-resolution, mutation-adversarial | **90/90 green** |

No test opens a socket, reaches the network, sleeps or uses a real credential;
clocks are injected (far-future epoch for the SDK's own expiry check).

### Packed consumer test evidence

`tests/e2e/mcp-packed-consumer.test.ts` — **2/2 green (~20 s)**:

1. builds + `pnpm pack`s both packages (fresh tarball-dir diff per pack);
2. scaffolds a throwaway consumer with `file:` dependencies and a
   `pnpm-workspace.yaml` override pinning `@bytemoney/sage-one-accounting-api`
   to the packed tarball (pnpm 11 ignores `pnpm.overrides` in `package.json`);
3. `pnpm install` → `node_modules/.bin/sage-one-accounting-mcp` present;
4. `mcp-consumer.mjs` spawns the documented bin, performs
   initialize → `tools/list` → `tools/call operations.get` and asserts the
   stable `OPERATION_NOT_FOUND` envelope, an empty stderr and no credential
   in diagnostics → `MCP_CONSUMER_OK tools=13 operation_code=OPERATION_NOT_FOUND`;
5. manifest assertions: `bin`, `exports`, `engines.node >=24.0.0`, and the
   MCP package's SDK dependency resolved from the packed tarball
   (`sdkIsPackedTarball: true`, registry copy not used).

### Changesets preflight (no publish)

```text
$ pnpm changeset status
Packages to be bumped:
- minor
  - @bytemoney/sage-one-accounting-mcp

$ pnpm changeset version        # then REVERTED — no publish
All files have been updated. Review them and commit at your leisure
packages/mcp-server/package.json   0.1.0 → 0.2.0-next.0
packages/mcp-server/CHANGELOG.md   new "0.2.0-next.0 — Minor Changes" entry

$ pnpm changeset publish-plan
No projects to publish or tag.
```

**Pipeline defect found and fixed during the preflight:** both
`changeset status` and `changeset version` aborted with *"Found changeset
pre/scheduler-remediation for package @bytemoney/sage-one which is not in the
workspace"* — every release run was blocked. Changesets v3 reads
`.changeset/pre/**` as pending changesets; the consumed changeset had
deliberately kept the pre-rename package name (commit `af9ad0e`). Moved it
byte-identically to `.changeset/archive/` (recorded in its README, old name
preserved) and added `privatePackages: { version: true, tag: false }` so the
MCP package versions independently while `private: true` keeps it unpublished
(publish-side filter in `@changesets/cli` skips private packages).

### Release review against M008/M009 gates

| Gate | Source | Status | Evidence / reason |
|---|---|---|---|
| M008 accepted, incl. **WP008.4 live verification**, or a narrowly scoped approved exception | M009 §13 | **NOT MET — production release blocked** | live Sage traffic = 0; no exception requested; TD-006/TD-019 → WP008.4. Nothing in this sprint claims otherwise. |
| Every capability maps to documented SDK methods/schemas | M009 §13 | met | `docs/mcp/capabilities.md` matrix; fixture-backed routes (`fixture-verified`) |
| Required verification evidence for production-critical operations | M009 §13 | **not met (fixture-verified only)** | same gate as WP008.4; fixture ≠ live |
| SDK package identity and version compatibility confirmed | M009 §13 | met | workspace pin; packed consumer resolves the MCP package's SDK dependency to the packed tarball; root `0.2.0-next.0` published (run #24) |
| Security and tenant-isolation acceptance | M009 §13 | met (fixture-verified) | `tests/security/` 90 tests + `tests/http/` 39 tests green |
| No unresolved critical/high security debt | M009 §13 | **not met** | TD-019 is `high (for production exposure)` and is itself gated on WP008.4; all other S05-relevant debt is low/medium (TD-015/TD-018/TD-021 → M007, TD-016/TD-020 `accept`) |
| MCP package publish gates (consumer test + security acceptance + SDK live gate) | M009 §11 | consumer ✔, security ✔, **live ✘ → do not publish** | `private: true` retained; `publish-plan` empty |
| Remote production requirements (sessions, TLS, origin/host, session lifecycle, per-principal limits, shutdown, health/readiness, telemetry, docs) | M009 §11 | met (implementation), **deployment itself not live-exercised** | `docs/mcp/deployment.md`; fixture-verified only |
| Local `stdio` beta release eligibility | M009 §11 | eligible on local gates (consumer + security ✔), still gated by the same WP008.4 publish gate | recorded, not exercised |
| Independent Changesets release verified | M009 §14 | met | preflight outputs above |
| M009 §14 acceptance criteria (17 items) | M009 §14 | all met except the two WP008.4-dependent rows above | See DoD evidence per item; §14's last item ("M008/SDK evidence gates reconciled before production release") is precisely the open gate |

**Residual risks / open debt:** TD-006 (live credentials), TD-013 (nested
P&L fixture), TD-015 (durable audit), TD-016/TD-020 (no cancellation seam —
`accept` after S05 revisit), TD-018 (durable operation store — *not* delivered
by S05), TD-019 (mutation evidence, high), TD-021 (per-process remote state,
new), TD-009/TD-010 (cross-process scheduling — `accept`). Deployment-specific
limits (single replica, single company, per-process sessions) are documented
in `docs/mcp/deployment.md` §9.

### Deviations from the plan

1. **Hand-rolled `node:http` adapter** — `@modelcontextprotocol/node` tops
   out at 2.1.2 (mismatched against the pinned server 2.4.0); kept deliberately
   minimal and separately tested (ADR-022 option 1).
2. **`Host` fallback** — the official `validateHostHeader` rules are used, but a
   missing `Host` header falls back to the request URL host (HTTP/2 `:authority`
   and injected-`fetch` `Request`s), mirroring the official 403 body.
3. **Custom `Sage-Session-Id`** — required because the current spec removed
   `Mcp-Session-Id`; never minted or echoed on the wire as the protocol header.
4. **undici tee quirk** — the gate's `413` path abandons an undici tee'd reader
   instead of awaiting `cancel()` (which hangs); documented in ADR-022 and
   covered by test.
5. **Changesets pipeline repair** (`.changeset/pre` → `.changeset/archive`,
   `privatePackages` config) — beyond the literal sprint wording, but
   "independent release configuration" was unverifiable without it; no publish.
6. **New devDependency** `@modelcontextprotocol/client@2.4.0` (test-only, for
   the official-client interop DoD item).
7. **TD re-dispositions** — TD-015/TD-018 were scheduled → M009-S05 and are
   *not* delivered by S05 (transport scope); rescheduled to M007 with explicit
   notes rather than silently closed. TD-016/TD-020 moved to `accept` after the
   promised S05 revisit found no SDK cancellation seam.

### Verification commands and results

```text
$ pnpm verify:mcp
 Test Files  29 passed (29)
      Tests  264 passed (264)

$ pnpm verify
==> 1/10 Formatting verification
==> 2/10 Linting & architectural boundary checks
==> 3/10 Type checking
==> 4/10 Unit, integration and contract tests   (pnpm test + pnpm verify:mcp)
==> 5/10 Type tests
==> 6/10 Build
==> 7/10 Package export verification (attw)
==> 8/10 Documentation presence check
==> 9/10 Package contents check
==> 10/10 Verification complete
All verification steps passed.
```

### Commits

| SHA | Subject |
|---|---|
| `d745d3a` | `feat(mcp): add Streamable HTTP transport with remote auth and sessions (S05)` |
| `0969bb3` | `test(mcp): packed consumer launch of both packages (S05)` |
| `049f3a6` | `chore(changesets): independent MCP release config and preflight (S05)` |
| `78d3260` | `docs(mcp): remote deployment guide and S05 doc updates (S05)` |
| `db8c9be` | `ci(mcp): run verify:mcp in engines matrix; update debt + release docs (S05)` |
| *(this change)* | `docs(sprint): close M009-S05 with completion report` |

Evidence level for every claim in this report: **`fixture-verified`**. Live
Sage verification remains 0 until WP008.4.
