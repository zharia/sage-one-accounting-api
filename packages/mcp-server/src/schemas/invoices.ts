import { z } from "zod";

import { paginationInputShape } from "./common.js";

/**
 * Projection of an invoice header (`TaxInvoiceService.list()` / `get()`,
 * exposed as `client.invoices`).
 *
 * Field names and types mirror the SDK's `TaxInvoiceSchema` exactly (`ID`,
 * `Total`, `Tax`, `Exclusive`, `AmountDue` — not invented `NetAmount`
 * aliases). Amounts/dates are preserved exactly as they arrive on the wire
 * — never rounded, parsed into money types, or reformatted (financial/date
 * values stay verbatim). Unknown wire fields stripped; nulls preserved.
 *
 * @public
 */
export const InvoiceSchema = z
  .object({
    ID: z.number().int().optional(),
    DocumentNumber: z.string().optional(),
    Date: z.string(),
    DueDate: z.string(),
    Reference: z.string().optional(),
    Message: z.string().optional(),
    Status: z.string().optional(),
    StatusId: z.number().int().nullable().optional(),
    Paid: z.boolean().optional(),
    Inclusive: z.boolean().optional(),
    Discount: z.number().optional(),
    Exclusive: z.number().optional(),
    Tax: z.number().optional(),
    Rounding: z.number().optional(),
    Total: z.number().optional(),
    AmountDue: z.number().optional(),
    CustomerId: z.number().int(),
    CustomerName: z.string().optional(),
    TaxReference: z.string().optional(),
    Printed: z.boolean().optional(),
    UID: z.string().optional(),
    ExternalReference: z.string().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Invoice header (projection; amounts/dates verbatim from the wire).");

/**
 * Projection of one line of an invoice detail response (mirrors the SDK's
 * `CommercialDocumentLineSchema` scalar fields). Line amounts/dates
 * preserved verbatim; unknown fields (analysis-category ids, tracking
 * codes) stripped; nulls preserved.
 *
 * @public
 */
export const InvoiceLineSchema = z
  .object({
    ID: z.number().int().optional(),
    SelectionId: z.number().int(),
    TaxTypeId: z.number().int().nullable().optional(),
    LineType: z
      .union([z.literal(0), z.literal(1), z.literal(3), z.literal(4), z.literal(5), z.literal(6)])
      .optional(),
    Description: z.string().optional(),
    Quantity: z.number(),
    Unit: z.string().optional(),
    UnitPriceExclusive: z.number().optional(),
    UnitPriceInclusive: z.number().optional(),
    TaxPercentage: z.number().optional(),
    DiscountPercentage: z.number().optional(),
    Exclusive: z.number().optional(),
    Discount: z.number().optional(),
    Tax: z.number().optional(),
    Total: z.number().optional(),
    Comments: z.string().optional(),
    CurrencyId: z.number().int().nullable().optional(),
    UID: z.string().optional(),
  })
  .describe("Invoice line (projection; amounts verbatim from the wire).");

/**
 * Detail projection: header plus line items when Sage returns them on
 * `GET /TaxInvoice/Get/{id}` (`Lines` is optional on the wire and absent
 * on list responses).
 *
 * @public
 */
export const InvoiceDetailSchema = InvoiceSchema.extend({
  Lines: z.array(InvoiceLineSchema).optional(),
}).describe("Invoice header with optional line items (projection).");

/**
 * List input for `invoices.list` (strict: unknown fields are rejected).
 *
 * Deliberately has **no** `active` (or any other) filter: the invoices
 * resource has no `Active` field on the wire, so no server-side filter can
 * be expressed faithfully. See `docs/mcp/capabilities.md`.
 *
 * @public
 */
export const InvoicesListInputSchema = z
  .object({ ...paginationInputShape })
  .strict()
  .describe("List invoices (paged; no server-side filters on this resource).");

/** Output type for {@link InvoiceSchema}. @public */
export type Invoice = z.infer<typeof InvoiceSchema>;
/** Output type for {@link InvoiceDetailSchema}. @public */
export type InvoiceDetail = z.infer<typeof InvoiceDetailSchema>;
/** Input type for {@link InvoicesListInputSchema}. @public */
export type InvoicesListInput = z.infer<typeof InvoicesListInputSchema>;
