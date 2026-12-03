import { z } from "zod";

/**
 * Projection of a tax type (`TaxTypesService.list()` rows) for the
 * `sage-one://company/tax-configuration` resource.
 *
 * Field names and types mirror the SDK's `TaxTypeSchema`. Unknown wire
 * fields stripped; nulls preserved.
 *
 * @public
 */
export const TaxTypeSchema = z
  .object({
    ID: z.number().int().optional(),
    Name: z.string().optional(),
    Percentage: z.number().optional(),
    IsDefault: z.boolean().optional(),
    IsManualTax: z.boolean().optional(),
    Active: z.boolean().optional(),
    HasActivity: z.boolean().optional(),
    TaxTypeDefaultUID: z.string().nullable().optional(),
    CompanyId: z.number().int().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Company tax type (projection).");

/** Output type for {@link TaxTypeSchema}. @public */
export type TaxType = z.infer<typeof TaxTypeSchema>;
