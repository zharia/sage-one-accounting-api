---
layout: documentation
title: API coverage
description: A precise account of discovered services, implemented operations, fixture evidence and remaining verification gaps.
section: API REFERENCE
permalink: /api/
---

The SDK targets **Sage One Accounting API 2.0.0 (South Africa)**. Its endpoint catalogue was assembled from Sage's published help surface and archived contract material; it is not generated from an official public OpenAPI specification.

## Coverage at a glance

| Dimension | Count | Interpretation |
|---|---:|---|
| Discovered services | 162 | Services present in the discovered API surface |
| Discovered operations | 622 | Operations catalogued |
| Implemented operations | 622 / 622 | Public SDK methods exist |
| Fully typed operations | 622 / 622 | Request/response contracts are typed |
| Zod-validated operations | 622 / 622 | Runtime schemas are present |
| Fixture contract-tested | 622 / 622 | Recorded request/response contracts are exercised |
| Live-verified | **0 / 622** | No claim of live Sage verification is made |

## The distinction that matters

The project reports multiple verification dimensions because they establish different things:

- **Discovered:** the endpoint is present in the catalogue.
- **Documented:** Sage's help material provides a level of model/operation documentation.
- **Modelled:** request/response types and runtime schemas exist.
- **Implemented:** the corresponding SDK operation is callable.
- **Fixture-verified:** the operation is exercised against recorded fixtures, including route, method, query, body and response validation.
- **Live-verified:** the operation has been exercised against the actual Sage API under the dedicated live verification process.

The first five dimensions are not a substitute for the sixth. In particular, 100% implementation and fixture coverage do not establish that every endpoint behaves identically in the current live service.

## Documentation completeness

| Documentation class | Operations |
|---|---:|
| Full | 552 |
| Partial | 56 |
| Experimental | 8 |
| No model documentation | 6 |
| **Total** | **622** |

These classifications are retained rather than collapsed into a misleading single coverage percentage.

## Domain surface

The API surface spans financial accounting and general ledger; customers, sales and receivables; suppliers, purchases and payables; banking; inventory; taxation; fixed assets; CRM; company administration; time tracking; reporting and supporting services.

The canonical [coverage matrix](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/api/coverage-matrix.md) provides the service-group inventory and per-operation verification dimensions. The machine-readable source is the [endpoint catalogue](https://github.com/zharia/sage-one-accounting-api/blob/main/contracts/sage-api/endpoint-catalogue.json).

## API semantics and limitations

The SDK aims to preserve Sage's own semantics. Not every endpoint necessarily supports every OData option or pagination mechanism; compatibility is recorded per endpoint in the catalogue. The absence of a public OpenAPI specification means the contract-discovery process and its provenance are important parts of the project.

See the repository's [known limitations register](https://github.com/zharia/sage-one-accounting-api/blob/main/docs/api/known-limitations.md) before relying on an operation in a critical workflow.
