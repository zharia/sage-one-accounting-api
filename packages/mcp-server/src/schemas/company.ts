import { z } from "zod";

/**
 * Projection of a company profile (`CompanyService.current()`).
 *
 * Allowlist of fields useful to MCP clients, mirroring the SDK's
 * `CompanySchema` field names and types exactly (`ID`, not `Id`). Unknown
 * wire fields are stripped by Zod; `Name` is required (as in the SDK
 * schema) so a successful parse proves the payload is a company object.
 * Nulls and the `Status` number-or-string union are preserved.
 *
 * @public
 */
export const CompanyProfileSchema = z
  .object({
    ID: z.number().int().optional(),
    Name: z.string(),
    DisplayName: z.string().optional(),
    Email: z.string().optional(),
    CurrencySymbol: z.string().optional(),
    CurrencyId: z.number().int().nullable().optional(),
    CurrencyDecimalDigits: z.number().int().optional(),
    Country: z.string().optional(),
    CountryId: z.number().int().optional(),
    City: z.string().optional(),
    State: z.string().optional(),
    PostalAddress01: z.string().optional(),
    PostalAddress02: z.string().optional(),
    PostalAddress03: z.string().optional(),
    Status: z.union([z.number().int(), z.string()]).optional(),
    RegistrationNumber: z.string().optional(),
    TaxNumber: z.string().optional(),
    RegisteredName: z.string().optional(),
    Telephone: z.string().optional(),
    Mobile: z.string().optional(),
    DateFormatId: z.number().int().optional(),
    Active: z.boolean().optional(),
    Created: z.string().optional(),
    Modified: z.string().nullable().optional(),
  })
  .describe("Company profile (projection of the current company resource).");

/**
 * Input for the `company.get_current` tool: no parameters; strict so that
 * any supplied argument fails MCP input validation before the SDK is
 * called.
 *
 * @public
 */
export const CompanyGetInputSchema = z.object({}).strict().describe("No parameters.");

/** Output type for {@link CompanyProfileSchema}. @public */
export type CompanyProfile = z.infer<typeof CompanyProfileSchema>;
