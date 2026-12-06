import { z } from "zod";

import type { McpErrorPayload } from "../errors/types.js";

/**
 * Hard maximum page size accepted by Sage list endpoints.
 *
 * Source: `docs/api/known-limitations.md` (Sage help documentation: *"A
 * maximum of 100 results will be returned for list methods, regardless of
 * the parameter sent through."*). Kept in lockstep with the SDK's own
 * `DEFAULT_PAGE_SIZE` (`src/types/index.ts`). See `docs/mcp/capabilities.md`.
 */
export const MAX_PAGE_SIZE = 100;

/**
 * Default page size for list tools.
 *
 * Matches the SDK's `DEFAULT_PAGE_SIZE` of 100 (`src/types/index.ts`, used by
 * `paginatePages`/`paginateItems`). No Sage-specific smaller default is
 * documented, so the SDK default is used rather than inventing one.
 */
export const DEFAULT_PAGE_SIZE = 100;

/**
 * Reusable pagination input bounds: `top` 1..100, `skip` >= 0.
 *
 * Values outside the range fail MCP input validation before the SDK is
 * called, so no upstream request is made for invalid page sizes.
 *
 * @public
 */
export const paginationInputShape = {
  top: z
    .number()
    .int()
    .min(1)
    .max(MAX_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE)
    .describe(`Number of items to return (1-${MAX_PAGE_SIZE}; default ${DEFAULT_PAGE_SIZE}).`),
  skip: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("Number of items to skip for pagination (default 0)."),
};

/**
 * Pagination input fields for list tools (strict: unknown fields are
 * rejected before any upstream request is made).
 *
 * @public
 */
export const PaginationInputSchema = z.object(paginationInputShape).strict();

/** Input type for {@link PaginationInputSchema}. @public */
export type PaginationInput = z.infer<typeof PaginationInputSchema>;

/**
 * Input schema for every `*.get` tool: a single positive integer id.
 *
 * Strict, so unknown extra fields fail MCP input validation before the SDK
 * is called.
 *
 * @public
 */
export const EntityIdInputSchema = z
  .object({
    id: z.number().int().positive().describe("Sage entity id to fetch."),
  })
  .strict()
  .describe("Fetch a single entity by id.");

/** Input type for {@link EntityIdInputSchema}. @public */
export type EntityIdInput = z.infer<typeof EntityIdInputSchema>;

/**
 * Pagination block included in every list-tool output.
 *
 * `totalResults` comes from Sage's `TotalResults`; `hasMore`/`nextSkip` are
 * derived so clients can page without re-reading the raw wire shape.
 *
 * @public
 */
export const PaginationOutputSchema = z.object({
  top: z.number().int().min(1).max(MAX_PAGE_SIZE),
  skip: z.number().int().min(0),
  returned: z.number().int().min(0),
  totalResults: z.number().int().min(0),
  hasMore: z.boolean(),
  nextSkip: z.number().int().min(0).nullable(),
});

/** Output type for {@link PaginationOutputSchema}. @public */
export type PaginationOutput = z.infer<typeof PaginationOutputSchema>;

/**
 * Envelope for `structuredContent` on failed tool/resource results.
 *
 * Mirrors the `McpErrorPayload` shape from `src/errors/` (kept in sync by
 * unit tests) so clients can branch on stable codes.
 *
 * @public
 */
export const ErrorEnvelopeSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.enum([
      "VALIDATION_ERROR",
      "AUTHENTICATION_ERROR",
      "AUTHORIZATION_ERROR",
      "NOT_FOUND",
      "RATE_LIMITED",
      "UPSTREAM_ERROR",
      "TIMEOUT",
      "CANCELLED",
      "NOT_CONFIGURED",
      "OUTPUT_TOO_LARGE",
      "INTERNAL_ERROR",
      "OPERATION_NOT_FOUND",
      "OPERATION_EXPIRED",
      "OPERATION_CONFLICT",
      "OPERATION_INTEGRITY_ERROR",
      "OUTCOME_UNKNOWN",
    ]),
    message: z.string(),
    retryable: z.boolean(),
    requestId: z.string().optional(),
    resource: z.string().optional(),
    operation: z.string().optional(),
    status: z.number().optional(),
    retryAfterSeconds: z.number().optional(),
  }),
});

/**
 * Result of {@link parsePage}: the typed page plus pagination metadata.
 *
 * @public
 */
export interface ParsedPage<T> {
  readonly items: T[];
  readonly pagination: PaginationOutput;
}

/**
 * Validates and projects a Sage list response into typed items plus
 * pagination metadata.
 *
 * Each item is parsed with `itemSchema`, which both validates the projection
 * (unknown wire fields are stripped) and guarantees outputs never leak raw
 * upstream payloads. Failures surface as errors rather than silently
 * dropping items.
 *
 * @template T - Item type produced by `itemSchema`.
 * @param response - Raw `SagePage`-shaped response from the SDK.
 * @param itemSchema - Zod schema for one projected item.
 * @param requested - The `top`/`skip` the client asked for.
 * @returns Typed items and pagination metadata.
 * @public
 */
export function parsePage<T>(
  response: {
    readonly TotalResults: number;
    readonly ReturnedResults: number;
    readonly Results: readonly unknown[];
  },
  itemSchema: { parse: (value: unknown) => T },
  requested: { readonly top: number; readonly skip: number },
): ParsedPage<T> {
  const items = response.Results.map((item) => itemSchema.parse(item));
  const returned = items.length;
  const skip = requested.skip;
  const totalResults = response.TotalResults;
  const hasMore = skip + returned < totalResults;
  return {
    items,
    pagination: {
      top: requested.top,
      skip,
      returned,
      totalResults,
      hasMore,
      nextSkip: hasMore ? skip + returned : null,
    },
  };
}

/**
 * Builds the failure `structuredContent` for a tool/resource result.
 *
 * @param error - Sanitised error payload.
 * @returns Envelope accepted by `structuredContent` on error results.
 * @public
 */
export function errorEnvelope(error: McpErrorPayload): z.infer<typeof ErrorEnvelopeSchema> {
  return { ok: false, error };
}

/**
 * Builds the `{ items, pagination }` output schema for a list tool from
 * the entity's item projection schema.
 *
 * @param itemSchema - Allowlist projection for one item.
 * @param description - Schema description surfaced in `tools/list`.
 * @returns The list tool output schema.
 * @public
 */
export function createListOutputSchema<S extends z.ZodType>(itemSchema: S, description: string) {
  return z
    .object({ items: z.array(itemSchema), pagination: PaginationOutputSchema })
    .describe(description);
}

/**
 * JSON text for a tool/resource content block.
 *
 * @param value - Value to serialise.
 * @returns Pretty-printed JSON.
 * @public
 */
export function toJsonText(value: unknown): string {
  return JSON.stringify(value, null, 2);
}
