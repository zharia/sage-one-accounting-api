/**
 * Unit test: compile-time read-only contract (M009-S02).
 *
 * `SageReadOnlyClient` must be structurally satisfied by the real
 * `SageOneClient` (so `createSageMcpServer({ client })` accepts it) while
 * staying narrow enough that mutation services (`save`, `delete`,
 * document submits, trial-balance export, …) are unreachable through the
 * interface. The negative cases below only typecheck — they are guarded
 * with `@ts-expect-error`, so a wrong assertion fails `pnpm typecheck`.
 * Offline; no network, no secrets.
 */
import { describe, expect, it } from "vitest";
import type { SageOneClient } from "@bytemoney/sage-one-accounting-api";

import type {
  AssertClientSatisfiesReadOnly,
  SageReadOnlyClient,
} from "../../src/capabilities/client.js";

describe("SageReadOnlyClient type contract", () => {
  it("is satisfied by the real SDK client", () => {
    // Compiles only when `SageOneClient extends SageReadOnlyClient`.
    const satisfied: AssertClientSatisfiesReadOnly = true;
    expect(satisfied).toBe(true);

    // A value-level proof: any SageOneClient instance is usable as the
    // read-only slice without a cast.
    const acceptsReadOnly = (_client: SageReadOnlyClient): SageReadOnlyClient => _client;
    const realClient: SageOneClient = {} as SageOneClient;
    expect(acceptsReadOnly(realClient)).toBe(realClient);
  });

  it("rejects a client that is missing a registered read service", () => {
    const missingAccounts = {
      company: { current: async () => ({ Name: "x" }) },
      customers: {},
      suppliers: {},
      invoices: {},
      profitAndLoss: {},
      financialYears: {},
      currencies: {},
      taxTypes: {},
    };
    // @ts-expect-error — `accounts` (list/get) is required by the interface
    const _rejected: SageReadOnlyClient = missingAccounts;
    expect(_rejected).toBeDefined();
  });

  it("rejects a service whose method shape diverges from the SDK", () => {
    const wrongListShape = {
      company: { current: async () => ({ Name: "x" }) },
      accounts: {
        // SDK: `list(options?) => Promise<SagePage<Account>>`
        list: async () => ({ id: "not-a-sage-page" }),
        get: async (_id: number) => ({ ID: 1 }),
      },
      customers: {},
      suppliers: {},
      invoices: {},
      profitAndLoss: {},
      financialYears: {},
      currencies: {},
      taxTypes: {},
    };
    // @ts-expect-error — list() must return the Sage paged envelope
    const _rejected: SageReadOnlyClient = wrongListShape;
    expect(_rejected).toBeDefined();
  });

  it("exposes no mutation-shaped members on the interface", () => {
    const declareOnly = (client: SageReadOnlyClient): string[] => {
      const probes: string[] = [];
      // @ts-expect-error — no `save` on the read-only accounts service
      probes.push(typeof client.accounts.save);
      // @ts-expect-error — no `delete` on the read-only accounts service
      probes.push(typeof client.accounts.delete);
      // @ts-expect-error — no document submit surface on invoices
      probes.push(typeof client.invoices.submit);
      // @ts-expect-error — trial-balance export (a financial mutation) is not exposed
      probes.push(typeof client.trialBalance.export);
      // @ts-expect-error — no receipts/payments services at all
      probes.push(typeof client.receipts);
      return probes;
    };
    expect(typeof declareOnly).toBe("function");
  });
});
