import { z } from "zod";

import { CustomerSaveRequestSchema } from "@bytemoney/sage-one-accounting-api";

import { paginationInputShape } from "./common.js";

/**
 * Projection of a customer (`CustomersService.list()` / `get()` rows).
 *
 * Field names and types mirror the SDK's `CustomerSchema` exactly (`ID`,
 * `TaxReference`, `ContactName`, `WebAddress`, …). Unknown wire fields
 * (nested category/price-list objects, delivery addresses, …) are
 * stripped; nulls preserved.
 *
 * @public
 */
export const CustomerSchema = z
  .object({
    ID: z.number().int().optional(),
    Name: z.string(),
    TaxReference: z.string().optional(),
    ContactName: z.string().optional(),
    Telephone: z.string().optional(),
    Mobile: z.string().optional(),
    Email: z.string().optional(),
    WebAddress: z.string().optional(),
    Active: z.boolean().optional(),
    Balance: z.number().optional(),
    CreditLimit: z.number().optional(),
    CurrencyId: z.number().int().nullable().optional(),
    CurrencySymbol: z.string().optional(),
    CityId: z.number().int().nullable().optional(),
    HasActivity: z.boolean().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Customer contact (projection).");

/**
 * List input for `customers.list` (strict: unknown fields are rejected).
 *
 * `active` maps to exact-match OData `Active eq true|false` (the only
 * server-side filter Sage accepts for this resource; see capabilities.md).
 *
 * @public
 */
export const CustomersListInputSchema = z
  .object({
    ...paginationInputShape,
    active: z
      .boolean()
      .optional()
      .describe("Only customers matching Active eq true|false (server-side exact match)."),
  })
  .strict()
  .describe("List customers with optional Active filter and pagination.");

/** Output type for {@link CustomerSchema}. @public */
export type Customer = z.infer<typeof CustomerSchema>;
/** Input type for {@link CustomersListInputSchema}. @public */
export type CustomersListInput = z.infer<typeof CustomersListInputSchema>;

/**
 * Input for `customers.prepare_update` (M009-S04).
 *
 * A **curated subset of the SDK's own `CustomerSaveRequestSchema`** —
 * picked straight from it, so field names and types are identical to the
 * wire contract by construction (a compile-time assertion in
 * `tests/unit/mutation-schemas.test.ts` keeps the pick a subset of
 * `CustomerSaveRequest`).
 *
 * Scope decisions (`docs/mcp/mutations.md`, "Field scope"):
 *
 * - `ID` is **required** (positive): this capability only updates an
 *   existing customer; create-on-absent-ID is undocumented Sage
 *   behaviour and deliberately not exposed.
 * - Identity/contact/address fields only. Monetary fields (`CreditLimit`,
 *   discounts), tax fields (`TaxReference`, `DefaultTaxTypeId`,
 *   `SubjectToDRCVat`), system/read-only fields (`Balance`, `Created`,
 *   `Modified`, `HasActivity`, …) and every other `Customer/Save` field
 *   are out of scope for the first mutation set.
 * - The schema is strict: unknown fields (including any attempt to smuggle
 *   `scopes`, `companyId` or `confirm` arguments) fail input validation
 *   before a handler runs.
 *
 * Field names are Sage's PascalCase wire names on purpose — the payload
 * is sent verbatim, with no camelCase conversion that could silently
 * alter a value.
 *
 * @public
 */
export const CustomerUpdateInputSchema = CustomerSaveRequestSchema.pick({
  ID: true,
  Name: true,
  ContactName: true,
  Telephone: true,
  Fax: true,
  Mobile: true,
  Email: true,
  WebAddress: true,
  Active: true,
  PostalAddress01: true,
  PostalAddress02: true,
  PostalAddress03: true,
  PostalAddress04: true,
  PostalAddress05: true,
  DeliveryAddress01: true,
  DeliveryAddress02: true,
  DeliveryAddress03: true,
  DeliveryAddress04: true,
  DeliveryAddress05: true,
})
  .extend({
    ID: z
      .number()
      .int()
      .positive()
      .describe("Id of the existing customer to update (required; this tool never creates)."),
  })
  .strict()
  .describe("Customer update payload (Sage wire field names; strict — unknown fields rejected).");

/** Input type for {@link CustomerUpdateInputSchema}. @public */
export type CustomerUpdateInput = z.infer<typeof CustomerUpdateInputSchema>;

/**
 * Allowlist projection of a customer as the mutation workflow sees it:
 * the read projection plus the address/fax fields the update capability
 * compares during preview and post-commit verification.
 *
 * Non-strict (default strip): unknown upstream fields are dropped; only
 * these fields participate in `from`/`to` comparison.
 *
 * @public
 */
export const CustomerStateSchema = CustomerSchema.extend({
  Fax: z.string().optional(),
  PostalAddress01: z.string().optional(),
  PostalAddress02: z.string().optional(),
  PostalAddress03: z.string().optional(),
  PostalAddress04: z.string().optional(),
  PostalAddress05: z.string().optional(),
  DeliveryAddress01: z.string().optional(),
  DeliveryAddress02: z.string().optional(),
  DeliveryAddress03: z.string().optional(),
  DeliveryAddress04: z.string().optional(),
  DeliveryAddress05: z.string().optional(),
}).describe("Customer state used for mutation preview and verification (projection).");

/** Type for {@link CustomerStateSchema}. @public */
export type CustomerState = z.infer<typeof CustomerStateSchema>;
