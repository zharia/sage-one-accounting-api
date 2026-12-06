import { z } from "zod";

import { paginationInputShape } from "./common.js";

/**
 * Projection of a supplier (`SuppliersService.list()` / `get()` rows).
 *
 * Field names and types mirror the SDK's `SupplierSchema` exactly (`ID`,
 * `TaxReference`, `ContactName`, `WebAddress`, …). Unknown wire fields are
 * stripped; nulls preserved.
 *
 * @public
 */
export const SupplierSchema = z
  .object({
    ID: z.number().int().optional(),
    Name: z.string().optional(),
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
    HasActivity: z.boolean().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Supplier contact (projection).");

/**
 * List input for `suppliers.list` (strict: unknown fields are rejected).
 *
 * `active` maps to exact-match OData `Active eq true|false` (the only
 * server-side filter Sage accepts for this resource; see capabilities.md).
 *
 * @public
 */
export const SuppliersListInputSchema = z
  .object({
    ...paginationInputShape,
    active: z
      .boolean()
      .optional()
      .describe("Only suppliers matching Active eq true|false (server-side exact match)."),
  })
  .strict()
  .describe("List suppliers with optional Active filter and pagination.");

/** Output type for {@link SupplierSchema}. @public */
export type Supplier = z.infer<typeof SupplierSchema>;
/** Input type for {@link SuppliersListInputSchema}. @public */
export type SuppliersListInput = z.infer<typeof SuppliersListInputSchema>;
