---
layout: documentation
title: Financial safety
description: Retry semantics, rate limiting, monetary values and operational safeguards for accounting mutations.
section: INTEGRATION / HIGH-CONSEQUENCE OPERATIONS
permalink: /integration/financial-safety/
---

Accounting APIs are not ordinary CRUD surfaces. A repeated payment, receipt or journal entry can create a real financial discrepancy. The SDK therefore adopts conservative defaults and leaves accounting decisions with the consuming application.

## The ambiguous-timeout problem

A client timeout means the caller did not receive a timely response. It does **not** prove that Sage failed to process the request.

For example:

1. The application submits a supplier payment.
2. Sage receives and commits the payment.
3. The response is lost or the connection times out.
4. The application sees a timeout but cannot infer whether the payment exists.

Blindly retrying can create a duplicate payment. The correct response is reconciliation: query Sage using a stable business reference or document identifier, determine whether the operation committed, and only then decide what to do.

## SDK retry policy

| Request class | Default behaviour |
|---|---|
| GET / HEAD | May retry transient network failures and selected 502/503/504 responses with capped backoff |
| POST / PUT / DELETE | No automatic retry unless explicitly opted into where supported |
| Financial mutations | Never automatically retried |
| HTTP 429 | Dedicated rate-limit suspension policy; not generic transient retry |

An explicit retry option does not make a non-idempotent operation safe. The application remains responsible for understanding the operation's semantics.

## Recommended mutation workflow

1. Assign a unique business reference before submission.
2. Submit the financial operation once.
3. If a definitive response is received, persist the resulting Sage identifier and status in the consuming application.
4. If the outcome is ambiguous (timeout, connection loss), query Sage by reference or another stable business key.
5. Reconcile the result before any further mutation.

Sage One API 2.0.0 does not provide a general HTTP Idempotency-Key mechanism. A unique reference is a reconciliation aid, not a guarantee of server-side idempotency.

## Monetary values

The SDK preserves Sage's wire values; it does not silently round or normalise financial amounts. Avoid floating-point arithmetic for financial aggregation. Use the SDK's fixed-decimal facilities (FixedDecimal, toDecimal() and fromDecimal()) where appropriate, and make rounding policy explicit in the consuming domain.

The SDK does not replace Sage's tax calculations or statutory accounting rules. Use Sage's calculation operations where the API provides them, and treat the resulting values as Sage's authoritative response.

## Rate limits and scheduling

The central scheduler applies per-company pacing and concurrency controls. For HTTP 429 responses it honours Sage's Retry-After value when present. If the header is absent or invalid, it applies the documented fallback suspension and surfaces a SageRateLimitError rather than repeatedly probing the API.

The scheduler is per SageOneClient instance. Multiple processes or independently constructed clients do not coordinate their rate limits. If an application has multiple workers, distributed coordination is an application-level concern.

## Operational checklist

- Keep credentials in a secret manager; never commit them or log them.
- Separate test and production company contexts.
- Use unique references for financial mutations.
- Do not blindly retry after timeouts or network failures.
- Reconcile before resubmitting.
- Monitor rate-limit and authentication failures.
- Preserve request IDs and structured error context in application logs.
- Use synthetic data in test fixtures and support reports.

## Further reading

- [Transport and scheduler design](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/transport.md)
- [Error hierarchy](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/architecture/error-handling.md)
- [Financial workflow examples](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/integration/financial-workflows.md)
