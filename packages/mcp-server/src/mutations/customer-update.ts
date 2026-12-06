/**
 * The `customers.update` operation definition (M009-S04, task 1).
 *
 * Updates one existing customer's identity/contact/address fields via
 * `POST /Customer/Save` (SDK `CustomersService.save`, fixture
 * `contracts/fixtures/Customer/POST-Customer-Save.json`, help page
 * https://accounting.sageone.co.za/api/2.0.0/Help/Api/POST-Customer-Save
 * accessed 2026-12-04 — evidence level: **fixture-verified**, live
 * verification pending WP008.4).
 *
 * Why this and not the pre-registered names: see
 * `docs/mcp/mutations.md` ("Selection and exclusions") — create-on-
 * absent-ID and invoice "draft" semantics are undocumented in the Sage
 * help pages, and invoice submission is out of scope by default.
 */

import { toMcpErrorPayload } from "../errors/sage-error.js";
import { CapabilityInputError } from "../errors/input-error.js";
import {
  CustomerStateSchema,
  CustomerUpdateInputSchema,
  type CustomerState,
  type CustomerUpdateInput,
} from "../schemas/customers.js";
import type { OperationPreview } from "../schemas/mutations.js";
import type { SageReadOnlyClient } from "../capabilities/client.js";
import type { OperationDefinition, VerificationOutcome } from "./definition.js";

/**
 * Stable field order used for previews and verification comparisons —
 * the order the operator reads, never re-sorted per call (deterministic
 * tests, stable previews).
 */
const UPDATE_FIELD_ORDER = [
  "Name",
  "ContactName",
  "Telephone",
  "Fax",
  "Mobile",
  "Email",
  "WebAddress",
  "Active",
  "PostalAddress01",
  "PostalAddress02",
  "PostalAddress03",
  "PostalAddress04",
  "PostalAddress05",
  "DeliveryAddress01",
  "DeliveryAddress02",
  "DeliveryAddress03",
  "DeliveryAddress04",
  "DeliveryAddress05",
] as const;

/** Standing caveats shown with every customer-update preview. */
const PREVIEW_NOTES: readonly string[] = [
  "Values are sent to Sage verbatim — never rounded, defaulted or reformatted.",
  "Fields not listed above are left unchanged.",
  "Out of scope for this capability: balances, credit limits, tax fields and system fields (docs/mcp/mutations.md).",
  "Committing requires the write scope and sends exactly this payload once — no automatic retry.",
];

/**
 * The `customers.update` definition.
 *
 * @public
 */
export const CUSTOMER_UPDATE_DEFINITION: OperationDefinition<CustomerUpdateInput> = {
  operationType: "customers.update",
  prepareTool: "customers.prepare_update",
  commitTool: "customers.commit_update",

  parsePayload(raw: unknown): CustomerUpdateInput {
    const result = CustomerUpdateInputSchema.safeParse(raw);
    if (!result.success) {
      const paths = result.error.issues
        .map((issue) => (issue.path.length > 0 ? issue.path.join(".") : "(root)"))
        .join(", ");
      throw new CapabilityInputError(`Invalid customer update payload: ${paths}`);
    }
    const changed = UPDATE_FIELD_ORDER.some((name) => Object.hasOwn(result.data, name));
    if (!changed) {
      throw new CapabilityInputError(
        "Customer update requires at least one field to change (ID alone is not a valid update).",
      );
    }
    return result.data;
  },

  buildWirePayload(payload: CustomerUpdateInput) {
    // Identity mapping: the payload already carries Sage's wire field
    // names (PascalCase) and Zod has already validated it against a pick
    // of the SDK's own request schema. No transformation, ever.
    return payload;
  },

  async loadCurrent(client: SageReadOnlyClient, payload: CustomerUpdateInput) {
    return CustomerStateSchema.parse(await client.customers.get(payload.ID));
  },

  buildPreview(payload: CustomerUpdateInput, current: CustomerState): OperationPreview {
    const names = UPDATE_FIELD_ORDER.filter((name) => Object.hasOwn(payload, name));
    return {
      summary: `Update customer #${payload.ID}: ${names.join(", ")} (${names.length} field${
        names.length === 1 ? "" : "s"
      })`,
      target: { resource: "Customer", id: payload.ID },
      fields: names.map((name) => ({
        name,
        from: current[name] ?? null,
        to: payload[name],
      })),
      notes: [...PREVIEW_NOTES],
    };
  },

  async verify(
    client: SageReadOnlyClient,
    payload: CustomerUpdateInput,
    targetId: number,
  ): Promise<VerificationOutcome> {
    const names = UPDATE_FIELD_ORDER.filter((name) => Object.hasOwn(payload, name));
    let state: CustomerState;
    try {
      state = CustomerStateSchema.parse(await client.customers.get(targetId));
    } catch (cause) {
      // A definitive not-found contradicts the confirmed write; every
      // other read failure leaves the outcome inconclusive (never a
      // reason to retry the mutation).
      const { code } = toMcpErrorPayload(cause, { operation: "customers.get" });
      return {
        outcome: code === "NOT_FOUND" ? "contradicted" : "inconclusive",
        checkedFields: names.length,
      };
    }
    if (state.ID !== undefined && state.ID !== targetId) {
      return { outcome: "inconclusive", checkedFields: names.length };
    }
    const matches = names.every((name) => state[name] === payload[name]);
    return {
      outcome: matches ? "verified" : "diverged",
      checkedFields: names.length,
      state,
    };
  },
};
