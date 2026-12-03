import {
  odata,
  type ODataQueryParams,
  type RequestOptions,
} from "@bytemoney/sage-one-accounting-api";

/**
 * Fields the MCP layer may filter on, server-side.
 *
 * Only exact-match boolean equality on `Active` is expressed — Sage
 * rejects string `$filter`/`$orderby` comparisons
 * (`docs/api/known-limitations.md`), and inventing richer filter syntax
 * would promise behaviour the API does not have.
 */
interface ActiveFilterable {
  readonly Active?: boolean | undefined;
}

/**
 * Builds the `RequestOptions` for a bounded list call: pagination via
 * `$top`/`$skip` and the single allowed filter term `Active eq true|false`.
 *
 * @param input - Validated `top`/`skip` (and optional `active`) from the
 * tool's input schema.
 * @returns Options whose `odata` params carry the bounded query.
 * @public
 */
export function listRequestOptions(input: {
  readonly top: number;
  readonly skip: number;
  readonly active?: boolean | undefined;
}): RequestOptions {
  const builder = odata<ActiveFilterable>().top(input.top).skip(input.skip);
  if (input.active !== undefined) {
    builder.filter("Active", "eq", input.active);
  }
  const params: ODataQueryParams = builder.toParams();
  return { odata: params };
}
