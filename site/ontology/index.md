---
layout: documentation
title: Ontology
description: Formal semantic definitions and verifiable accounting concepts for the Sage One Accounting SDK.
---

# Ontology

The SDK's ontology makes its domain vocabulary explicit and distinguishes accounting meaning from Sage's API representation.

[Read the ontology specification]({{ '/ontology/README/' | relative_url }})

The machine-readable ontology contains curated accounting concepts, the discovered Sage services and resource models, captured enumerations, property-level structure, reference edges, evidence status and unresolved references.

- [Ontology data]({{ '/contracts/ontology/ontology.json' | relative_url }})
- [JSON Schema]({{ '/contracts/ontology/ontology.schema.json' | relative_url }})
- [Validator source]({{ '/scripts/ontology/validate-ontology.ts' | relative_url }})

Run the repository's ontology validation locally:

```bash
node scripts/ontology/validate-ontology.ts
```

The validator is included in `pnpm verify`. It verifies internal consistency and source traceability; it does not manufacture evidence for undocumented Sage behaviour.
