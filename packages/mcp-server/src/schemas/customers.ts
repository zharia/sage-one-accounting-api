import { z } from "zod";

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
