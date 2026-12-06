import { z } from "zod";

/**
 * Projection of a currency (`CurrencyService.list()` rows) for the
 * `sage-one://accounting/currencies` resource.
 *
 * Field names and types mirror the SDK's `CurrencyResponseSchema`. All
 * fields are nullable on the wire; nulls preserved.
 *
 * @public
 */
export const CurrencySchema = z
  .object({
    ID: z.number().int().nullable().optional(),
    Code: z.string().nullable().optional(),
    Description: z.string().nullable().optional(),
    Symbol: z.string().nullable().optional(),
  })
  .describe("Company currency (projection).");

/** Output type for {@link CurrencySchema}. @public */
export type Currency = z.infer<typeof CurrencySchema>;
