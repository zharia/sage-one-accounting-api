# ADR-020: MCP capability guard — trusted context, fail-closed authorization, audit and limits

- **Status:** accepted
- **Date:** 2026-12-03
- **Milestone:** M009-S03 (WP009.3)

## Context

M009-S03 required server-enforced identity and company context,
capability-level authorization, secret handling, audit and request limits
**before any deployable capability is enabled** (milestone spec §8). The
M009-S01/S02 work had produced a working stdio server with 10 read tools
and 5 resources, but every handler was reachable without any identity,
permission or isolation check: the only "configuration" was the presence
of an SDK client. The spec's load-bearing rules are that a model-provided
company ID must never be an authorization source, that local
single-operator mode must not be mistaken for a hosted multi-tenant
design, and that remote HTTP stays disabled until S05.

Four design questions had to be settled: where authorization lives, what
the authorization inputs are, how denials/allowances are recorded, and
how the credential/secret surface is contained.

## Problem

How do we make every MCP capability invocation provably pass through
identity, permission, company-binding and resource checks — fail-closed,
auditable, and without leaking secrets — while keeping the existing
tool/resource code unchanged in shape and the transport boundary
(ADR-019) intact?

## Options considered

**Where the check lives**

1. **Per-handler checks** — each tool/resource handler calls authorization
   helpers inline.
2. **A single capability guard** wrapping every invocation
   (`guard.runTool` / `guard.readResource`), created once per server
   inside `registerCapabilities`.
3. **Transport-level middleware** in the MCP SDK layer.

**Authorization inputs**

1. **Tool-argument company ID** — trust `arguments.companyId` when
   present (rejected: the spec forbids model-provided authorization).
2. **Client-derived company only** — read `client.config.companyId`.
3. **Trusted server-side `SecurityContext`** — principal, tenant,
   company binding, allowed-company list and scopes resolved from the
   server environment *before* the client exists, cross-checked against
   the client's bound company.

**Audit**

1. **Full-payload audit** — log arguments/results for forensics.
2. **Fixed schema, payload-free audit** — 13 keys (who/what/when/outcome),
   no accounting payloads, pluggable sink.

**Secrets**

1. **Logger-only redaction** — rely on Pino field redaction.
2. **`CredentialMaterial` value object** — `#private` fields, single
   `toClientAuth()` read-back, `[REDACTED]` serialisation, plus message
   sanitisation at the error-projection boundary.

## Decision

We adopt **one capability guard per server** (option 2 above) with a
**trusted `SecurityContext`** (option 3), a **payload-free audit schema**
(option 2) and a **`CredentialMaterial` value object** (option 2):

1. `createCapabilityGuard(deps)` is constructed inside
   `registerCapabilities`; tools call `guard.runTool(op, run)`, resources
   `guard.readResource(uri, run)`. The earlier free `runTool` /
   `readResourceJson` exports were **removed** — invoking a capability
   without the guard is no longer expressible from package code.
2. `deps = { client?, security?, audit?, limits?, clock? }` are all
   injected; the guard owns no secrets, no HTTP client and no timer
   state beyond a per-instance sliding-window limiter.
3. `run-stdio.ts` resolves `createLocalSecurityContext()` **before**
   `createSageOneClientFromEnv()`; no context → every capability denies
   `NOT_CONFIGURED` (`security_context_missing`) rather than starting
   degraded.
4. Fail-closed precheck order (first failure wins): security missing →
   context expired → unknown capability → scope not granted → rate limit →
   client missing → company binding mismatch. Every branch maps to a
   stable error code and a machine-readable audit `reason`.
5. `CAPABILITY_PERMISSIONS` is the single registry mapping each tool/resource
   to `read`/`write` scope; the four M009-S04 mutation names are
   pre-registered `write` (unreachable until their handlers exist); a
   test fails if registry and registrations drift.
6. Audit events are a fixed 13-key payload-free shape emitted once per
   attempt (`allowed | denied | error`); sinks are `NOOP`, logger-backed
   or stderr-JSON (stdio default, wrapped in `RedactingLogger`).
7. Limits (120 req/60 s, 30 s invocation timeout, 1 000 000 output bytes)
   are enforced inside the guard with a new stable `OUTPUT_TOO_LARGE`
   code; error messages pass SDK `sanitizeErrorMessage` plus bare
   `key=value` secret-pair redaction, and resource errors are re-thrown
   without a `cause`.

## Consequences

- **Positive:** one choke point makes the authorization matrix testable
  and auditable; adding a capability without a registry entry fails
  closed by construction; the trusted-context-first startup ordering
  makes "model-provided company ID" structurally impossible as an input
  (strict Zod rejects the field before the handler).
- **Positive:** payload-free audit and `CredentialMaterial` mean no code
  path can serialise a secret into results, logs or events.
- **Negative:** the guard's public signature change
  (`runTool(op, run)` method, `createCapabilityGuard` export) is a
  breaking change to the package's internal public API — acceptable
  pre-1.0, noted in the completion report.
- **Negative:** rate limiting is per process (not per principal/session),
  the invocation timeout bounds the guarded call but does not abort the
  upstream SDK request, and the audit sink has no durable store — all
  recorded as TD-014…TD-016; per-session contexts for remote mode are
  TD-017, to be revisited with M009-S05.
- **Negative:** input-validation denials (Zod, pre-guard) are not
  audited — documented as a known limitation in `docs/mcp/security.md`.
- Remote/Streamable HTTP remains disabled; this ADR's model is explicitly
  **local single-operator** and must be revisited for S05.

## Rationale

The milestone spec (§8) makes the authorization inputs non-negotiable:
identity and company context must originate server-side and be resolved
before the SDK client exists, so the trusted-context option was forced.
A single guard (rather than per-handler checks) is the only shape where
"every capability checks explicit permission before execution" is
enforceable by construction and verifiable by one matrix test; the spec's
Definition of Done is about *every* capability, and per-handler calls
degrade silently as handlers are added. A payload-free audit schema was
chosen because the DoD requires principal/company/capability/outcome
*without storing unnecessary accounting payloads* — a fixed key set makes
"no payloads" statically visible and reviewable, whereas a logger with
field redaction still admits arbitrary fields. `CredentialMaterial`
closes the serialisation surface (spread/JSON/`toString`) that field-level
redaction alone does not cover.

## Rejected alternatives

- **Tool-argument company ID as authorization input** — explicitly
  forbidden by the spec; also unverifiable (the model writes the
  argument).
- **Transport-level middleware only** — the MCP SDK transport layer
  cannot see capability names/registry state before dispatch, and would
  leave `tools/call` and `resources/read` with divergent checks.
- **Full-payload audit** — violates the "without unnecessary accounting
  payloads" requirement and creates a second secret-leakage surface.
- **Process exit on unresolved security context** — rejected to keep
  S01/S02's documented "starts unconfigured, answers `NOT_CONFIGURED`"
  behaviour (protocol tests depend on it); fail-closed is preserved by
  denying every capability instead.
- **Aborting the upstream SDK request on invocation timeout** — would
  require transport-level cancellation wiring not yet available for the
  read path; recorded as TD-016 instead of faking the guarantee.

## References

- `milestones/sprints/M009-S03-security-isolation.md` (task list, DoD)
- `docs/mcp/security.md` (threat model, precheck order, limits)
- `packages/mcp-server/tests/security/` (75 adversarial/security tests)
- ADR-019 (package boundary; this ADR stays within it)
