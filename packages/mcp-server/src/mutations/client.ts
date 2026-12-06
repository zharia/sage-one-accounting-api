/**
 * The narrow mutation slice of the Sage SDK (M009-S04).
 *
 * Deliberately minimal and separate from `SageReadOnlyClient`: capability
 * code can reach **exactly one** upstream mutation through this
 * interface — `customers.save` (`POST /Customer/Save`) — and nothing
 * else. Payments, journals, bank transactions, document submission,
 * `delete` and every other mutating SDK method remain unreachable even
 * if a future change widens the read-only interface.
 *
 * The real `SageOneClient` satisfies this structurally (verified by a
 * compile-time assertion in `tests/unit/mutation-client.test.ts`), so
 * `run-stdio.ts` passes the same client as both `client` and
 * `mutations`.
 *
 * Method shapes mirror the SDK exactly (`save(input, options?)`), so no
 * adapter layer sits between the operation record payload and the wire.
 *
 * @public
 */
import type {
  Customer,
  CustomerSaveRequest,
  RequestOptions,
  SageOneClient,
} from "@bytemoney/sage-one-accounting-api";

/**
 * Mutation-capable client slice used by the commit path.
 *
 * @public
 */
export interface SageMutationClient {
  /** `POST /Customer/Save` — saves (creates/updates) one customer. */
  readonly customers: {
    save(input: CustomerSaveRequest, options?: RequestOptions): Promise<Customer>;
  };
}

/**
 * Compile-time proof that the real SDK client satisfies
 * {@link SageMutationClient}.
 *
 * Assignability check only — never executed at runtime.
 *
 * @internal
 */
export type AssertClientSatisfiesMutation = SageOneClient extends SageMutationClient ? true : never;
