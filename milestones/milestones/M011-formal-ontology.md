# M011 — Formal ontology and semantic assurance

- **Status:** accepted (2026-12-06)
- **Priority:** high
- **Scope:** cross-cutting semantic authority for the Sage One Accounting SDK
- **Decision:** [ADR-023](../../docs/architecture/adr/ADR-023-formal-ontology.md)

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
- [x] Every term has a non-empty definition and explicit evidence status.
- [x] Model and enum references are checked; unresolved references are enumerated.
- [x] Operation request/response schemas are compared to the endpoint catalogue.
- [x] Semantic guardrails prevent role disjointness and simplistic debit/credit sign assertions.
- [x] Validator is part of mandatory `pnpm verify`.
- [ ] Full `pnpm verify` passes on the final PR head.

## Verification evidence

Full verification, Node 24 and Node 26 CI jobs, Security and Documentation workflows passed on commit [96a846a](https://github.com/zharia/sage-one-accounting-api/commit/96a846a059fc1dd7f1711a126b37aa81809cc9ff). The full verification job includes ontology source-parity and graph checks.

## Current inventory

- 25 curated accounting concepts
- 162 services
- 162 endpoint resource groupings
- 186 resource model definitions
- 22 enumerations
- 2,233 ResourceModel properties
- 622 API operations
- 137 operation schema-name records (129 object schemas, 3 primitive types, 2 media types and 3 framework types)
- 123 operation-schema references explicitly unresolved

Counts are derived from the committed discovery snapshots and checked by the validator. They are not asserted as timeless facts about future Sage API versions.

## Non-goals

- Rewriting existing SDK types or generated service methods.
- Guessing Sage business rules that are absent from the source.
- Treating sample JSON as normative.
- Exposing the full ontology through the runtime package API in this milestone.
- Completing live Sage verification (M008 WP008.4 remains separately gated).
