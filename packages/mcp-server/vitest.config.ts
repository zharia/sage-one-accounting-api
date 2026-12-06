import { defineConfig } from "vitest/config";

// MCP package test suite (M009-S01 protocol tests + M009-S02 capability
// tests). Kept in the package (not the root vitest.config.ts) so the root
// SDK test surface stays untouched; run via `pnpm --filter
// @bytemoney/sage-one-accounting-mcp test` or the root `pnpm test:mcp`.
export default defineConfig({
  test: {
    include: ["tests/{protocol,integration,unit,security,http}/**/*.test.ts"],
    environment: "node",
    // Protocol tests spawn the built CLI as a child process; keep bounds
    // deterministic (no network, no retries) and generous enough for CI.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    teardownTimeout: 10_000,
  },
});
