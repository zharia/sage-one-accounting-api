# M011 — Formal ontology and semantic assurance

- **Status:** accepted and merged to `main` (2026-12-06; PR #19, merge commit `f3664ab`)
- **Priority:** high
- **Scope:** cross-cutting semantic authority for the Sage One Accounting SDK
- **Decision:** [ADR-023](../../docs/architecture/adr/ADR-023-formal-ontology.md)
- **Scope boundary:** captured public Sage One Accounting API v2.0.0 only; not a universal accounting ontology.

## Objective

Make domain definitions, Sage API representations and semantic relationships explicit, evidence-labelled and machine-checkable. This milestone closes the gap between broad endpoint/type coverage and a governed semantic model.

## Deliverables

- Versioned ontology root with stable namespaced term identifiers.
- Curated accounting concept definitions and typed conceptual relations.
- Source-backed definitions for all captured Sage services and endpoint resource groupings.
- Structural definitions for all captured resource models, properties and enums.
- First-class terms and complete request/response contract records for all 622 discovered API operations.
- Discovered operation schema-wrapper/projection models.
- Explicit reference graphs and unresolved-reference registers.
- JSON Schema for ontology and operation catalogue.
- CI validator that compares ontology data against Sage contract snapshots and the endpoint catalogue.
- Ontology documentation, site navigation and maintenance protocol.

## Acceptance criteria

- [x] All 162 services are represented.
- [x] All 622 endpoint operations are represented and linked to service/resource terms.
- [x] All captured resource models, enum values and field flags are represented without wire-name normalisation.
- [x] Supplemental model provenance now covers 44 endpoint-response-derived models and two models recovered from public ResourceModel field tables; provenance remains explicit.
- [x] Forty-five operations with no public prose description have structural definitions derived from their documented route and request/response contract.
- [x] All six services without public prose descriptions have structural definitions based on their exposed routes and available contracts.
- [x] Fourteen services whose only service-level prose says authentication is required have capability-enriched structural definitions derived from their published operation summaries, while preserving the original source description.
- [x] Query/path parameter objects are covered by a shared, strongly typed JSON Schema definition.
- [x] Every term has a non-empty definition and explicit evidence status.
- [x] Model and enum references are checked; unresolved references are enumerated.
- [x] Operation request/response schemas are compared to the endpoint catalogue.
- [x] Semantic guardrails prevent role disjointness and simplistic debit/credit sign assertions.
- [x] Validator is part of mandatory `pnpm verify`.
- [x] Full `pnpm verify` passes on the final audit PR head.

## Verification evidence

The original ontology baseline passed full verification, Node 24 and Node 26 CI jobs, Security and Documentation workflows on commit [96a846a](https://github.com/zharia/sage-one-accounting-api/commit/96a846a059fc1dd7f1711a126b37aa81809cc9ff). The public API alignment audit now also passes full Nix verification and the Node 24/26 matrix on [commit 2b2feb9](https://github.com/zharia/sage-one-accounting-api/commit/2b2feb901110e0c54c62cbc7986c0afaa2a0ee96), CI run [47651433031](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651433031). Security and Documentation workflows pass on the same head in runs [47651432901](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651432901) and [47651432937](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651432937).

## Current inventory

- 25 curated accounting concepts
- 162 services
- 162 endpoint resource groupings
- 226 resource model definitions
- 23 enumerations
- 2,711 ResourceModel properties
- 622 API operations
- 125 API schema records (116 object schemas, 3 primitive types, 2 media types and 4 framework types)
- 3 operation-schema references explicitly unresolved across two names
- 4 resource-model property references explicitly unresolved (HttpContent, HttpMethod, BankAccountTransactionListingDetail and TransactionListingDetail)

Counts are derived from the committed discovery snapshots and checked by the validator. They are not asserted as timeless facts about future Sage API versions. The 25 curated accounting concepts are a supporting vocabulary for this API only, not a universal ontology.

## Completion report (2026-12-06)

M011 is complete. The public API alignment audit and formal ontology baseline were merged to `main` in [PR #19](https://github.com/zharia/sage-one-accounting-api/pull/19), merge commit [`f3664ab`](https://github.com/zharia/sage-one-accounting-api/commit/f3664ab). The accepted inventory is the one recorded above: 25 curated supporting concepts, 162 services, 162 endpoint resource groupings, 226 resource models, 23 enumerations, 2,711 properties, 622 operations and 125 API schema records. The ontology validator is part of mandatory `pnpm verify`.

The unresolved references are **documented source limitations, not incomplete guessed work**:

- Operation schema references: three references across `BankAccountTransactionListingDetail` and `TransactionListingDetail`.
- Resource-model property references: `BankAccountTransactionListingDetail`, `TransactionListingDetail`, `HttpContent` and `HttpMethod`.

No fields, relationships or business semantics are to be fabricated for these references. Revisit them only when a primary Sage source, a sufficiently explicit public contract, or a controlled live response provides evidence. A sample payload may support an explicitly sample-derived structural observation; it must not be promoted to a normative schema without corroboration.

M011 does not establish live API compatibility. Fixture/contract verification and live Sage verification remain distinct; the latter is governed by M008 WP008.4. M011 also does not complete M010 engineering-quality hardening or authorise the M007 production release.

### Closeout evidence

- Baseline and API-alignment verification evidence: Nix verification, Node 24/26 CI, Security and Documentation workflows, recorded above.
- Final integration point: PR #19 merged to `main`; merge commit `f3664ab`.
- Machine-readable authority: `contracts/ontology/ontology.json`; schema: `contracts/ontology/ontology.schema.json`.
- Validator: `node scripts/ontology/validate-ontology.ts`, included in `pnpm verify`.
- Residual source gaps: explicitly listed above and in the ontology unresolved-reference registers; no guessed definitions introduced.

## Non-goals

- Rewriting existing SDK types or generated service methods.
- Guessing Sage business rules that are absent from the source.
- Treating sample JSON as normative.
- Exposing the full ontology through the runtime package API in this milestone.
- Completing live Sage verification (M008 WP008.4 remains separately gated).
