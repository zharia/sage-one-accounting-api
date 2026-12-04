/**
 * Unit tests: mutation client slice (M009-S04).
 *
 * Proves the real SDK client satisfies the narrow
 * {@link SageMutationClient} interface (compile-time assertion executed
 * as a value) and that no read-only-only or wider surface is required —
 * the commit path can reach exactly `customers.save` and nothing else.
 * Offline; no network; no secrets.
 */
import { describe, expect, it } from "vitest";
import type { SageOneClient } from "@bytemoney/sage-one-accounting-api";

import type {
  AssertClientSatisfiesMutation,
  SageMutationClient,
} from "../../src/mutations/client.js";
import { createFakeSageClient } from "../helpers/fake-sage-client.js";

describe("SageMutationClient", () => {
  it("is satisfied by the real SageOneClient (compile-time proof)", () => {
    // `AssertClientSatisfiesMutation` is `true` only when
    // `SageOneClient extends SageMutationClient`; it is `never`
    // otherwise, so this assignment fails the build on regression.
    const proof: AssertClientSatisfiesMutation = true;
    expect(proof).toBe(true);
    const client: SageOneClient = {} as SageOneClient;
    const slice: SageMutationClient = client;
    expect(slice).toBeDefined();
  });

  it("is satisfied by the fake's mutation handle with shared call recording", async () => {
    const fake = createFakeSageClient();
    const mutations: SageMutationClient = fake.mutations;

    const saved = await mutations.customers.save({ ID: 20, Name: "Renamed" });
    expect(saved.ID).toBe(20);
    expect(fake.calls.map((call) => call.key)).toEqual(["customers.save"]);
    expect(fake.argsOf("customers.save")?.[0]).toEqual({ ID: 20, Name: "Renamed" });
  });
});
