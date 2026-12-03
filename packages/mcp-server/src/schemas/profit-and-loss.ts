import { z } from "zod";

/**
 * Request input for `reports.profit_and_loss` (strict: unknown fields are
 * rejected before any upstream request).
 *
 * Maps to the Sage request model `ProfitAndLossStatementRequestModel`
 * field-for-field (`fromDate` → `FromDate`, `budgetId` → `BudgetId`, …).
 * `fromDate`/`toDate` are required here (a report always needs a period)
 * even though the wire model marks them optional.
 *
 * @public
 */
export const ProfitAndLossInputSchema = z
  .object({
    fromDate: z.string().describe("Period start date in Sage wire format (e.g. 2026-01-01)."),
    toDate: z.string().describe("Period end date in Sage wire format (e.g. 2026-03-31)."),
    usePurchases: z
      .boolean()
      .optional()
      .describe("Include purchases basis rows (wire UsePurchases; omitted when absent)."),
    displayReportingGroupDetail: z
      .boolean()
      .optional()
      .describe("Include reporting-group detail rows (wire DisplayReportingGroupDetail)."),
    comparative: z
      .boolean()
      .optional()
      .describe("Include comparative columns (wire Comparative; omitted when absent)."),
    budgetId: z
      .number()
      .int()
      .nullable()
      .optional()
      .describe("Budget id to report against (wire BudgetId; omitted when absent)."),
    showVariance: z
      .boolean()
      .optional()
      .describe("Include variance columns (wire ShowVariance; omitted when absent)."),
  })
  .strict()
  .describe(
    "Profit and loss report period and display options (Sage ProfitAndLossStatementRequestModel).",
  );

/**
 * Scalar level fields of one profit-and-loss row (wire
 * `ProfitAndLossReportingLevel` minus `Children`), mirrored field-for-field
 * from the SDK response schema. Amounts preserved verbatim.
 */
const ProfitAndLossRowCoreSchema = z.object({
  ID: z.number().int().nullable().optional(),
  Description: z.string().nullable().optional(),
  Category: z.string().nullable().optional(),
  CategoryId: z.number().int().nullable().optional(),
  AccountTypeId: z.number().int().nullable().optional(),
  ReportingLevelType: z.number().int().nullable().optional(),
  AccountCategoryId: z.number().int().nullable().optional(),
  AccountCategoryOrder: z.number().int().nullable().optional(),
  AccountNumber: z.string().nullable().optional(),
  ItemReportingGroupTypeId: z.number().int().nullable().optional(),
  Variance: z.number().int().nullable().optional(),
  Total: z.array(z.number().nullable()).optional(),
});

/**
 * One projected profit-and-loss row: the scalar allowlist above plus
 * recursively projected `Children`. Non-object children are dropped by
 * {@link projectProfitAndLossRows} and counted in `omittedChildren`.
 *
 * @public
 */
export interface ProfitAndLossRow extends z.infer<typeof ProfitAndLossRowCoreSchema> {
  Children?: ProfitAndLossRow[] | undefined;
}

/**
 * Recursive row schema (output contract for `reports.profit_and_loss`
 * rows). Kept structurally identical to the projection produced by
 * {@link projectProfitAndLossRows} — a unit test asserts round-tripping.
 *
 * @public
 */
export const ProfitAndLossRowSchema: z.ZodType<ProfitAndLossRow> = z.lazy(() =>
  z
    .object({
      ...ProfitAndLossRowCoreSchema.shape,
      Children: z.array(ProfitAndLossRowSchema).optional(),
    })
    .describe("Profit and loss row (projection)."),
);

/**
 * Projects raw report rows into the allowlisted recursive shape.
 *
 * Every row is parsed with the core schema (unknown fields stripped, wrong
 * types rejected). Nested `Children` entries are projected recursively;
 * entries that are not objects are dropped and counted so nothing is
 * discarded silently.
 *
 * @param values - Raw rows from `ProfitAndLossService.get()`.
 * @returns Projected rows plus the number of dropped non-object children.
 * @throws {z.ZodError} When a row does not match the expected wire shape
 * (mapped to an upstream error by the handler layer).
 * @public
 */
export function projectProfitAndLossRows(values: readonly unknown[]): ProfitAndLossOutput {
  const counter = { omittedChildren: 0 };
  const rows = values.map((value) => projectRow(value, counter));
  return { rows, omittedChildren: counter.omittedChildren };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function projectRow(value: unknown, counter: { omittedChildren: number }): ProfitAndLossRow {
  const base = ProfitAndLossRowCoreSchema.parse(value);
  if (!isRecord(value)) {
    return base;
  }
  const rawChildren = value["Children"];
  if (rawChildren === undefined) {
    return base;
  }
  if (!Array.isArray(rawChildren)) {
    counter.omittedChildren += 1;
    return base;
  }
  const projected: ProfitAndLossRow[] = [];
  for (const child of rawChildren) {
    if (isRecord(child)) {
      projected.push(projectRow(child, counter));
    } else {
      counter.omittedChildren += 1;
    }
  }
  return projected.length > 0 ? { ...base, Children: projected } : base;
}

/**
 * Result wrapper for `reports.profit_and_loss`.
 *
 * `omittedChildren` counts nested `Children` entries dropped because they
 * were not objects (never silently discarded without a trace).
 *
 * @public
 */
export const ProfitAndLossOutputSchema = z
  .object({
    rows: z.array(ProfitAndLossRowSchema),
    omittedChildren: z
      .number()
      .int()
      .min(0)
      .describe("Nested Children entries dropped because they were not objects."),
  })
  .describe("Profit and loss report rows (projection of the Sage report model).");

/** Output type for {@link ProfitAndLossOutputSchema}. @public */
export type ProfitAndLossOutput = z.infer<typeof ProfitAndLossOutputSchema>;
/** Input type for {@link ProfitAndLossInputSchema}. @public */
export type ProfitAndLossInput = z.infer<typeof ProfitAndLossInputSchema>;
