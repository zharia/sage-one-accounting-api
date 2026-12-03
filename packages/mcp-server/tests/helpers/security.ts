/**
 * Security fixtures for the MCP test suite (M009-S03).
 *
 * Deterministic by construction: fixed principal/tenant/company ids, an
 * injectable clock and an in-memory audit sink — no network, no secrets,
 * no sleeps.
 */
import type { AuditEvent, AuditSink } from "../../src/audit/index.js";
import type { CapabilityDeps, CapabilityGuard } from "../../src/capabilities/handler.js";
import { createCapabilityGuard } from "../../src/capabilities/handler.js";
import {
  resolveSecurityContext,
  type SecurityContext,
  type SecurityContextConfig,
} from "../../src/security/index.js";

/**
 * Trusted test security context: local single-operator mode, principal
 * `test-operator`, tenant `local`, company **1**, read scope, no expiry.
 *
 * @param overrides - Partial configuration (must stay internally
 * consistent — `resolveSecurityContext` validates it).
 * @returns The trusted context.
 */
export function testSecurityContext(
  overrides: Partial<SecurityContextConfig> = {},
): SecurityContext {
  return resolveSecurityContext({
    mode: "local-single-operator",
    principal: { id: "test-operator" },
    tenant: { id: "local" },
    binding: { companyId: 1, source: "test-fixture" },
    allowedCompanyIds: [1],
    scopes: ["read"],
    credentialProviderId: "test-fixture",
    ...overrides,
  });
}

/** In-memory audit sink that records every event. */
export interface CollectingAudit {
  readonly sink: AuditSink;
  readonly events: AuditEvent[];
}

/**
 * @returns A sink recording every event into `events` (same array).
 */
export function collectingAuditSink(): CollectingAudit {
  const events: AuditEvent[] = [];
  return {
    events,
    sink: {
      record(event: AuditEvent): void {
        events.push(event);
      },
    },
  };
}

/** A guard plus its recorded audit events. */
export interface TestGuard {
  readonly guard: CapabilityGuard;
  readonly events: AuditEvent[];
}

/**
 * Builds a guard with a trusted read-scoped context (company 1) and a
 * collecting audit sink by default; pass overrides to simulate denied,
 * expired, foreign-company or unconfigured setups.
 *
 * @param deps - Capability dependency overrides.
 * @returns The guard and its audit event list.
 */
export function createTestGuard(deps: Partial<CapabilityDeps> = {}): TestGuard {
  const { sink, events } = collectingAuditSink();
  const guard = createCapabilityGuard({
    security: testSecurityContext(),
    audit: sink,
    ...deps,
  });
  return { guard, events };
}
