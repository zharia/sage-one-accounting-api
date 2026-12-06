# MCP architecture

> **Status:** reflects M009-S01 (package and protocol foundation) and
> M009-S02 (read-only capabilities). Sections marked *planned* describe
> target design from the
> [M009 milestone spec](../../milestones/milestones/M009-sage-accounting-mcp.md)
> and are not implemented yet. Authoritative decisions live in
> [ADR-019](../architecture/adr/ADR-019-mcp-package-boundary.md);
> the capability catalogue lives in
> [`capabilities.md`](capabilities.md).

## Package boundary

The repository is a pnpm workspace (`pnpm-workspace.yaml`: `"."` +
`"packages/*"`) with two independently built packages:

| Package | Location | Role | Published |
|---|---|---|---|
| `@bytemoney/sage-one-accounting-api` | repository root | Reusable Sage domain SDK | yes (existing release flow, unchanged) |
| `@bytemoney/sage-one-accounting-mcp` | `packages/mcp-server/` | MCP protocol server (this docs tree) | no — `"private": true` until M009 §11 gates pass |

Rules that hold today:

- The root SDK keeps its location, `name`, `exports`, `files`, scripts
  and Changesets release flow. MCP code never moves into `src/`.
- MCP dependencies (`@modelcontextprotocol/server`, exact pinned;
  `zod`, exact pinned; and the Sage SDK as a `workspace:*` dependency)
  live in the MCP package's `package.json` only.
- Each package owns its own `tsconfig.json` (strict, standalone — the
  root tsconfig is untouched) and test configuration.
- Since M009-S02 the MCP package consumes the SDK as a workspace
  dependency; all Sage HTTP execution stays inside the SDK
  (milestone spec §2) — the MCP layer only calls SDK service methods.

## Server lifecycle (implemented)

```text
src/cli.ts                    executable entry (bin: sage-one-accounting-mcp)
  └── runStdioServer()        src/server/run-stdio.ts
        ├── createLocalSecurityContext()  ← SAGE_COMPANY_ID / SAGE_MCP_* env (resolved FIRST)
        │     └── problems → stderr (names only); no context → all capabilities deny
        │        NOT_CONFIGURED (fail closed, never a degraded context)
        ├── createSageOneClientFromEnv()   ← SAGE_* env (names only, never values)
        │     └── undefined + problems on stderr when unconfigured
        ├── createStderrAuditSink()        ← redacting stderr JSON lines (S03)
        ├── serveStdio(factory, { onerror })   ← @modelcontextprotocol/server/stdio
        ├── SIGINT/SIGTERM → client.shutdown() → handle.close() → exit 0
        │     (handlers installed before the stderr readiness marker)
        └── stderr readiness + diagnostics     (stdout = JSON-RPC only)
              │
              └── factory: () => createSageMcpServer({ client, security, audit })
                                            src/server/create-server.ts
                    ├── new McpServer({ name, version })
                    └── registerCapabilities(server, deps)
                          └── createCapabilityGuard({ client, security, audit, limits, clock })
```

Key properties:

- **Startup is separated from capability registration** (spec §5):
  `run-stdio.ts` owns transport/signals; `register-capabilities.ts` is
  the single place capabilities are attached. Every future transport
  must reuse `createSageMcpServer()` — one factory, one registry.
- **Fresh instance per connection**: `serveStdio` calls the factory for
  each connection (and for its discovery probe), so the factory returns
  a new `McpServer` every call.
- **Shutdown**: stdin EOF closes the stdio connection and the process
  exits naturally (MCP stdio guidance); SIGINT/SIGTERM shut the Sage
  client down, close the handle explicitly and exit 0. Signal handlers
  are installed **before** the stderr readiness marker so the marker
  always implies "safe to signal". Both paths are protocol-tested.
- **stdio hygiene**: nothing is written to stdout except JSON-RPC;
  diagnostics go to stderr (official SDK guidance).

## Capability registry (implemented in M009-S02)

`registerCapabilities(server, deps)` attaches the curated read-only
catalogue documented in [`capabilities.md`](capabilities.md): **10 tools
and 5 static JSON resources**. `createSageMcpServer({ client })` accepts
the read-only SDK client; when it is absent, every handler answers with
the stable `NOT_CONFIGURED` error instead of throwing.

```text
createSageMcpServer({ client?, security?, audit?, limits?, clock? })
                                            src/server/create-server.ts
  └── registerCapabilities(server, deps)   src/server/register-capabilities.ts
        ├── createCapabilityGuard(deps)    src/capabilities/handler.ts   (one per server)
        ├── registerTools(server, deps)    src/capabilities/tools.ts
        │     └── guard.runTool(op, run)   precheck → timeout → audit → SDK
        │           └── operations.ts      one SDK read → Zod projection
        └── registerResources(server, deps) src/capabilities/resources.ts
              └── guard.readResource(uri, run)
```

Key properties:

- **One registration site** for every transport (spec §5); tools and
  resources share the same operations and error mapping.
- **Handlers never throw across the protocol boundary**: failures become
  `isError: true` tool results with `{ ok: false, error: { code, … } }`
  `structuredContent`; resource failures surface as JSON-RPC errors with
  the same sanitised message (MCP has no `isError` channel for resources).
- **Narrow read-only client slice** (`SageReadOnlyClient`,
  `src/capabilities/client.ts`): only the 13 read methods the registry
  calls are on the interface, so capability code cannot reach mutation
  services even accidentally — enforced at runtime by
  `tests/integration/read-only-reachability.test.ts` and at compile time
  by `tests/unit/types.test.ts`.
- **Inputs are strict Zod schemas**, outputs are allowlist projections:
  unknown input fields fail before any upstream request; unknown wire
  fields are stripped from every response.

Observable behaviour is locked in by `packages/mcp-server/tests/`:

- `initialize` advertises `capabilities: { tools: { listChanged: true },
  resources: { listChanged: true } }` (no `prompts`);
- `tools/list` returns exactly the 10 registered names with read-only
  annotations; `resources/list` returns exactly the 5 URIs;
- `prompts/list` answers `-32601 Method not found`;
- invalid input fails as a tool error (never a JSON-RPC error), unknown
  tool/resource names as `-32602`, resource failures as `-32603`;
- malformed input never corrupts the session; clean shutdown on
  EOF/SIGINT.

Prompts and mutations are out of scope here (M009-S04); the security
guard wrapping every call above is documented in
[`security.md`](security.md) (M009-S03).

## Capability guard (implemented in M009-S03)

Every tool and resource invocation runs through one
`createCapabilityGuard(deps)` per server, created inside
`registerCapabilities`:

```text
guard.runTool / guard.readResource
  └── #precheck (fail-closed, first failure wins)
        security missing → expired → unknown capability → scope →
        rate limit → client missing → company binding mismatch
  └── withTimeout(run, invocationTimeoutMs) → serialised ≤ maxOutputBytes
  └── audit event (one per attempt: allowed | denied | error)
  └── error → toMcpErrorPayload (sanitised, no cause chain for resources)
```

- `deps = { client?, security?, audit?, limits?, clock? }` — all injected;
  the guard itself holds no secrets and constructs no HTTP client.
- The trusted `SecurityContext` (principal/tenant/company binding/scopes)
  is resolved **before** the SDK client in `run-stdio.ts`; a model-provided
  company ID is never an authorization source.
- Denials reuse the stable error codes in [`capabilities.md`](capabilities.md)
  and are audited with a machine-readable `reason`
  (`security_context_missing`, `security_context_expired`,
  `unknown_capability`, `permission_denied`, `rate_limited`,
  `client_missing`, `company_binding_mismatch`).
- The old free `runTool`/`readResourceJson` exports were removed: calling a
  capability without going through the guard is no longer possible from
  package code.

## SDK integration (implemented for reads in M009-S02)

```text
MCP capability handler  →  @bytemoney/sage-one-accounting-api (SDK)  →  Sage API
   (this package)              workspace dependency (workspace:*)        (via SDK transport)
```

- The MCP package never builds its own HTTP client, never touches
  credentials and never logs tokens: the CLI resolves one read-only
  client from the `SAGE_*` environment at startup
  (`src/server/client-from-env.ts`; variable **names** only in messages)
  and calls SDK service methods through the narrow interface.
- Evidence for every registered operation is `fixture-verified`
  (contract fixtures + documented routes); **live verification is 0**
  until WP008.4.
- Identity/tenant/company resolution and authorization are enforced
  server-side before any SDK client is constructed (spec §8, M009-S03).
- Mutations follow prepare → validate → authorize → commit → verify
  (spec §7.2, M009-S04); no automatic retries of financial mutations
  (AGENTS.md rule 3).

## Transports

- **stdio** — implemented (S01), the default transport.
- **Streamable HTTP** — implemented (M009-S05, ADR-022): the **same**
  `createSageMcpServer()` factory and `registerCapabilities()` registry run
  behind the official `createMcpHandler(factory)` fetch-face handler, with a
  host gate in front (Host/Origin validation, routing, draining, rate bound,
  body/content-type bounds, bearer authentication over a server-side
  principals file, application sessions over `Sage-Session-Id`, response
  timeout, health/readiness, redacting telemetry). Operator contract:
  [`deployment.md`](deployment.md).
- **SSE**: not supported; requires a future ADR (spec §6, ADR-019).
