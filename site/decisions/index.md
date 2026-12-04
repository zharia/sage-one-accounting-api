---
layout: documentation
title: Architecture decisions
description: The decision record behind the SDK's public interfaces, transport, validation and operational behaviour.
section: ENGINEERING / DESIGN RECORD
permalink: /decisions/
---

The project records consequential technical choices as Architecture Decision Records (ADRs). This makes the reasoning inspectable: not only what was selected, but the context, alternatives, trade-offs and consequences.

## Decision catalogue

| ADR | Decision |
|---|---|
| 001 | SDK architectural model |
| 002 | TypeScript module and packaging strategy |
| 003 | API contract discovery and generation |
| 004 | Domain type strategy |
| 005 | Runtime validation using Zod |
| 006 | HTTP transport using Fetch |
| 007 | Authentication architecture |
| 008 | Structured logging |
| 009 | Error hierarchy |
| 010 | OData query builder |
| 011 | Pagination strategy |
| 012 | Financial decimal handling |
| 013 | Testing architecture |
| 014 | Build and release tooling |
| 015 | API versioning and compatibility |
| 016 | Generator schema fidelity |
| 017 | Central request scheduler |
| 018 | Vite+ evaluation — retain the discrete toolchain |

All 18 decisions are recorded as accepted in the repository decision index. ADR-017 includes an amendment defining the current scheduler policy; consult the record itself rather than relying on a summary.

## Why publish the decisions?

A technical SDK is more than its exported classes. Its reliability depends on the constraints that shape those classes: how wire contracts are represented, where retries are allowed, how validation behaves when Sage adds fields, and what evidence is required before claiming compatibility.

The ADRs are the durable record of those constraints. They are especially useful when extending the SDK, reviewing a pull request or diagnosing why an apparently simpler alternative was rejected.

[Read the complete ADR index and records](https://github.com/zharia/sage-one-accounting-api/tree/main/docs/architecture/adr).
