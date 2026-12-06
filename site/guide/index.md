---
layout: documentation
title: Project overview
description: The purpose, scope, audience and maturity of the Sage One Accounting SDK.
section: PROJECT
permalink: /guide/
---

This is the technical orientation to **@bytemoney/sage-one-accounting-api**: an independent, strongly typed TypeScript SDK for the Sage One Accounting API 2.0.0 in South Africa.

The SDK gives application developers a coherent client over Sage's accounting and business-management services. It centralises authentication, request scheduling, transport, validation and error handling while preserving the API's wire-level semantics.

## What it is — and what it is not

It is a domain-oriented SDK for building and maintaining integrations with the South African Sage One Accounting API. It is not an accounting application, an accounting rules engine, a data warehouse, or a replacement for Sage's own business logic. It does not decide what an invoice, payment or journal entry ought to contain; it gives software a disciplined interface through which to work with Sage.

The project is independent of Sage and is not affiliated with, endorsed by or sponsored by The Sage Group plc.

## Intended audience

- Fintechs, payment platforms and financial software integrating with Sage companies.
- E-commerce, POS and operational platforms synchronising sales, invoices and stock.
- Accounting and bookkeeping practices automating collection, reconciliation and reporting.
- BI and reporting pipelines extracting accounting data.
- Engineering teams maintaining existing Sage integrations.

The SDK targets **Node.js 24 or later**, uses native ESM and is written in TypeScript. JavaScript consumers can use it, but TypeScript exposes its principal benefit: compile-time contracts.

## Design priorities

1. **Wire fidelity.** Preserve Sage field names, identifiers, dates, enumerations and values rather than silently translating them into a competing domain model.
2. **Explicit boundaries.** Keep domain services separate from transport, authentication, validation and logging.
3. **Defensive financial behaviour.** Never automatically replay financial mutations after ambiguous failures.
4. **Runtime assurance.** Validate configuration and request/response boundaries with Zod schemas.
5. **Operational visibility.** Preserve structured errors, correlation IDs and scheduler state without leaking secrets.
6. **Auditable engineering.** Record decisions, contract provenance, test levels and known limitations.

## Current project status

| Measure | Current position |
|---|---:|
| Discovered Sage services | 162 |
| Discovered API operations | 622 |
| Implemented operations | 622 |
| Typed operations | 622 |
| Zod-validated operations | 622 |
| Fixture contract-tested operations | 622 |
| Live-verified operations | **0** |

Implementation coverage is not the same as live compatibility. The 622 operations are implemented and tested against recorded contract fixtures; live API verification remains a distinct V5 assurance stage. The package is pre-1.0 beta (`0.2.0-next.0`). Review the [coverage page]({{ '/api/' | relative_url }}) and [known limitations](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/api/known-limitations.md) before adopting it for critical workloads.

## Explore the project

<div class="docs-cards">
  <a class="docs-card" href="{{ '/architecture/' | relative_url }}"><strong>Architecture</strong><span>Layers, boundaries, request lifecycle and scheduler behaviour.</span></a>
  <a class="docs-card" href="{{ '/api/' | relative_url }}"><strong>API coverage</strong><span>What 622 implemented operations mean — and what they do not prove.</span></a>
  <a class="docs-card" href="{{ '/integration/' | relative_url }}"><strong>Integration guide</strong><span>Install, configure and make your first typed request.</span></a>
  <a class="docs-card" href="{{ '/development/' | relative_url }}"><strong>Development</strong><span>Toolchain, verification, tests and contribution workflow.</span></a>
</div>

## Primary source material

The website is an explanatory companion to the repository's canonical engineering documentation. For the complete specifications, endpoint catalogue, test evidence, milestone plans and accepted design records, use the [repository documentation](https://github.com/zharia/sage-one-accounting-api/tree/main/docs).
