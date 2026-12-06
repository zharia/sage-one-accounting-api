---
layout: documentation
title: Ontology
description: Formal ontology of the public Sage One Accounting API v2.0.0 and its SDK representations.
---

# Ontology

The ontology is scoped to the captured public Sage One Accounting API v2.0.0. Its supporting accounting vocabulary exists only to interpret API-exposed concepts; it is not a universal accounting ontology.

[Read the ontology specification](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/ontology/README.md)

The machine-readable ontology contains 25 curated accounting concepts, all 162 services (including six route-derived definitions and 14 capability-enriched definitions), all 622 API operations, 213 resource models, 23 enumerations, 2,479 resource properties, 162 endpoint resource groupings, 138 discovered API schema records (129 object schemas, 3 primitive types, 2 media types and 4 framework types), 31 endpoint-response-derived models and two additional ResourceModel field-table models, typed reference edges, evidence status and explicit unresolved references (two framework model references and three nested transaction-detail references). Operation request/response contracts are split into deterministic bundles.

- [Ontology data](https://github.com/zharia/sage-one-accounting-api/blob/main/contracts/ontology/ontology.json)
- [JSON Schema](https://github.com/zharia/sage-one-accounting-api/blob/main/contracts/ontology/ontology.schema.json)
- [Validator source](https://github.com/zharia/sage-one-accounting-api/blob/main/scripts/ontology/validate-ontology.ts)

Run the repository's ontology validation locally:

```bash
node scripts/ontology/validate-ontology.ts
```

The validator is included in `pnpm verify`. It verifies internal consistency and source traceability; it does not manufacture evidence for undocumented Sage behaviour.
