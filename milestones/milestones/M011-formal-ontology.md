# M011 — Formal ontology and semantic assurance

- **Status:** baseline accepted; public API alignment audit verified (2026-12-06) (2026-12-06)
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
- [x] Thirty-one additional response models now have public Sage documentation provenance: one is source-defined from a ResourceModel field table and 30 are structurally-defined from endpoint response tables/examples where separate ResourceModel pages are unavailable; provenance remains explicit.
- [x] Forty-five operations with no public prose description have structural definitions derived from their documented route and request/response contract.
- [x] All six services without public prose descriptions have structural definitions based on their exposed routes and available contracts.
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
- 211 resource model definitions
- 22 enumerations
- 2,454 ResourceModel properties
- 622 API operations
- 138 API schema records (129 object schemas, 3 primitive types, 2 media types and 4 framework types)
- 8 operation-schema references explicitly unresolved across five names
- 3 resource-model references explicitly unresolved (TaxReportingType, HttpContent and HttpMethod)

Counts are derived from the committed discovery snapshots and checked by the validator. They are not asserted as timeless facts about future Sage API versions. The 25 curated accounting concepts are a supporting vocabulary for this API only, not a universal ontology.

## Non-goals

- Rewriting existing SDK types or generated service methods.
- Guessing Sage business rules that are absent from the source.
- Treating sample JSON as normative.
- Exposing the full ontology through the runtime package API in this milestone.
- Completing live Sage verification (M008 WP008.4 remains separately gated).
