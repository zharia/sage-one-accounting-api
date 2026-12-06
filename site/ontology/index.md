---
layout: documentation
title: Ontology
description: Formal semantic definitions and verifiable accounting concepts for the Sage One Accounting SDK.
---

# Ontology

The SDK's ontology makes its domain vocabulary explicit and distinguishes accounting meaning from Sage's API representation.

[Read the ontology specification](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/ontology/README.md)

The machine-readable ontology contains curated accounting concepts, the discovered Sage services and resource models, captured enumerations, property-level structure, reference edges, evidence status and unresolved references.

- [Ontology data](https://github.com/zharia/sage-one-accounting-api/blob/main/contracts/ontology/ontology.json)
- [JSON Schema](https://github.com/zharia/sage-one-accounting-api/blob/main/contracts/ontology/ontology.schema.json)
- [Validator source](https://github.com/zharia/sage-one-accounting-api/blob/main/scripts/ontology/validate-ontology.ts)

Run the repository's ontology validation locally:

```bash
node scripts/ontology/validate-ontology.ts
```

The validator is included in `pnpm verify`. It verifies internal consistency and source traceability; it does not manufacture evidence for undocumented Sage behaviour.
