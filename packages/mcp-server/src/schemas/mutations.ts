/**
 * Input/output schemas for the controlled mutation workflow
 * (M009-S04).
 *
 * Operation references are the machine-readable half of every mutation
 * tool result; previews are the human-readable half. Output schemas are
 * parsed by the handlers before the guard serialises them, so a shape
 * bug surfaces as a stable error instead of a malformed tool result.
 */

import { z } from "zod";

import { MCP_ERROR_CODES } from "../errors/types.js";
import { OPERATION_STATES, OPERATION_TYPES } from "../mutations/states.js";
import { CustomerSchema } from "./customers.js";

/** UUID v4 shape used for server-assigned operation ids. */
const OPERATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * Input for `customers.commit_update` and `operations.get`: exactly one
 * server-issued operation id.
 *
 * Strict on purpose — a commit can never carry a payload, so a model
 * that tries to substitute fields between prepare and commit is rejected
 * by input validation before any handler runs.
 *
 * @public
 */
export const OperationIdInputSchema = z
  .object({
    operationId: z
      .string()
      .regex(OPERATION_ID_PATTERN, "operationId must be a UUID previously returned by prepare"),
  })
  .strict()
  .describe("Reference to a prepared operation (server-issued UUID).");

/** Input type for {@link OperationIdInputSchema}. @public */
export type OperationIdInput = z.infer<typeof OperationIdInputSchema>;

/** Trusted binding echoed on operation references. @public */
export const OperationBindingSchema = z.object({
  principalId: z.string(),
  tenantId: z.string(),
  companyId: z.number().int(),
});

/** Post-commit verification outcome vocabulary. @public */
export const VerificationStateSchema = z.enum([
  "not_attempted",
  "verified",
  "diverged",
  "inconclusive",
  "contradicted",
]);

/**
 * Machine-readable operation reference returned by every mutation tool.
 *
 * Carries identity, state, integrity hash, expiry and binding — but
 * **never the payload itself** (the payload is operator data returned
 * only inside the prepare preview).
 *
 * @public
 */
export const OperationRefSchema = z.object({
  operationId: z.string(),
  operationType: z.enum(OPERATION_TYPES),
  state: z.enum(OPERATION_STATES),
  payloadHash: z.string().describe("SHA-256 (hex) of the canonical payload JSON."),
  createdAt: z.string().describe("ISO-8601 creation timestamp."),
  expiresAt: z.string().describe("ISO-8601 end of the approval window."),
  binding: OperationBindingSchema,
  targetId: z.number().int().positive().optional(),
  verification: VerificationStateSchema.optional(),
  failure: z
    .object({
      code: z.enum(MCP_ERROR_CODES),
      message: z.string(),
    })
    .optional(),
});

/** Output type for {@link OperationRefSchema}. @public */
export type OperationRef = z.infer<typeof OperationRefSchema>;

/**
 * Human-readable preview of one prepared operation: what will change,
 * against which entity, with the current values for comparison.
 *
 * @public
 */
export const OperationPreviewSchema = z.object({
  summary: z.string().describe("One-line description of the change."),
  target: z.object({
    resource: z.literal("Customer"),
    id: z.number().int().positive(),
  }),
  fields: z
    .array(
      z.object({
        name: z.string().describe("Sage wire field name."),
        from: z.unknown().describe("Current value in Sage (null when unset)."),
        to: z.unknown().describe("Value that will be sent verbatim."),
      }),
    )
    .describe("Per-field from/to comparison, in stable field order."),
  notes: z.array(z.string()).describe("Standing caveats shown with every preview."),
});

/** Output of `customers.prepare_update`. @public */
export const PrepareUpdateOutputSchema = z.object({
  ok: z.literal(true),
  preview: OperationPreviewSchema,
  operation: OperationRefSchema,
});

/** Post-commit verification result. @public */
export const VerificationResultSchema = z.object({
  outcome: VerificationStateSchema,
  checkedFields: z.number().int().min(0),
});

/** Output of `customers.commit_update` (successful/known outcome). @public */
export const CommitUpdateOutputSchema = z.object({
  ok: z.literal(true),
  operation: OperationRefSchema,
  verification: VerificationResultSchema.optional(),
  customer: CustomerSchema.optional(),
});

/** What the operator should do next after reading an operation. @public */
export const RecoveryActionSchema = z.enum([
  /** Nothing to do — the operation finished normally. */
  "none",
  /** Re-verification ran (read-only) and resolved the uncertainty. */
  "reverified",
  /** No entity id is known; the operator must reconcile in Sage. */
  "manual_reconciliation",
  /** The approval window elapsed; prepare a new operation. */
  "expired",
]);

/** Output of `operations.get`. @public */
export const OperationGetOutputSchema = z.object({
  ok: z.literal(true),
  operation: OperationRefSchema,
  verification: VerificationResultSchema.optional(),
  customer: CustomerSchema.optional(),
  recovery: z
    .object({
      action: RecoveryActionSchema,
      guidance: z.string().describe("Operator-facing next step (no payload data)."),
    })
    .optional(),
});

/** Output type of {@link OperationPreviewSchema}. @public */
export type OperationPreview = z.infer<typeof OperationPreviewSchema>;
/** Output type of `customers.prepare_update`. @public */
export type PrepareUpdateOutput = z.infer<typeof PrepareUpdateOutputSchema>;
/** Output type of `customers.commit_update`. @public */
export type CommitUpdateOutput = z.infer<typeof CommitUpdateOutputSchema>;
/** Output type of `operations.get`. @public */
export type OperationGetOutput = z.infer<typeof OperationGetOutputSchema>;
/** Output type of {@link VerificationResultSchema}. @public */
export type VerificationResult = z.infer<typeof VerificationResultSchema>;
