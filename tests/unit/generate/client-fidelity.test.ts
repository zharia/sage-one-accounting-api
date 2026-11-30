/**
 * Generator ↔ committed-source fidelity guard.
 *
 * Background: WP008.2 (5abf415) added `schedulerSnapshot()` / `shutdown()`
 * to `src/client/index.ts` by hand but not to the generator template, so any
 * later `pnpm generate:domains` silently deleted them (found during the
 * TD-008 re-run on 2026-11-29, when regeneration clobbered the methods).
 *
 * The generator is authoritative for `src/client/index.ts`; every
 * hand-maintained client member must therefore be emitted by the template * and present in the committed file. This test fails on either drift.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const generator = readFileSync(
  resolve(process.cwd(), "scripts/generate/generate-domains.ts"),
  "utf8",
);
const client = readFileSync(resolve(process.cwd(), "src/client/index.ts"), "utf8");

describe("client generation fidelity (WP008.2 methods)", () => {
  it("generator template emits schedulerSnapshot()", () => {
    expect(generator).toContain('lines.push("  public schedulerSnapshot(): SchedulerSnapshot {");');
    expect(generator).toContain(
      'import { SageTransport, type SchedulerSnapshot } from "../transport/index.js";',
    );
  });

  it("generator template emits shutdown()", () => {
    expect(generator).toContain('lines.push("  public shutdown(): Promise<void> {");');
  });

  it("committed client carries both methods", () => {
    expect(client).toMatch(/public schedulerSnapshot\(\): SchedulerSnapshot \{/);
    expect(client).toMatch(/public shutdown\(\): Promise<void> \{/);
  });

  it("generator template emits the invoices alias (convenience field)", () => {
    expect(generator).toContain('lines.push("    this.invoices = this.taxInvoices;");');
    expect(client).toContain("this.invoices = this.taxInvoices;");
  });
});
