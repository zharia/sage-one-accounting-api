import { z } from "zod";

import { paginationInputShape } from "./common.js";

/**
 * Projection of an account (`AccountsService.list()` / `get()` rows).
 *
 * Field names and types mirror the SDK's `AccountSchema` exactly (`ID`,
 * not `Id`). Allowlist of display-relevant scalar fields; unknown wire
 * fields (nested `Category`, `DefaultTaxType`, timestamps beyond
 * `Created`/`Modified`) are stripped; nulls preserved.
 *
 * @public
 */
export const AccountSchema = z
  .object({
    ID: z.number().int().optional(),
    Name: z.string().optional(),
    Active: z.boolean().optional(),
    Balance: z.number().optional(),
    Description: z.string().optional(),
    ReportingGroupId: z.number().int().nullable().optional(),
    UnallocatedAccount: z.boolean().optional(),
    IsTaxLocked: z.boolean().optional(),
    AccountType: z.number().int().optional(),
    HasActivity: z.boolean().optional(),
    DefaultTaxTypeId: z.number().int().nullable().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Nominal/bank account (projection).");

/**
 * List input for `accounts.list` (strict: unknown fields are rejected).
 *
 * `active` is the only server-side filter: it maps to an exact-match OData
 * `Active eq true|false` term (Sage rejects string `$filter`/`$orderby`
 * comparisons). Unfiltered listing is the fallback; see
 * `docs/mcp/capabilities.md` for limitations.
 *
 * @public
 */
export const AccountsListInputSchema = z
  .object({
    ...paginationInputShape,
    active: z
      .boolean()
      .optional()
      .describe("Only accounts matching Active eq true|false (server-side exact match)."),
  })
  .strict()
  .describe("List accounts with optional Active filter and pagination.");

/** Output type for {@link AccountSchema}. @public */
export type Account = z.infer<typeof AccountSchema>;
/** Input type for {@link AccountsListInputSchema}. @public */
export type AccountsListInput = z.infer<typeof AccountsListInputSchema>;
