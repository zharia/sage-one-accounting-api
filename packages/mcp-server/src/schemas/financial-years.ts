import { z } from "zod";

/**
 * Projection of a financial year (`FinancialYearService.list()` rows) for
 * the `sage-one://accounting/financial-years` resource.
 *
 * Field names and types mirror the SDK's `FinancialYearSchema`. Sage
 * exposes financial *years* only — there is no `FinancialPeriod` endpoint
 * (documented in `docs/mcp/capabilities.md`); `YearStart`/`YearEnd` are
 * wire-format date strings, preserved verbatim.
 *
 * @public
 */
export const FinancialYearSchema = z
  .object({
    ID: z.number().int().optional(),
    YearStart: z.string().optional(),
    YearEnd: z.string().optional(),
    IsCurrentYear: z.boolean().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Financial year (projection; dates verbatim from the wire).");

/** Output type for {@link FinancialYearSchema}. @public */
export type FinancialYear = z.infer<typeof FinancialYearSchema>;
