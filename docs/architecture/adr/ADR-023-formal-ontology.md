# ADR-023 — Formal ontology and evidence-governed semantics

- **Status:** accepted
- **Date:** 2026-12-06
- **Scope:** public Sage One Accounting API v2.0.0 as consumed by this SDK; supporting vocabulary only where needed to interpret API-exposed concepts. This is not a universal accounting ontology.

## Context

The SDK has a broad, source-catalogued API surface and strong TypeScript/runtime contracts. Those artefacts establish how Sage represents data, but a field name or TypeScript type alone does not establish the meaning of an accounting concept. Definitions were distributed across code, generated models and documentation, with no machine-checkable authority for concept identity, evidence status or semantic relations.

The project needs definitions that are clear, source-grounded where possible, and checkable in CI without inventing undocumented Sage behaviour. The ontology is bounded to the captured public Sage One Accounting API v2.0.0 surface; its curated accounting concepts support interpretation of that API and do not attempt to formalise accounting universally.

## Decision

Maintain a formal ontology as a separate semantic and structural layer:

1. **Accounting concepts** — curated, explicit definitions and conceptual relations (for example Account, Posting, Debit, Credit, Customer and Supplier).
2. **Sage services and endpoint resource groupings** — source-defined service descriptions and the resource grouping used by the endpoint catalogue.
3. **Sage resource models and enumerations** — exact captured property/type/flag structures and literal enum values.
4. **API operations** — all discovered endpoints as first-class terms, including method, route, service, resource, request/response schema, auth, paging, OData, file handling and documented verification status.
5. **Operation schema-name records** — non-ResourceModel names found in endpoint schema definitions. They are classified as object schemas, primitive types, media types or framework types; the category does not imply a business-domain concept.

The ontology is versioned, namespaced and machine-readable. The validator compares structural data against the committed source snapshots and endpoint catalogue. The validator is part of the mandatory `pnpm verify` path.

## Evidence model

Every term has an explicit definition status:

- `source-defined` — wording or structure directly captured from Sage documentation/catalogue;
- `ontology-defined` — a deliberate conceptual definition adopted by this SDK;
- `structurally-defined` — a schema-derived definition without additional business semantics;
- `name-only` — only a name is supported by available evidence;
- `unresolved` — no target or meaning is asserted.

Structural references do not imply identity, ownership, cardinality beyond recorded flags, lifecycle, legal status or transaction semantics. Unresolved references remain visible. Where a linked ResourceModel page is available, its field table is admitted as structural evidence; where a ResourceModel page is unavailable but an endpoint response field table exists, the response model is structurally defined with the source operation and URL. Example-only response shapes remain explicitly example-derived and are not represented as normative schemas. The TaxReportingType enum is sourced from its public enum page.

## Semantic guardrails

- Customer and Supplier are roles; the ontology does not declare the roles mutually exclusive.
- Debit and Credit are posting sides; neither is universally an increase or decrease.
- Monetary values are not interpreted without currency context and are never silently rounded.
- An API model is a representation of a concept, not automatically identical to it.
- Illustrative `sampleJson` payloads are excluded from normative operation schemas.
- No undocumented Sage behaviour is asserted.

## Consequences

- `contracts/ontology/ontology.json` is the ontology root.
- `contracts/ontology/operations/index.json` indexes the 622 operation terms and resource groupings.
- Operation contracts are stored in deterministic bundles; discovered schema-name records are separate.
- `contracts/ontology/*.schema.json` documents the machine-readable shape.
- `scripts/ontology/validate-ontology.ts` verifies identifiers, definitions, source parity, graph integrity and unresolved-reference accounting.
- `docs/ontology/README.md` defines the maintenance and evidence protocol.

The ontology is a repository-level semantic authority; it does not replace wire types, generated SDK types, endpoint contracts or runtime Zod validation. A public runtime ontology API or generated semantic mapping layer requires a separate decision.

## Rejected alternatives

- Inferring business semantics from PascalCase names or primitive types.
- Treating all Sage resource models as equivalent to accounting concepts.
- Forcing unresolved references into guessed target classes.
- Embedding illustrative response samples as normative schemas.
- Replacing the source contract catalogue with a manually curated ontology.

## Acceptance

The ontology covers the captured service, resource, model, enum and operation inventory; its structural claims are validated against source snapshots in CI; definitions and relation endpoints are non-empty and unique; and unresolved references are explicit.

Accepted with the M011 formal ontology workstream.
