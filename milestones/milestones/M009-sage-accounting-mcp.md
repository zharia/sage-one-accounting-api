# M009 — Sage Accounting MCP Service

**Project:** Sage One Accounting API — TypeScript SDK and MCP adapter  
**Repository:** `zharia/sage-one-accounting-api`  
**Milestone:** M009  
**Status:** planned  
**Priority:** High  
**Predecessor:** M006 — API coverage and SDK implementation (accepted)  
**Parallel dependency:** M008 — quality and production assurance; M009 foundation and non-production development may proceed while M008 is open, but production release is gated by M008 live verification and the SDK compatibility gate defined below.  
**Successor:** Future agent workflow and hosted integration milestones, if approved.

## 1. Objective

Deliver a secure, independently deployable Model Context Protocol (MCP) server that exposes a curated set of high-value Sage One Accounting capabilities through the existing `@bytemoney/sage-one-accounting-api` SDK, without duplicating accounting-domain logic or compromising tenant isolation and financial mutation safety.

The MCP server is a distinct application/package in the existing repository. It is not a second implementation of the Sage API and must not be embedded into the SDK's public runtime surface.

## 2. Architectural decision

Adopt a monorepo with two independently built, tested, versioned and published packages:

- Root package: `@bytemoney/sage-one-accounting-api` — reusable Sage domain SDK.
- Workspace package: `@bytemoney/sage-one-accounting-mcp` — MCP server and agent-facing capability layer.

Preserve the existing root package location and public API. Extend the existing pnpm workspace to include `packages/*`; do not move the SDK into a new package or introduce a new repository.

The MCP package depends on the SDK through a workspace dependency during development and on its published package identity for consumers. It owns MCP protocol concerns, tool/resource/prompt registration, identity-to-company resolution, authorization, audit policy and transport startup. All Sage HTTP execution continues through the SDK.

## 3. Outcomes

1. A separately packaged MCP server with an explicit executable entry point.
2. Shared capability registration across local `stdio` and remote Streamable HTTP transports.
3. A deliberately curated tool catalogue, not a mechanical exposure of the SDK's 622 operations.
4. Read-only accounting capabilities and useful resources.
5. A server-enforced identity, tenant, company and permission model.
6. Controlled financial mutations using prepare → validate → authorize → commit → verify.
7. Structured output, stable error mapping, audit events and operational observability.
8. Automated protocol, unit, integration, security and package-consumer tests.
9. Documentation for local development, deployment, client configuration and operational security.

## 4. Non-goals

- Replacing or redesigning the Sage SDK.
- Exposing all 622 Sage operations as MCP tools.
- Implementing a new accounting ledger, database, CRM or workflow engine.
- Treating model instructions or tool descriptions as an authorization boundary.
- Allowing a model to select arbitrary credentials, tenant IDs or company IDs.
- Automatically retrying ambiguous financial mutations.
- Cross-company aggregation or cross-provider accounting operations.
- Claiming live Sage compatibility for operations not demonstrated against the live API.
- Building a general-purpose MCP platform for multiple accounting providers.
- Making a hosted multi-tenant service a prerequisite for the initial local server.

## 5. Package and repository layout

Target layout (refine only with an ADR-backed reason):

```text
/
├── src/                              # Existing SDK; remains in place
├── packages/
│   └── mcp-server/
│       ├── src/
│       │   ├── index.ts              # Public package exports (minimal)
│       │   ├── cli.ts                # Executable entry point
│       │   ├── server/
│       │   ├── capabilities/
│       │   │   ├── tools/
│       │   │   ├── resources/
│       │   │   └── prompts/
│       │   ├── security/
│       │   ├── context/
│       │   ├── schemas/
│       │   ├── errors/
│       │   ├── audit/
│       │   └── transports/
│       ├── tests/
│       │   ├── unit/
│       │   ├── protocol/
│       │   ├── integration/
│       │   └── security/
│       ├── README.md
│       ├── package.json
│       └── tsconfig.json
├── docs/
│   └── mcp/
├── milestones/
│   ├── milestones/M009-sage-accounting-mcp.md
│   └── sprints/M009-S01-*.md … M009-S05-*.md
└── pnpm-workspace.yaml
```

The MCP package must have independent build output, exports, executable metadata, tests and release configuration. Root SDK scripts and package contents must remain unaffected. Workspace configuration and lockfile changes must be minimal and reproducible.

## 6. Technology and protocol

- TypeScript strict mode; Node.js 24 or later; ESM.
- Existing pnpm, Nix, TypeScript, Zod, Pino and Vitest conventions.
- Official Model Context Protocol TypeScript SDK. Before implementation, verify the current stable SDK package names, major version, Node engine, transport APIs and Zod compatibility from official documentation; record exact pinned versions. Do not copy stale v1 imports into a v2 implementation or mix SDK major versions.
- MCP tools for actions and queries; resources for read-only contextual data; prompts only for reusable workflow guidance.
- `stdio` is the first supported transport for local use.
- Streamable HTTP is the remote transport. Reuse the same capability registry and application services; do not create a second server implementation.
- Do not add SSE as a parallel legacy transport unless an explicit compatibility requirement is established and recorded in an ADR.

## 7. Capability design

Expose business-oriented operations, not raw endpoint wrappers. The initial catalogue is a candidate set and each capability must be checked against the actual SDK surface, schemas and available verification evidence before implementation.

### 7.1 Initial read-only tools

- `company.get_current`
- `company.list_accessible` (only where the authenticated principal is authorized for multiple companies)
- `accounts.list`, `accounts.get`
- `customers.list`, `customers.get`
- `suppliers.list`, `suppliers.get`
- `invoices.list`, `invoices.get`
- `reports.trial_balance`
- `reports.profit_and_loss`

Use pagination limits, bounded result sizes and validated filters. Avoid unrestricted data dumps. Do not expose arbitrary URL, route, OData fragments or raw HTTP request tools.

### 7.2 Initial mutation tools

Introduce mutations only after the authorization and audit foundation is accepted:

- `customers.prepare_create` and `customers.commit_create`
- `invoices.prepare_draft` and `invoices.commit_draft`

The exact initial mutation set must be selected based on verified SDK support and live-test evidence. Do not expose invoice submission, payment, journal, bank transaction or other consequential actions merely because the SDK has corresponding methods.

Every mutation must have a server-side operation record, validated input, a bounded preview, explicit authorization, an idempotency/replay strategy where possible, and a post-commit verification step. A prepared operation must be bound to the authenticated principal, tenant, company, operation type, canonical payload hash and expiry. Authorization must not be inferred from a model-generated boolean or tool argument.

If Sage does not offer idempotency support, the server must prevent duplicate local commits and treat uncertain upstream outcomes as `outcome_unknown`; it must not blindly retry.

### 7.3 Resources

Read-only resources may include:

- Current company profile.
- Company tax configuration.
- Chart of accounts.
- Supported currencies.
- Financial years/periods.

Resources must be scoped to the authenticated company and permission set. Do not expose secrets or unrestricted personally identifiable or financial data. Apply pagination or bounded resource sizes where appropriate.

### 7.4 Prompts

Optional workflow prompts may include month-end review, debtor review and VAT-position review. Prompts are guidance, not executable authorization. They must state that the model is assisting with analysis and that accounting decisions remain with the authorized operator.

## 8. Security and tenant isolation

Security is a release-blocking architectural concern, not a later hardening task.

1. Establish a trusted principal from the transport/session authentication layer.
2. Resolve tenant and allowed Sage company context server-side.
3. Resolve credentials from a server-side credential provider or explicitly configured local secret source.
4. Construct or obtain the SDK client only after authorization and company resolution.
5. Bind each request to a fixed company context. Never accept a model-supplied company ID as proof of authorization.
6. Enforce capability-level read/write permissions and resource-level scope.
7. Apply least privilege, input validation, bounded output, rate limits and request timeouts.
8. Redact passwords, API keys, access tokens, authorization headers and sensitive payload fields from logs and errors.
9. Record security-relevant audit events without logging credentials or unnecessary accounting data.
10. Test cross-tenant and cross-company access denial, forged context, replay, expired approvals, malformed input and output leakage.

Local `stdio` mode may support explicitly configured single-operator credentials, but must not silently inherit an unsafe multi-tenant assumption. Remote HTTP mode must require an explicit authentication and authorization design before it can be enabled.

## 9. Error and output contracts

- Use Zod schemas for every tool input and structured output.
- Return stable, documented machine-readable error codes and safe messages.
- Distinguish validation, authentication, authorization, not-found, rate-limit, upstream, timeout, cancellation and uncertain-mutation outcomes.
- Preserve useful correlation identifiers without leaking internal stack traces or secrets.
- Return structured content as the primary contract; human-readable text may supplement it.
- Bound list results and require pagination for larger result sets.
- Never claim a mutation succeeded until the upstream outcome has been verified or the SDK has returned an unambiguous success response.

## 10. Verification strategy

The MCP server has its own test suite and does not dilute the SDK's existing verification hierarchy.

Required layers:
- Unit: schemas, capability services, context resolution, authorization, audit redaction and error mapping.
- Protocol: initialize, capability discovery, tool invocation, resource reads, prompt retrieval, invalid requests and transport lifecycle.
- Integration: MCP server against a mocked SDK boundary; separately test SDK integration against the existing transport mocks.
- Security: tenant isolation, company binding, permission denial, injection-shaped inputs, replay, secret redaction and output bounds.
- Consumer: install the packed MCP package into a clean Node 24 project and launch the documented executable.
- Live: only opt-in, controlled Sage tests using dedicated sandbox credentials and company. Record which underlying SDK operations are genuinely live-verified.

A passing mocked MCP test does not prove Sage live compatibility. No live credentials in CI. No tests that create or alter real accounting data without a dedicated sandbox and explicit cleanup/verification design.

## 11. Release and deployment

- Publish the MCP package independently from the SDK, with its own Changesets entry and changelog.
- Preserve independent semver and release lifecycle; document compatibility with SDK versions.
- Do not publish the MCP package until the package-consumer test, security acceptance and required SDK live-verification gate pass.
- Local `stdio` may be released first as a beta if security and package gates pass.
- Streamable HTTP production deployment requires authenticated sessions, TLS termination, origin/host validation, session lifecycle controls, per-principal and per-company limits, graceful shutdown, health/readiness checks, structured telemetry and deployment documentation.
- No unauthenticated remote server and no public endpoint with ambient credentials.

## 12. Milestone work packages and sprints

| Sprint | Work package | Outcome |
|---|---|---|
| M009-S01 | WP009.1 Architecture, package and protocol foundation | Independent package, pinned official SDK, stdio server and protocol tests |
| M009-S02 | WP009.2 Read-only accounting capabilities | Curated tools, resources, schemas and documentation |
| M009-S03 | WP009.3 Identity, authorization, isolation and audit | Enforced principal/company context, permissions and security test suite |
| M009-S04 | WP009.4 Controlled mutations | Prepare/authorize/commit/verify workflow and replay/uncertain-outcome handling |
| M009-S05 | WP009.5 Remote transport, deployment and release | Streamable HTTP, deployment controls, consumer test and independent release |

Sprint dependencies are sequential at the capability/security boundaries. S02 can use mock context while S03 is in progress, but no read/write capability may be treated as deployable until S03 security acceptance is complete. S04 is blocked on S03. S05 may develop transport scaffolding earlier but cannot enable remote production until S03 and S05 security criteria pass.

## 13. SDK and production-readiness gates

M009 development may proceed against the existing SDK beta while M008 is open, provided every capability is explicitly labelled by its evidence level and the adapter does not claim live compatibility.

Before any production release:
- M008 must be accepted, including WP008.4 live verification or a formally approved, narrowly scoped exception with explicit risk acceptance.
- Every exposed capability must map to documented SDK methods and schemas.
- Every underlying Sage operation used for a production-critical capability must have the required verification evidence; fixture verification alone is not live verification.
- SDK package identity and version compatibility must be confirmed.
- Security and tenant-isolation acceptance must pass.
- No unresolved critical/high security debt may remain.

The MCP server may initially be published as a local-only beta if all local package and security gates pass; this does not imply remote production readiness.

## 14. Acceptance criteria

- [ ] Root SDK package remains at repository root and retains its existing public API.
- [ ] pnpm workspace includes the MCP package without destabilizing the root package.
- [ ] MCP package builds, tests and packages independently.
- [ ] Official MCP SDK version and API decisions are recorded in an ADR.
- [ ] Local stdio server initializes and exposes the approved capabilities.
- [ ] Read-only tools/resources use typed SDK methods and bounded outputs.
- [ ] No generic raw HTTP, arbitrary route or unrestricted OData tool is exposed.
- [ ] Every tool has validated input and structured output schemas.
- [ ] Principal, tenant and company context are resolved and enforced server-side.
- [ ] Secrets remain server-side and are redacted from logs/errors.
- [ ] Cross-tenant and cross-company isolation tests pass.
- [ ] Mutations use prepare/validate/authorize/commit/verify and safe uncertain-outcome handling.
- [ ] Mutation tools are not enabled before authorization acceptance.
- [ ] Streamable HTTP reuses the same capability registry and has authenticated remote access.
- [ ] Package-consumer test installs and launches the packed artifact.
- [ ] Documentation covers configuration, security, capability semantics, transport and deployment.
- [ ] Independent Changesets release process is verified.
- [ ] M008/SDK evidence gates and all remaining security debt are reconciled before production release.

## 15. Risks and technical debt

| Risk | Mitigation |
|---|---|
| MCP SDK major-version drift | Verify official docs and pin exact compatible versions in WP009.1; record ADR |
| SDK beta or undocumented operation exposed as production capability | Capability-to-operation evidence matrix; enforce M008 live gate |
| Model-supplied company context causes data leakage | Server-side principal-to-company resolution and adversarial isolation tests |
| Mutation is applied upstream but response is lost | No blind retry; operation state machine and `outcome_unknown` recovery |
| MCP output leaks secrets or excessive accounting data | Output allowlists, redaction tests, bounded pagination |
| Workspace changes break SDK release | Preserve root package; test both package artifacts and root workflows |
| Remote transport becomes an unauthenticated data-exfiltration surface | Remote HTTP blocked until auth, origin, session and tenant controls accepted |

Any newly identified debt must receive a TD identifier, priority, disposition and target milestone in `milestones/technical-debt.md`.

## 16. Definition of Done

M009 is accepted only when all acceptance criteria are evidenced, all five sprints have completion reports, `pnpm verify` and MCP-specific verification pass, both package artifacts are independently tested, documentation and roadmap are reconciled, and no critical/high security debt remains open. Production release additionally requires the gates in §13.
