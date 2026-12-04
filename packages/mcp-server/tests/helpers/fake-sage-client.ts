/**
 * Deterministic in-process fake of the read-only Sage client (M009-S02).
 *
 * Implements {@link SageReadOnlyClient} with canned, wire-shaped responses
 * (field names mirror the SDK schemas: `ID`, `Total`, `Tax`, …) and records
 * every call so tests can assert exactly which SDK methods — and which
 * OData parameters — the capability layer issues. Faults can be injected
 * per method to exercise the error mapping.
 *
 * Offline by construction: no network, no credentials, no sleeps.
 */
import type {
  Account,
  Company,
  Customer,
  CurrencyResponse,
  CustomerListOptions,
  FinancialYear,
  ProfitAndLossReportingLevel,
  ProfitAndLossStatementRequestModel,
  RequestOptions,
  SagePage,
  Supplier,
  TaxInvoice,
  TaxType,
} from "@bytemoney/sage-one-accounting-api";

import type { SageReadOnlyClient } from "../../src/capabilities/client.js";
import type { SageMutationClient } from "../../src/mutations/client.js";

/** One recorded SDK call: dotted `service.method` key plus its arguments. */
export interface RecordedCall {
  readonly key: string;
  readonly args: readonly unknown[];
}

/** Test handle on the fake: the client plus call recording and fault injection. */
export interface FakeSageClient {
  readonly client: SageReadOnlyClient;
  /** Mutation slice (`customers.save`) sharing the same call recording. */
  readonly mutations: SageMutationClient;
  readonly calls: readonly RecordedCall[];
  /** Make subsequent calls to `key` reject with `error`. */
  fail(key: string, error: Error): void;
  /** Remove an injected fault from `key` (lets verification reads recover). */
  clearFault(key: string): void;
  /** Override the canned response for `key`. */
  respondWith(key: string, value: unknown): void;
  /** Recorded call arguments for `key` (last call wins); undefined when never called. */
  argsOf(key: string): readonly unknown[] | undefined;
}

/** Options for {@link createFakeSageClient}. */
export interface FakeSageClientOptions {
  /** Company id reported by `client.config.companyId` (default 1). */
  readonly companyId?: number | undefined;
}

/** Builds a Sage paged envelope around `results`. */
export function sagePage<T>(results: readonly T[], totalResults = results.length): SagePage<T> {
  return { TotalResults: totalResults, ReturnedResults: results.length, Results: results };
}

/** A company profile including one unknown field to prove projection stripping. */
const DEFAULT_COMPANY = {
  ID: 1,
  Name: "Acme Stores (Pty) Ltd",
  CurrencySymbol: "R",
  CurrencyDecimalDigits: 2,
  Country: "South Africa",
  Status: 1,
  BogusWireField: "must be stripped",
} as unknown as Company;

const DEFAULT_ACCOUNT = {
  ID: 10,
  Name: "Sales",
  Active: true,
  Balance: 123.45,
  Description: "Trade income",
  BogusWireField: "must be stripped",
};

const DEFAULT_CUSTOMER = {
  ID: 20,
  Name: "Contoso (Pty) Ltd",
  TaxReference: "4123456789",
  Active: true,
  Balance: 0,
  BogusWireField: "must be stripped",
};

const DEFAULT_SUPPLIER = {
  ID: 30,
  Name: "Fabrikam Suppliers",
  Active: false,
  Balance: 55.5,
  BogusWireField: "must be stripped",
};

const DEFAULT_INVOICE_HEADER = {
  ID: 40,
  DocumentNumber: "INV-0001",
  Date: "2026-01-15",
  DueDate: "2026-02-15",
  Reference: "PO-77",
  Status: "Open",
  CustomerId: 20,
  CustomerName: "Contoso (Pty) Ltd",
  Exclusive: 100,
  Tax: 15,
  Total: 115,
  AmountDue: 115,
  Paid: false,
  BogusWireField: "must be stripped",
};

const DEFAULT_INVOICE_LINE = {
  ID: 1,
  SelectionId: 5,
  Description: "Widget",
  Quantity: 2,
  UnitPriceExclusive: 50,
  Exclusive: 100,
  Tax: 15,
  Total: 115,
};

const DEFAULT_FINANCIAL_YEAR = {
  ID: 1,
  YearStart: "2026-01-01",
  YearEnd: "2026-12-31",
  IsCurrentYear: true,
};

const DEFAULT_CURRENCY = { ID: 1, Code: "ZAR", Description: "South African Rand", Symbol: "R" };

const DEFAULT_TAX_TYPE = {
  ID: 1,
  Name: "Standard Rate",
  Percentage: 15,
  IsDefault: true,
  Active: true,
};

const DEFAULT_PL_ROW = {
  ID: 1,
  Description: "Revenue",
  Category: "Income",
  Total: [100, 100],
  Children: [] as unknown[],
};

function defaults(): Record<string, unknown> {
  return {
    "company.current": DEFAULT_COMPANY,
    "accounts.list": sagePage([DEFAULT_ACCOUNT]),
    "accounts.get": DEFAULT_ACCOUNT,
    "customers.list": sagePage([DEFAULT_CUSTOMER]),
    "customers.get": DEFAULT_CUSTOMER,
    "customers.save": DEFAULT_CUSTOMER,
    "suppliers.list": sagePage([DEFAULT_SUPPLIER]),
    "suppliers.get": DEFAULT_SUPPLIER,
    "invoices.list": sagePage([DEFAULT_INVOICE_HEADER]),
    "invoices.get": { ...DEFAULT_INVOICE_HEADER, Lines: [DEFAULT_INVOICE_LINE] },
    "profitAndLoss.get": [DEFAULT_PL_ROW],
    "financialYears.list": sagePage([DEFAULT_FINANCIAL_YEAR]),
    "currencies.list": sagePage([DEFAULT_CURRENCY]),
    "taxTypes.list": sagePage([DEFAULT_TAX_TYPE]),
  };
}

/**
 * Creates a fake read-only client with canned responses for every method
 * the capability registry may call.
 *
 * @param initial - Optional response overrides keyed by `service.method`.
 * @param options - Company binding reported through `client.config`.
 * @returns The client plus recording/fault-injection controls.
 */
export function createFakeSageClient(
  initial: Record<string, unknown> = {},
  options: FakeSageClientOptions = {},
): FakeSageClient {
  const calls: RecordedCall[] = [];
  const faults = new Map<string, Error>();
  const overrides = new Map<string, unknown>(Object.entries(initial));
  const canned = defaults();

  const invoke = <T>(key: string, args: readonly unknown[]): T => {
    calls.push({ key, args });
    const fault = faults.get(key);
    if (fault !== undefined) throw fault;
    if (overrides.has(key)) return overrides.get(key) as T;
    if (Object.prototype.hasOwnProperty.call(canned, key)) return canned[key] as T;
    throw new Error(`fake Sage client: no canned response for "${key}"`);
  };

  const client: SageReadOnlyClient = {
    config: { companyId: options.companyId ?? 1 },
    company: {
      current: async (options?: RequestOptions) => invoke<Company>("company.current", [options]),
    },
    accounts: {
      list: async (options?: RequestOptions) =>
        invoke<SagePage<Account>>("accounts.list", [options]),
      get: async (id: number, options?: RequestOptions) =>
        invoke<Account>("accounts.get", [id, options]),
    },
    customers: {
      list: async (options?: CustomerListOptions) =>
        invoke<SagePage<Customer>>("customers.list", [options]),
      get: async (id: number, options?: RequestOptions) =>
        invoke<Customer>("customers.get", [id, options]),
    },
    suppliers: {
      list: async (options?: RequestOptions) =>
        invoke<SagePage<Supplier>>("suppliers.list", [options]),
      get: async (id: number, options?: RequestOptions) =>
        invoke<Supplier>("suppliers.get", [id, options]),
    },
    invoices: {
      list: async (
        options?: RequestOptions & {
          readonly includeDetail?: boolean | undefined;
          readonly includeCustomerDetails?: boolean | undefined;
        },
      ) => invoke<SagePage<TaxInvoice>>("invoices.list", [options]),
      get: async (id: number | string, options?: RequestOptions) =>
        invoke<TaxInvoice>("invoices.get", [id, options]),
    },
    profitAndLoss: {
      get: async (input: ProfitAndLossStatementRequestModel, options?: RequestOptions) =>
        invoke<ProfitAndLossReportingLevel[]>("profitAndLoss.get", [input, options]),
    },
    financialYears: {
      list: async (options?: RequestOptions) =>
        invoke<SagePage<FinancialYear>>("financialYears.list", [options]),
    },
    currencies: {
      list: async (options?: RequestOptions) =>
        invoke<SagePage<CurrencyResponse>>("currencies.list", [options]),
    },
    taxTypes: {
      list: async (options?: RequestOptions) =>
        invoke<SagePage<TaxType>>("taxTypes.list", [options]),
    },
  };

  const mutations: SageMutationClient = {
    customers: {
      save: async (
        input: Parameters<SageMutationClient["customers"]["save"]>[0],
        options?: Parameters<SageMutationClient["customers"]["save"]>[1],
      ) => invoke<Customer>("customers.save", [input, options]),
    },
  };

  return {
    client,
    mutations,
    calls,
    fail: (key, error) => {
      faults.set(key, error);
    },
    clearFault: (key) => {
      faults.delete(key);
    },
    respondWith: (key, value) => {
      overrides.set(key, value);
    },
    argsOf: (key) => calls.filter((call) => call.key === key).at(-1)?.args,
  };
}
