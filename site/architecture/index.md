---
layout: documentation
title: Architecture
description: The SDK's layer model, module boundaries, data flow and core engineering invariants.
section: ENGINEERING
permalink: /architecture/
---

The SDK is structured around a deliberately narrow principle: **domain services describe Sage operations; infrastructure layers execute them**. The client is the composition root. It wires the domain surface to transport, authentication, configuration, validation, logging and error mapping.

## System view

~~~text
Consuming application
        |
        v
Public TypeScript SDK / SageOneClient
        |
        v
Domain services (accounts, customers, invoices, ...)
        |
        v
API contracts and request/response models
        |
        v
Zod runtime validation
        |
        v
HTTP transport + central request scheduler
        |
        +---- Authentication
        +---- Configuration
        +---- Structured logging
        +---- Error mapping
        |
        v
Sage One Accounting API 2.0.0
~~~

## Responsibility boundaries

| Component | Owns | Must not own |
|---|---|---|
| Public client | Construction, stable service properties, public types | HTTP mechanics or credential handling |
| Domain services | Resource-specific operations and typed inputs | Direct HTTP, retry loops or logger implementation |
| API contracts | Sage wire shapes, names and endpoint differences | A silently normalised alternative model |
| Validation | Configuration, request and response boundary checks | Business rules or accounting policy |
| Transport | Dispatch, serialization, timeout, cancellation, scheduling and response mapping | Domain semantics |
| Authentication | Credential application and concurrency-safe authentication | Logging secrets or inventing unsupported auth flows |
| Logging | Structured events and redaction | Forcing consumers to adopt a particular logger |
| Errors | Stable hierarchy, context and original causes | Discarding Sage response information |

## The non-negotiable invariants

- Domain services do not issue HTTP requests directly.
- Sage's wire names and values are preserved; the SDK does not silently rename PascalCase fields or round financial values.
- Zod schemas are the source of derived TypeScript types where the schema is authoritative.
- Secrets do not appear in logs, errors or fixtures.
- Financial mutations are not automatically retried.
- A fixture test is never presented as evidence of live API compatibility.

## Request lifecycle

A call such as `sage.accounts.list({ odata })` passes through the following stages:

1. The domain service identifies the Sage operation and builds its request.
2. Outbound request data is validated against the applicable schema.
3. The authenticator applies Basic authentication, the application API key and company context.
4. The central scheduler admits the request according to concurrency, per-company pacing and any active rate-limit suspension.
5. The transport dispatches the request through native Fetch (or an injected Fetch-compatible implementation).
6. The response is parsed and, where a schema exists, validated.
7. HTTP failures and SDK-side failures are mapped into distinct structured error classes.

The timeout budget starts when a request is dispatched, not while it waits in the scheduler queue. Cancellation is supported while queued and in flight.

## Central request scheduler

The scheduler is an important part of the SDK's operational model, not merely a convenience wrapper around Fetch.

- **One scheduler per client instance.** Separate clients and separate processes do not coordinate.
- **Company-isolated lanes.** Rate-limit suspension for one company does not stall another company's lane.
- **Pacing.** The default is one request per second per company lane, reflecting Sage's published guidance.
- **Concurrency.** A global in-flight cap controls pressure on the service.
- **429 handling.** The scheduler honours `Retry-After` (delta-seconds or HTTP-date). If the header is missing or invalid, it uses the documented fallback suspension and surfaces a rate-limit error rather than probing the service.
- **Graceful shutdown.** The client can stop admitting new work, drain queued and in-flight requests, and resolve shutdown.

Cross-process or distributed rate-limit coordination is intentionally outside the current SDK boundary; an application operating multiple workers must address that at its own orchestration layer.

## Extending the architecture

A new service operation should be introduced through the endpoint catalogue and generation/contract workflow, not by adding ad hoc HTTP calls inside a domain service. Changes must preserve module boundaries and include the corresponding types, schemas, contract evidence and documentation.

## Deeper engineering references

- [Architecture overview and design principles](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/overview.md)
- [Transport and scheduler design](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/transport.md)
- [Module boundaries](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/module-boundaries.md)
- [ADR-017: Central request scheduler](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/adr/ADR-017-central-request-scheduler.md)
