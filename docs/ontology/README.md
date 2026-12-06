# Ontology: semantic authority and verification

## Purpose

The ontology is the repository's explicit semantic layer for the Sage One Accounting SDK/API (captured public API v2.0.0). It exists so that Sage services, operations, API representations, field structures, relationships and claims can be inspected and checked rather than inferred informally from names. It is deliberately scoped to this API surface; it is not intended to be a universal accounting ontology.

The machine-readable authority is [`contracts/ontology/ontology.json`](../../contracts/ontology/ontology.json). Its JSON Schema is [`ontology.schema.json`](../../contracts/ontology/ontology.schema.json). The ontology covers:

- 25 supporting accounting concepts used only to interpret concepts and fields exposed by the Sage API (not an exhaustive accounting vocabulary);
- all 162 services and all 622 operations in the captured endpoint catalogue, including structural service definitions for six undocumented services and capability-enriched definitions for 14 services whose service-level text says only that authentication is required;
- all 226 resource models assembled from the base and additive snapshots, including 44 endpoint-response-derived models and two models recovered from public ResourceModel field tables;
- all 23 captured enumerations and their literal values;
- all 162 endpoint resource groupings and 125 API schema records discovered from operation contracts, classified as 116 object schemas, 3 primitive types, 2 media types and 4 framework types;
- every captured resource-model property (2,711 in the current snapshot), plus operation request/response fields;
- typed model and enum reference edges, plus unresolved references (including 4 resource-model references and 3 operation-schema references that remain undocumented or unresolvable);
- source metadata, evidence status and ontology axioms.

Counts are descriptive of the committed source snapshots and are checked by the validator; they are not hard-coded as universal Sage API facts.

## Ontological boundary

Three kinds of statement are deliberately separated:

1. **Source-defined** — stated by the captured Sage API help, endpoint catalogue, resource-model or enum source.
2. **Ontology-defined** — a curated conceptual definition adopted by this SDK. It is explicit and reviewable, but is not represented as a Sage statement.
3. **Structural** — a fact about the shape of a captured API model, such as a field's type, nullability, collection flag or model reference.

A Sage API model is a wire-level representation; it is not automatically identical to a real-world domain concept. Definitions inferred from model field structure and operation usage are marked structurally-defined, not source-defined. A property called `Customer`, for example, may establish a structural model reference without establishing identity, ownership, lifecycle, legal status or transaction rules.

No inference is made from undocumented Sage behaviour. Missing definitions and unresolved model references remain visible in the ontology's unresolved lists and must not be silently filled by implementers.

## Identity and naming

- Class identifiers are stable, namespaced identifiers: `acct:`, `sage:service/`, `sage:model/` and `sage:enum/`.
- The original Sage model and property names are preserved exactly.
- Labels are for display; IDs are the machine identity.
- A renamed or reinterpreted term requires an explicit ontology version change and migration note.
- Distinct terms remain distinct even where their wire representations share a primitive type.

## Structural facts

Each resource model lists the captured properties with:

| Field | Meaning |
|---|---|
| `name` | Exact Sage property name |
| `type` | Exact discovered type label |
| `modelRef` | Captured target model name, or null |
| `isCollection` | Captured collection flag |
| `required` | Captured required flag |
| `readOnly` | Captured read-only flag |
| `nullable` | Captured nullable flag |
| `annotations` | Captured annotations |
| `description` | Captured description |

These are contract facts, not universal business rules. In particular, `required`, `nullable`, `readOnly` and collection cardinality are not interchangeable. Do not add minimum/maximum collection sizes or transaction semantics unless a source expressly establishes them.

## Relationships

- `modelReferenceEdges` links a property to a captured model.
- `enumReferenceEdges` links a property to a captured enumeration.
- `serviceModelAssociations` records exact-name service/model associations only.
- `conceptRelations` records curated conceptual relations and carries its evidence status.
- `unresolvedModelReferences` records references whose target was not captured.

The validator confirms that every resource-model edge has an existing source and target and agrees with the property's declared `modelRef`. Operation terms are maintained in the [operation catalogue](../../contracts/ontology/operations/index.json), with full contracts in chunked files and schema-name records in `operations/schema-models.json`. All 622 operations are linked to a service and resource grouping. Operation schema references are classified as resource-model, enum, discovered operation schema-name record or explicitly unresolved. It does not claim that structural references are semantically complete.

## Operation ontology

Each endpoint is a first-class term (`sage:operation/{endpointId}`) with method, route, service, resource, summary, authentication requirement, paging, OData, file handling, documentation and implementation/verification status. Request and response schema fields retain their declared names, types, references and flags.

The operation catalogue is split into deterministic contract bundles to keep each file reviewable. Illustrative `sampleJson` payloads are excluded: they are examples, not normative schema. The captured endpoint catalogue currently contains 622 operations. The 125 API schema records are not all business object models: 116 are object-shaped schemas, 3 are primitive names (`boolean`, `number`, `string`), 2 are media types (`application/octet-stream`, `multipart/form-data`), and 4 are framework names (`HttpResponseMessage`, `IHttpActionResult`, `HttpContent`, `Object`). The machine-readable `category` field distinguishes these cases. Three operation-schema references remain unresolved: `BankAccountTransactionListingDetail` and two references to `TransactionListingDetail`. Their public ResourceModel pages currently return Sage documentation errors and the endpoint response examples do not expose their nested fields, so no properties are fabricated. Four resource-model property references remain unresolved: framework-level `HttpContent` and `HttpMethod`, plus nested response types `BankAccountTransactionListingDetail` and `TransactionListingDetail`. The latter two are referenced by response field tables, but their linked detail ResourceModel pages fail and the captured endpoint examples do not expose their nested fields. `TaxReportingType` is defined from its public enumeration page (None=0, SimpleBAS=1, SST=2), and `DocumentHistory` from its ResourceModel field table. `ExchangeRateResponse` is structurally represented from the public ExchangeRates JSON example; its 17 fields and scalar types record only the observed example shape, not a normative schema, because its linked ResourceModel page is unavailable. Thirteen further missing standalone ResourceModel definitions are recovered from endpoint response field tables, each with its source operation and URL. In total, supplemental provenance covers 44 endpoint-response-derived models and two models recovered from public ResourceModel field tables. Each retains its exact Sage source URL and evidence status.

## Supporting vocabulary for the Sage API

These 25 curated concepts exist only to interpret accounting terms and fields exposed by the captured Sage API. They are a bounded support vocabulary, not a universal accounting ontology and not a substitute for Sage's own API definitions:

- **Account:** classified ledger destination for recording and aggregating monetary effects.
- **Journal entry:** dated accounting record composed of debit and credit postings.
- **Posting:** individual debit or credit effect assigned to an account and accounting context.
- **Debit / credit:** the two sides of a posting; neither universally means increase or decrease.
- **Monetary amount:** a quantity interpreted as money with currency and precision/rounding context.
- **Currency:** standardised unit of denomination; symbols alone do not establish currency identity.
- **Tax / tax rate:** tax concepts whose applicability, base, effective period and calculation order require explicit rules.
- **Customer / supplier:** business roles of a party; the ontology does not declare the roles mutually exclusive.
- **Asset, liability, equity, revenue and expense:** accounting concepts whose recognition and classification follow the applicable framework.
- **Allocation:** assignment of settlement value to documents or balances.
- **Accounting report:** derived presentation of records under a defined scope and convention.

Full definitions and formal relations are in the JSON, which is the canonical data source.

## Validation

Run:

```bash
node scripts/ontology/validate-ontology.ts
```

The validator is also part of `pnpm verify`. It checks:

- JSON parseability and required ontology metadata;
- unique class and relation identifiers; source property order is preserved, and duplicate property declarations are audited rather than deduplicated;
- non-empty definitions and recognised evidence statuses;
- class kind/domain/range correctness;
- model/enum reference resolution and unresolved-reference completeness;
- edge-to-property consistency;
- source snapshot coverage and recorded totals;
- exact duplicate-property audit against the source snapshots;
- semantic axioms that guard against common category errors.

The validator is intentionally strict about internal consistency and intentionally modest about truth: it can establish that a claim is well-formed and traceable, not that a Sage behaviour absent from the source is true.

## Change protocol

1. Discover and archive the primary source.
2. Update the contract snapshot and provenance.
3. Update the ontology's structural facts without rewriting Sage names.
4. Add or amend curated definitions only with a named evidence status.
5. Add verification assertions for new invariants.
6. Run `pnpm verify`.
7. Record material semantic decisions in an ADR and update the ontology version when compatibility changes.

The ontology is not a synonym dictionary or a loose glossary. It is the checkable contract between domain language, source evidence and software representation.


## M011 acceptance and verification

M011 was accepted and merged to main in [PR #19](https://github.com/zharia/sage-one-accounting-api/pull/19), merge commit [f3664ab](https://github.com/zharia/sage-one-accounting-api/commit/f3664ab). The API-alignment audit passed Nix verification and the Node 24/26 CI matrix on [commit 2b2feb9](https://github.com/zharia/sage-one-accounting-api/commit/2b2feb901110e0c54c62cbc7986c0afaa2a0ee96) ([CI run 47651433031](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651433031)); Security and Documentation workflows passed on that audit head ([47651432901](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651432901), [47651432937](https://github.com/zharia/sage-one-accounting-api/actions/runs/47651432937)). PR #19 is the accepted integration point.

### Remaining source gaps

The unresolved registers are intentional. Three operation-schema references remain across BankAccountTransactionListingDetail and TransactionListingDetail; four resource-property references remain for BankAccountTransactionListingDetail, TransactionListingDetail, HttpContent and HttpMethod. Do not infer nested fields or framework semantics from names. Reopen only when a primary Sage source or sufficiently explicit controlled live evidence becomes available. The ontology's role is to make unknowns inspectable, not to conceal them with plausible-looking definitions.

M011 acceptance is not live API verification. All 622 operations being represented in the ontology does not mean all 622 have been exercised against Sage. Live compatibility remains M008 WP008.4; engineering-quality hardening remains M010; the stable SDK release remains gated by M008 and M010 acceptance.
