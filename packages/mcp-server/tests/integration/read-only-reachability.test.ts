/**
 * Integration test: read-only reachability guarantee (M009-S02).
 *
 * Wraps a fake Sage client in a recording `Proxy` and runs every exported
 * capability operation through it. Every SDK method path the capability
 * layer actually touches must be inside the published read allowlist, and
 * no recorded path may look like a mutation (`save`, `delete`, `create`,
 * `update`, `submit`, …). Together with the compile-time
 * `AssertClientSatisfiesReadOnly` check this keeps the registry honest:
 * adding a mutating call fails this test even if the interface is
 * widened. Offline; no network, no secrets.
 */
import { describe, expect, it } from "vitest";

import {
  getAccount,
  getCompanyProfile,
  getCustomer,
  getInvoice,
  getProfitAndLoss,
  getSupplier,
  listAccounts,
  listCustomers,
  listInvoices,
  listSuppliers,
  readChartOfAccounts,
  readCurrencies,
  readFinancialYears,
  readTaxConfiguration,
} from "../../src/capabilities/operations.js";
import type { SageReadOnlyClient } from "../../src/capabilities/client.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";

/**
 * The complete set of SDK methods the read-only capability layer may call
 * (kept in sync with `docs/mcp/capabilities.md`).
 */
const READ_ALLOWLIST = new Set([
  "company.current",
  "accounts.list",
  "accounts.get",
  "customers.list",
  "customers.get",
  "suppliers.list",
  "suppliers.get",
  "invoices.list",
  "invoices.get",
  "profitAndLoss.get",
  "financialYears.list",
  "currencies.list",
  "taxTypes.list",
]);

/** Method names that indicate a mutation, regardless of which service hosts them. */
const MUTATION_PATTERN = /(save|delete|create|update|submit|insert|remove|patch|upsert)/i;

interface RecordingProxy {
  readonly client: SageReadOnlyClient;
  readonly recorded: string[];
}

/**
 * Wraps every service of `client` so each method call appends its dotted
 * path (`accounts.list`) to `recorded` before delegating.
 *
 * @param client - The fake client to wrap.
 * @returns The proxy plus the recorded call paths.
 */
function createRecordingProxy(client: SageReadOnlyClient): RecordingProxy {
  const recorded: string[] = [];

  const wrapService = <T extends object>(service: T, serviceKey: string): T =>
    new Proxy(service, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver);
        if (typeof property === "string" && typeof value === "function") {
          return (...args: unknown[]) => {
            recorded.push(`${serviceKey}.${property}`);
            return value.apply(target, args);
          };
        }
        return value;
      },
    });

  const proxy = new Proxy(client, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      if (typeof property === "string" && typeof value === "object" && value !== null) {
        return wrapService(value, property);
      }
      return value;
    },
  });

  return { client: proxy, recorded };
}

describe("read-only reachability", () => {
  it("touches only allowlisted SDK methods across every operation", async () => {
    const fake = createFakeSageClient();
    const { client, recorded } = createRecordingProxy(fake.client);

    await getCompanyProfile(client);
    await listAccounts(client, { top: 10, skip: 0 });
    await getAccount(client, { id: 10 });
    await listCustomers(client, { top: 10, skip: 0, active: true });
    await getCustomer(client, { id: 20 });
    await listSuppliers(client, { top: 10, skip: 0, active: false });
    await getSupplier(client, { id: 30 });
    await listInvoices(client, { top: 10, skip: 0 });
    await getInvoice(client, { id: 40 });
    await getProfitAndLoss(client, { fromDate: "2026-01-01", toDate: "2026-03-31" });
    await readTaxConfiguration(client);
    await readChartOfAccounts(client);
    await readCurrencies(client);
    await readFinancialYears(client);

    expect(recorded.length).toBeGreaterThanOrEqual(14);
    const unique = [...new Set(recorded)];
    for (const path of unique) {
      expect(READ_ALLOWLIST.has(path), `unexpected SDK call: ${path}`).toBe(true);
    }
    // Sanity: the proxy really observed the whole surface.
    expect(unique.sort()).toEqual([...READ_ALLOWLIST].sort());
  });

  it("never records a method whose name implies a mutation", async () => {
    const fake = createFakeSageClient();
    const { client, recorded } = createRecordingProxy(fake.client);

    await getCompanyProfile(client);
    await listAccounts(client, { top: 1, skip: 0 });
    await getAccount(client, { id: 1 });
    await listCustomers(client, { top: 1, skip: 0 });
    await getCustomer(client, { id: 1 });
    await listSuppliers(client, { top: 1, skip: 0 });
    await getSupplier(client, { id: 1 });
    await listInvoices(client, { top: 1, skip: 0 });
    await getInvoice(client, { id: 1 });
    await getProfitAndLoss(client, { fromDate: "2026-01-01", toDate: "2026-12-31" });
    await readTaxConfiguration(client);
    await readCurrencies(client);
    await readFinancialYears(client);

    expect(recorded.length).toBeGreaterThan(0);
    for (const path of recorded) {
      expect(MUTATION_PATTERN.test(path), `mutation-shaped call recorded: ${path}`).toBe(false);
    }
  });

  it("keeps the allowlist free of mutation-shaped names itself", () => {
    for (const path of READ_ALLOWLIST) {
      expect(MUTATION_PATTERN.test(path), `allowlist entry looks like a mutation: ${path}`).toBe(
        false,
      );
    }
    expect(READ_ALLOWLIST.size).toBe(13);
  });
});
