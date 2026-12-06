# Architecture overview

**Status:** Established SDK architecture; M001–M006 accepted. M008 production assurance remains in progress (WP008.4 live Sage verification is outstanding). M009 MCP implementation is complete but private/unpublished. M010 quality hardening is planned. M011 formal ontology is accepted. This document describes the current architecture; accepted ADRs govern details and exceptions.

## Purpose

`@bytemoney/sage-one-accounting-api` is a strongly typed TypeScript SDK for the Sage One Accounting API (South Africa, `2.0.0`). It hides HTTP mechanics from consumers while preserving Sage's semantics exactly.

## Layer model

```text
Consuming Application
        |
        v
Public TypeScript SDK            src/index.ts, src/client
        |
        v
Domain Service Modules           src/domains/*  (accounts, customers, invoices, ...)
        |
        v
API Contract / Request Models    src/types, colocated wire types (PascalCase preserved)
        |
        v
Runtime Validation               src/validation (Zod schemas, z.infer)
        |
        v
HTTP Transport + Scheduler       src/transport (fetch, per-company scheduling, timeouts, cancellation, retry policy, correlation IDs)
        |
        +------ Authentication    src/auth (SageAuthenticator interface)
        +------ Configuration     src/config (Zod-validated, injected)
        +------ Logging           src/logging (SageLogger interface, pino adapter)
        +------ Error Mapping     src/errors (SageError hierarchy)
        |
        v
Sage One Accounting API
```

## Responsibility summary

| Layer | Owns | Never owns |
|---|---|---|
| Public SDK | Client construction, stable service properties, public types, error classes | HTTP details, auth mechanics |
| Domain services | Typed operations per Sage resource, operation-specific names | HTTP clients, retries, logging |
| API contracts | Wire request/response shapes, Sage field names, endpoint-specific differences | Normalized alternative data models |
| Validation | Request/response schemas, boundary checks, structured validation errors | Business rules |
| Transport + scheduler | Request construction, headers, auth injection, serialization, timeouts, cancellation, company-scoped scheduling, Retry-After handling, operation-aware retry policy, error conversion, logging | Domain semantics |
| Auth | Credential application, renewal, concurrency-safe caching | Logging secrets, inventing OAuth |
| Config | Validation, defaults, precedence | Reading env vars implicitly |
| Logging | Interface, levels, redaction | Forcing pino on consumers |
| Errors | Hierarchy, context, retryability, cause preservation | Dropping original Sage responses |

## Non-negotiable invariants

1. Domain services never issue HTTP directly (ADR-001, ADR-006).
2. Wire fidelity: PascalCase names, no silent transformation of money, IDs, dates, enumerations (ADR-004).
3. Retries are operation-aware and conservative: safe reads may retry eligible transient failures; financial mutations are not automatically retried when the outcome may be ambiguous. All normal API requests pass through the central per-company scheduler; the documented authentication preflight exception is governed by ADR-017.
4. Secrets never appear in logs, errors or fixtures (spec §13, §25).
5. Validation derives TypeScript types from Zod — one definition per structure (ADR-005).
6. The formal ontology describes the captured public Sage API v2.0.0 contract and its evidence status; it does not invent undocumented business semantics (ADR-023).

## Related documents

- [Formal ontology](../ontology/README.md) — evidence-labelled domain definitions and checkable Sage/API semantics
- [Design principles](./design-principles.md)
- [Module boundaries](./module-boundaries.md)
- [Authentication](./authentication.md) — verified in M002 (Basic + `apikey` + `CompanyId`; live confirmation pending WP008.4)
- [Transport](./transport.md), [Error handling](./error-handling.md), [Logging](./logging.md)
- [Configuration](./configuration.md), [Domain model](./domain-model.md), [Runtime validation](./runtime-validation.md)
- [ADRs](./adr/)
