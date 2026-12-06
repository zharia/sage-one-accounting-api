# Documentation index

Documentation is a deliverable (spec §19). Structure:

| Section | Contents |
|---|---|
| [guide/](./guide/README.md) | **Start here:** what the SDK is, where it came from, who it is for, how it works, why use it |
| [architecture/](./architecture/overview.md) | Layer model, boundaries, auth, transport, errors, logging, config, domain model, validation, ADRs |
| [ontology/](./ontology/README.md) | **Formal ontology:** definitions, source evidence, model relationships and semantic verification |\n| [api/](./api/README.md) | Endpoint catalogue, coverage matrix, contract sources, auth/pagination/OData/attachment notes, known limitations |
| [development/](./development/environment-setup.md) | Environment, Nix, toolchain, build, testing, debugging, releasing, troubleshooting |
| [integration/](./integration/quick-start.md) | SDK consumer guides: setup, auth, workflows, errors, production |
| [mcp/](./mcp/README.md) | MCP server architecture, capability catalogue, security, local and remote integration (introduced by M009) |
| [reference/](./reference/types.md) | Curated API reference (hand-maintained tables; TypeDoc generation deferred — TD-003) |
| [agents/](./agents/implementation-guide.md) | Instructions for AI agents extending the SDK |
| [decisions/](./decisions/decision-index.md) | ADR index |

## Conventions

- Every implemented service/operation gets documented request models, response models, query parameters, auth, pagination and limitations (spec §19.3).
- Examples in `docs/integration/` and `examples/` must compile against the actual public SDK.
- MCP documentation belongs under `docs/mcp/`; keep SDK consumer documentation distinct from MCP operator/deployment documentation.
- Docs update in the same change as the code they describe.
