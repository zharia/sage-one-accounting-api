/**
 * Operation-type registry (M009-S04).
 *
 * Maps the closed {@link OperationType} union onto its definition so a
 * status read (`operations.get`) can re-verify a record of any type
 * without the caller supplying — or being able to supply — the type.
 *
 * Adding a mutation operation type means: extend `OPERATION_TYPES`,
 * implement an `OperationDefinition`, register it here, register its two
 * write-scoped tools, and document it in `docs/mcp/mutations.md`.
 */

import { CUSTOMER_UPDATE_DEFINITION } from "./customer-update.js";
import type { OperationDefinition } from "./definition.js";
import type { OperationType } from "./states.js";

const DEFINITIONS: Readonly<Record<OperationType, OperationDefinition<unknown>>> = Object.freeze({
  "customers.update": CUSTOMER_UPDATE_DEFINITION,
});

/**
 * Looks up the definition for a stored operation type.
 *
 * @param operationType - The record's bound operation type.
 * @returns The definition (the closed union guarantees one exists).
 * @public
 */
export function getOperationDefinition(operationType: OperationType): OperationDefinition<unknown> {
  return DEFINITIONS[operationType];
}
