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
  SageOneClient,
  SagePage,
  Supplier,
  TaxInvoice,
  TaxType,
} from "@bytemoney/sage-one-accounting-api";

/**
 * Narrow, read-only slice of the Sage SDK the MCP capability layer may call.
 *
 * Deliberately structural and small: it exposes only the service methods
 * registered as tools/resources. Mutation services (receipts, payments,
 * journals, bank transactions, documents, account/customer/supplier
 * `save`/`delete`, trial-balance export, …) are *not* part of this
 * interface, so capability code cannot reach them even accidentally —
 * enforced by `tests/integration/read-only-reachability.test.ts` against a
 * recording proxy of the real interface.
 *
 * Method shapes mirror the SDK exactly (`RequestOptions`-based lists,
 * `profitAndLoss.get(request)` for the report POST), so the real
 * `SageOneClient` satisfies this interface structurally (verified by a
 * compile-time assertion in `tests/unit/types.test.ts` and at every
 * `createSageMcpServer({ client })` call site).
 *
 * `config` exposes only the resolved `companyId` at type level: the
 * capability guard reads it as the server-side **company binding** to
 * compare against the trusted security context (M009-S03). Credential
 * fields on the concrete `ResolvedSageOneConfig` are not part of this
 * interface and must never be read or logged by capability code.
 *
 * @public
 */
export interface SageReadOnlyClient {
  /** Resolved client configuration (only `companyId` is used, for binding). */
  readonly config: { readonly companyId: number | undefined };
  /** `GET /Company/Current` — current company profile. */
  readonly company: {
    current(options?: RequestOptions): Promise<Company>;
  };
  /** `GET /Account/Get` and `GET /Account/Get/{id}` — nominal/bank accounts. */
  readonly accounts: {
    list(options?: RequestOptions): Promise<SagePage<Account>>;
    get(id: number, options?: RequestOptions): Promise<Account>;
  };
  /** `GET /Customer/Get` and `GET /Customer/Get/{id}` — customer contacts. */
  readonly customers: {
    list(options?: CustomerListOptions): Promise<SagePage<Customer>>;
    get(id: number, options?: RequestOptions): Promise<Customer>;
  };
  /** `GET /Supplier/Get` and `GET /Supplier/Get/{id}` — supplier contacts. */
  readonly suppliers: {
    list(options?: RequestOptions): Promise<SagePage<Supplier>>;
    get(id: number, options?: RequestOptions): Promise<Supplier>;
  };
  /** `GET /TaxInvoice/Get` and `GET /TaxInvoice/Get/{id}` — invoices (read-only surface; no document mutations). */
  readonly invoices: {
    list(
      options?: RequestOptions & {
        readonly includeDetail?: boolean | undefined;
        readonly includeCustomerDetails?: boolean | undefined;
      },
    ): Promise<SagePage<TaxInvoice>>;
    get(id: number | string, options?: RequestOptions): Promise<TaxInvoice>;
  };
  /** `POST /ProfitAndLoss/Get` — profit and loss report (a report-read POST, not a mutation). */
  readonly profitAndLoss: {
    get(
      input: ProfitAndLossStatementRequestModel,
      options?: RequestOptions,
    ): Promise<ProfitAndLossReportingLevel[]>;
  };
  /** `GET /FinancialYear/Get` — financial years. */
  readonly financialYears: {
    list(options?: RequestOptions): Promise<SagePage<FinancialYear>>;
  };
  /** `GET /Currency/Get` — currencies. */
  readonly currencies: {
    list(options?: RequestOptions): Promise<SagePage<CurrencyResponse>>;
  };
  /** `GET /TaxType/Get` — tax types. */
  readonly taxTypes: {
    list(options?: RequestOptions): Promise<SagePage<TaxType>>;
  };
}

/**
 * Compile-time proof that the real SDK client satisfies
 * {@link SageReadOnlyClient}.
 *
 * Assignability check only — never executed at runtime.
 *
 * @internal
 */
export type AssertClientSatisfiesReadOnly = SageOneClient extends SageReadOnlyClient ? true : never;
