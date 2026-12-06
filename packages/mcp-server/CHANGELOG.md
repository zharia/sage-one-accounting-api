# @bytemoney/sage-one-accounting-mcp

## 0.2.0-next.0

### Minor Changes

- 4884d74: Add the Streamable HTTP transport with remote authentication, application
  sessions, deployment controls, health/readiness, graceful shutdown and
  operational telemetry, alongside the existing stdio transport served from the
  same server factory and capability registry (M009-S05).

## 0.1.0

### Major Changes

- Initial (unreleased) MCP server package assembled by M009-S01…S05:
  - curated read-only capability catalogue (10 tools, 5 resources) plus the
    controlled customer-update mutation lifecycle (prepare → commit → verify),
    every registration wrapped by one fail-closed capability guard;
  - stdio transport (default) and, from M009-S05, an authenticated
    **Streamable HTTP** transport behind a host gate (Host/Origin validation,
    body and request bounds, global and per-principal rate limits, server-side
    bearer principals, application sessions over `Sage-Session-Id`,
    health/readiness endpoints, graceful drain, redacting telemetry);
  - stable error envelopes (`structuredContent.error.code`) with
    `retryable: false` on every financial mutation outcome;
  - packed consumer end-to-end test installing both packages and launching the
    documented `sage-one-accounting-mcp` stdio command.

### Package metadata

- `engines.node`: `>=24.0.0`; ESM only.
- SDK compatibility: exact dependency on `@bytemoney/sage-one-accounting-api`
  resolved from the workspace at pack time, verified by the packed consumer
  test (`tests/e2e/mcp-packed-consumer.test.ts`).

> Not published: the package remains `private: true` until the M008 evidence
> gate (WP008.4/WP008.5) is cleared or a documented exception is approved.
> Evidence for all of the above is `fixture-verified`; live Sage coverage is 0.
