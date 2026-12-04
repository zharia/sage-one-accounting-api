/**
 * Capability permission registry (M009-S03, task 4; extended M009-S04).
 *
 * Single source of truth for **which scope each capability requires**.
 * The capability guard consults this registry before any operation runs;
 * an unregistered capability is denied (fail closed).
 *
 * Read and write scopes are separated: the controlled-mutation tools
 * (`customers.prepare_update`, `customers.commit_update`) require the
 * `write` scope, `operations.get` is a read (it only ever issues
 * read-only requests). The S03 pre-registered names that had no
 * documented Sage behaviour were removed in S04 — see
 * `docs/mcp/mutations.md`, "Selection and exclusions".
 */

import type { PermissionScope, SecurityContext } from "./types.js";

/**
 * One registry entry: the scope a capability requires to execute.
 *
 * @public
 */
export interface CapabilityPermission {
  /** Tool name or resource URI the entry covers. */
  readonly capability: string;
  /** Scope required to execute it. */
  readonly scope: PermissionScope;
  /** Human-readable note (e.g. reserved for a later sprint). */
  readonly note?: string | undefined;
}

/** M009-S04 controlled-mutation tools — executable, write scope. */
const WRITE_CAPABILITIES = ["customers.prepare_update", "customers.commit_update"] as const;

function read(capability: string, note?: string): CapabilityPermission {
  return note === undefined ? { capability, scope: "read" } : { capability, scope: "read", note };
}

function write(capability: string, note?: string): CapabilityPermission {
  return note === undefined ? { capability, scope: "write" } : { capability, scope: "write", note };
}

/**
 * The complete permission registry: every registered tool and resource
 * (read scope) plus the controlled-mutation tools (write scope).
 *
 * Keys are the exact tool names from `SAGE_MCP_TOOL_NAMES` and resource
 * URIs from `SAGE_MCP_RESOURCE_URIS`; `tests/security/authorization-matrix.test.ts`
 * fails if the registry and the registrations drift apart.
 *
 * @public
 */
export const CAPABILITY_PERMISSIONS: Readonly<Record<string, CapabilityPermission>> = Object.freeze(
  {
    // Tools (M009-S02 read-only catalogue).
    "company.get_current": read("company.get_current"),
    "accounts.list": read("accounts.list"),
    "accounts.get": read("accounts.get"),
    "customers.list": read("customers.list"),
    "customers.get": read("customers.get"),
    "suppliers.list": read("suppliers.list"),
    "suppliers.get": read("suppliers.get"),
    "invoices.list": read("invoices.list"),
    "invoices.get": read("invoices.get"),
    "reports.profit_and_loss": read("reports.profit_and_loss"),
    // Resources (M009-S02 static JSON resources).
    "sage-one://company/current": read("sage-one://company/current"),
    "sage-one://company/tax-configuration": read("sage-one://company/tax-configuration"),
    "sage-one://accounting/chart-of-accounts": read("sage-one://accounting/chart-of-accounts"),
    "sage-one://accounting/currencies": read("sage-one://accounting/currencies"),
    "sage-one://accounting/financial-years": read("sage-one://accounting/financial-years"),
    // Controlled mutations (M009-S04): prepare/commit require write;
    // status/recovery is read-only.
    ...Object.fromEntries(
      WRITE_CAPABILITIES.map((name) => [
        name,
        write(name, "M009-S04 controlled mutation: single prepare/commit pair"),
      ]),
    ),
    "operations.get": read(
      "operations.get",
      "M009-S04 status/recovery: read-only re-verification, never a mutation retry",
    ),
  },
);

/** Why a permission check failed. @public */
export type PermissionDenialReason = "unknown_capability" | "scope_not_granted";

/** Result of {@link checkCapabilityPermission}. @public */
export type PermissionCheck =
  | { readonly allowed: true; readonly scope: PermissionScope }
  | {
      readonly allowed: false;
      readonly reason: PermissionDenialReason;
      readonly requiredScope: PermissionScope | undefined;
    };

/**
 * Looks up the registry entry for a capability.
 *
 * @param capability - Tool name or resource URI.
 * @returns The entry, or `undefined` when unregistered.
 * @public
 */
export function lookupCapabilityPermission(capability: string): CapabilityPermission | undefined {
  return Object.hasOwn(CAPABILITY_PERMISSIONS, capability)
    ? CAPABILITY_PERMISSIONS[capability]
    : undefined;
}

/**
 * Checks whether `context` may execute `capability`.
 *
 * Fail closed: an unregistered capability is denied with
 * `unknown_capability`; a registered capability whose required scope is
 * not in `context.scopes` is denied with `scope_not_granted`.
 *
 * @param context - The trusted security context.
 * @param capability - Tool name or resource URI about to execute.
 * @returns Whether execution is permitted and why.
 * @public
 */
export function checkCapabilityPermission(
  context: SecurityContext,
  capability: string,
): PermissionCheck {
  const permission = lookupCapabilityPermission(capability);
  if (permission === undefined) {
    return { allowed: false, reason: "unknown_capability", requiredScope: undefined };
  }
  if (!context.scopes.includes(permission.scope)) {
    return {
      allowed: false,
      reason: "scope_not_granted",
      requiredScope: permission.scope,
    };
  }
  return { allowed: true, scope: permission.scope };
}
