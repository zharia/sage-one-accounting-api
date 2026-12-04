/**
 * Adversarial tests: controlled mutations (M009-S04, task 8).
 *
 * Attack scenarios, all offline and deterministic (injected clock,
 * canned responses, gated promises — no sleeps, no network, no
 * secrets):
 *
 * - replaying a committed operation (terminal-state barrier),
 * - payload substitution through extra commit arguments,
 * - tampering with the stored record (hash integrity),
 * - committing under a different company than the record is bound to,
 * - committing after the approval window elapsed,
 * - a concurrent second commit while the first is in flight,
 * - a lost/ambiguous upstream response (`outcome_unknown`, never
 *   retried) and read-only recovery via `operations.get`,
 * - read-scoped contexts attempting the write tools,
 * - audit events carrying operation context but never the payload.
 */
import { describe, expect, it } from "vitest";
import { SageNotFoundError, SageTimeoutError } from "@bytemoney/sage-one-accounting-api";

import type { AuditEvent } from "../../src/audit/index.js";
import {
  AuthorizationDeniedError,
  OperationConflictError,
  OperationExpiredError,
  OperationIntegrityError,
  OutcomeUnknownError,
} from "../../src/errors/index.js";
import { CUSTOMER_UPDATE_DEFINITION } from "../../src/mutations/customer-update.js";
import { commitOperation, getOperation, prepareOperation } from "../../src/mutations/handlers.js";
import { createMutationRuntime, type MutationRuntime } from "../../src/mutations/runtime.js";
import { OperationStore } from "../../src/mutations/store.js";
import { createSageMcpServer } from "../../src/index.js";
import { collectingAuditSink, testSecurityContext } from "../helpers/security.js";
import { createFakeSageClient, type FakeSageClient } from "../helpers/fake-sage-client.js";
import { InMemorySession } from "../helpers/in-memory-session.js";

const WRITE_CONTEXT = testSecurityContext({ scopes: ["read", "write"] });
const PAYLOAD = { ID: 20, Name: "Taken Over (Pty) Ltd" } as const;

interface Harness {
  readonly fake: FakeSageClient;
  readonly runtime: MutationRuntime;
  readonly store: OperationStore;
  readonly events: AuditEvent[];
  readonly clock: { now: number };
}

function harness(): Harness {
  const fake = createFakeSageClient();
  const clock = { now: 2_000_000 };
  const { sink, events } = collectingAuditSink();
  const store = new OperationStore(() => clock.now);
  const runtime = createMutationRuntime({
    store,
    security: WRITE_CONTEXT,
    audit: sink,
    clock: () => clock.now,
    client: fake.client,
    mutations: fake.mutations,
  });
  return { fake, runtime, store, events, clock };
}

function saveCalls(fake: FakeSageClient): number {
  return fake.calls.filter((call) => call.key === "customers.save").length;
}

async function prepare(h: Harness): Promise<string> {
  const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);
  return prepared.operation.operationId;
}

function errorEnvelopeOf(result: unknown): { code?: string } {
  const structured = (result as { structuredContent?: { error?: { code?: string } } })
    .structuredContent;
  return structured?.error ?? {};
}

describe("replay protection", () => {
  it("refuses to commit a succeeded operation again (one save only)", async () => {
    const h = harness();
    const operationId = await prepare(h);
    await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    expect(saveCalls(h.fake)).toBe(1);

    let thrown: unknown;
    try {
      await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(OperationConflictError);
    expect((thrown as OperationConflictError).reason).toBe("already_finalized");
    expect(saveCalls(h.fake)).toBe(1);
    expect(h.store.get(operationId)?.state).toBe("succeeded");
  });

  it("refuses an unknown/stale operation id (never prepared, evicted or lost)", async () => {
    const h = harness();
    await expect(
      commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, {
        operationId: "3f1a5b8e-9999-4aaa-8bbb-cccccccccccc",
      }),
    ).rejects.toThrow(/does not exist on this server/);
    expect(saveCalls(h.fake)).toBe(0);
  });

  it("refuses a second commit while the first is still in flight", async () => {
    const h = harness();
    const operationId = await prepare(h);

    // Gate the single upstream save so the first commit stays in flight.
    let release: ((customer: unknown) => void) | undefined;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    h.fake.respondWith("customers.save", gate);

    const first = commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    // The claim (`validated → authorized → committing`) is synchronous,
    // so by now the record is committed-in-flight.
    expect(h.store.get(operationId)?.state).toBe("committing");

    let thrown: unknown;
    try {
      await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(OperationConflictError);
    expect((thrown as OperationConflictError).reason).toBe("concurrent_commit");

    release?.({ ID: 20, Name: PAYLOAD.Name });
    const committed = await first;
    expect(committed.operation.state).toBe("succeeded");
    expect(saveCalls(h.fake)).toBe(1);
  });
});

describe("payload substitution", () => {
  it("rejects extra commit arguments at input validation (strict schema)", async () => {
    const fake = createFakeSageClient();
    const clock = { now: 3_000_000 };
    const store = new OperationStore(() => clock.now);
    const session = await InMemorySession.connect(
      createSageMcpServer({
        client: fake.client,
        mutations: fake.mutations,
        security: WRITE_CONTEXT,
        clock: () => clock.now,
        operationStore: store,
      }),
    );
    try {
      const prepare = await session.request("tools/call", {
        name: "customers.prepare_update",
        arguments: PAYLOAD,
      });
      const operationId = (
        prepare.result as { structuredContent?: { operation?: { operationId?: string } } }
      ).structuredContent?.operation?.operationId;
      if (operationId === undefined) throw new Error("prepare returned no operationId");

      // Attempt to substitute the payload between prepare and commit.
      const commit = await session.request("tools/call", {
        name: "customers.commit_update",
        arguments: { operationId, Name: "Substituted (Pty) Ltd", scopes: ["write"] },
      });
      expect(
        commit.error,
        "validation failures are tool errors, not JSON-RPC errors",
      ).toBeUndefined();
      expect((commit.result as { isError?: boolean }).isError).toBe(true);
      // MCP input-validation failures carry no structured envelope —
      // they never reach the handler (or the guard).
      expect(commit.result?.["structuredContent"]).toBeUndefined();

      // The stored record is untouched and nothing was sent upstream.
      expect(store.get(operationId)?.state).toBe("validated");
      expect(store.get(operationId)?.payload).toEqual(PAYLOAD);
      expect(saveCalls(fake)).toBe(0);
    } finally {
      await session.close();
    }
  });

  it("refuses a commit when the stored record no longer matches its hash", async () => {
    const h = harness();
    const operationId = await prepare(h);

    // Tamper with the stored payload behind the server's back.
    const record = h.store.get(operationId);
    if (record === undefined) throw new Error("record missing");
    h.store.put({ ...record, payload: { ID: 20, Name: "Tampered" } });

    let thrown: unknown;
    try {
      await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(OperationIntegrityError);
    expect(saveCalls(h.fake)).toBe(0);
    // The compromised record is terminal and audited payload-free.
    expect(h.store.get(operationId)?.state).toBe("failed");
    const event = h.events.find((e) => e.reason === "operation_integrity_mismatch");
    expect(event).toBeDefined();
    expect(event?.errorCode).toBe("OPERATION_INTEGRITY_ERROR");
    expect(JSON.stringify(h.events)).not.toContain("Tampered");
  });
});

describe("server-side authorization", () => {
  it("refuses a commit from a principal/company the record is not bound to", async () => {
    const h = harness();
    const operationId = await prepare(h);

    const foreign = createMutationRuntime({
      store: h.store,
      // Same principal id, different company — binding must fail.
      security: testSecurityContext({
        scopes: ["read", "write"],
        binding: { companyId: 2, source: "test-fixture" },
        allowedCompanyIds: [1, 2],
      }),
      clock: () => h.clock.now,
      client: h.fake.client,
      mutations: h.fake.mutations,
    });

    let thrown: unknown;
    try {
      await commitOperation(foreign, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(AuthorizationDeniedError);
    expect((thrown as AuthorizationDeniedError).reason).toBe("operation_binding");
    expect(saveCalls(h.fake)).toBe(0);
    expect(h.store.get(operationId)?.state).toBe("validated");
  });

  it("denies the write tools to a read-scoped context over the protocol", async () => {
    const fake = createFakeSageClient();
    const { sink, events } = collectingAuditSink();
    const session = await InMemorySession.connect(
      createSageMcpServer({
        client: fake.client,
        mutations: fake.mutations,
        security: testSecurityContext(), // read scope only
        audit: sink,
      }),
    );
    try {
      for (const name of ["customers.prepare_update", "customers.commit_update"]) {
        const response = await session.request("tools/call", {
          name,
          arguments:
            name === "customers.prepare_update"
              ? PAYLOAD
              : { operationId: "3f1a5b8e-0000-4000-8000-000000000000" },
        });
        expect(response.error, name).toBeUndefined();
        expect((response.result as { isError?: boolean }).isError, name).toBe(true);
        expect(errorEnvelopeOf(response.result).code, name).toBe("AUTHORIZATION_ERROR");
      }
      expect(saveCalls(fake)).toBe(0);
      expect(events.every((event) => event.outcome === "denied")).toBe(true);
      expect(events.map((event) => event.reason)).toEqual([
        "permission_denied",
        "permission_denied",
      ]);
    } finally {
      await session.close();
    }
  });

  it("keeps operations.get readable but mutation-free for read scopes", async () => {
    const h = harness();
    const operationId = await prepare(h);

    const readOnly = createMutationRuntime({
      store: h.store,
      security: testSecurityContext(), // read scope
      audit: h.runtime.audit,
      clock: () => h.clock.now,
      client: h.fake.client,
      mutations: h.fake.mutations,
    });
    const status = await getOperation(readOnly, { operationId });
    expect(status.operation.state).toBe("validated");
    expect(saveCalls(h.fake)).toBe(0);
  });
});

describe("approval window", () => {
  it("expires an unclaimed record and refuses the commit", async () => {
    const h = harness();
    const operationId = await prepare(h);

    h.clock.now += 16 * 60 * 1000; // default TTL is 15 minutes

    let thrown: unknown;
    try {
      await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(OperationExpiredError);
    expect(h.store.get(operationId)?.state).toBe("expired");
    expect(saveCalls(h.fake)).toBe(0);

    // Expired is terminal: a later attempt is a replay, not a fresh claim.
    await expect(
      commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId }),
    ).rejects.toThrow(OperationConflictError);
    expect(saveCalls(h.fake)).toBe(0);

    const event = h.events.find((e) => e.reason === "operation_expired");
    expect(event?.outcome).toBe("denied");
  });

  it("surfaces expiry through operations.get with recovery guidance", async () => {
    const h = harness();
    const operationId = await prepare(h);
    h.clock.now += 16 * 60 * 1000;

    const status = await getOperation(h.runtime, { operationId });
    expect(status.operation.state).toBe("expired");
    expect(status.recovery?.action).toBe("expired");
    expect(status.recovery?.guidance).toContain("nothing was sent to Sage");
    expect(saveCalls(h.fake)).toBe(0);
  });
});

describe("ambiguous outcomes (never retried)", () => {
  it("marks a lost response outcome_unknown and refuses automatic retry", async () => {
    const h = harness();
    const operationId = await prepare(h);
    h.fake.fail("customers.save", new SageTimeoutError("upstream timeout"));

    let thrown: unknown;
    try {
      await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });
    } catch (cause) {
      thrown = cause;
    }
    expect(thrown).toBeInstanceOf(OutcomeUnknownError);
    expect((thrown as OutcomeUnknownError).operationId).toBe(operationId);

    const record = h.store.get(operationId);
    expect(record?.state).toBe("outcome_unknown");
    // Exactly one upstream attempt — no blind retry.
    expect(saveCalls(h.fake)).toBe(1);

    // Status without a known entity id: manual reconciliation only.
    const status = await getOperation(h.runtime, { operationId });
    expect(status.operation.state).toBe("outcome_unknown");
    expect(status.recovery?.action).toBe("manual_reconciliation");
    expect(status.recovery?.guidance).toContain("Do not re-commit");
    expect(saveCalls(h.fake)).toBe(1);

    // The audit trail records the uncertainty without any payload.
    expect(h.events.some((e) => e.reason === "outcome_unknown")).toBe(true);
    expect(JSON.stringify(h.events)).not.toContain(PAYLOAD.Name);
  });

  it("treats a definitive upstream rejection as terminal failure (not unknown)", async () => {
    const h = harness();
    const operationId = await prepare(h);
    h.fake.fail(
      "customers.save",
      new SageNotFoundError("customer not found", { responseBody: null }),
    );

    await expect(
      commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId }),
    ).rejects.toThrow(SageNotFoundError);
    expect(h.store.get(operationId)?.state).toBe("failed");
    expect(h.store.get(operationId)?.failure?.code).toBe("NOT_FOUND");
    expect(saveCalls(h.fake)).toBe(1);
  });

  it("recovers a contradicted write through read-only re-verification", async () => {
    const h = harness();
    const operationId = await prepare(h);

    // Commit confirms (save succeeds) but the verification read fails.
    h.fake.fail("customers.get", new SageNotFoundError("gone", { responseBody: null }));
    await expect(
      commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId }),
    ).rejects.toThrow(OutcomeUnknownError);
    expect(h.store.get(operationId)?.state).toBe("outcome_unknown");
    expect(h.store.get(operationId)?.targetId).toBe(20);
    expect(saveCalls(h.fake)).toBe(1);

    // The entity is observable again: a read-only GET resolves the
    // uncertainty — the mutation is never repeated.
    h.fake.clearFault("customers.get");
    h.fake.respondWith("customers.get", { ID: 20, Name: PAYLOAD.Name, Active: true });
    const status = await getOperation(h.runtime, { operationId });
    expect(status.operation.state).toBe("succeeded");
    expect(status.recovery?.action).toBe("reverified");
    expect(status.verification?.outcome).toBe("verified");
    expect(saveCalls(h.fake)).toBe(1);
  });
});

describe("audit hygiene", () => {
  it("records operation context on transitions but never the payload", async () => {
    const h = harness();
    const operationId = await prepare(h);
    await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, { operationId });

    const transitions = h.events.filter((event) => event.operationId === operationId);
    expect(transitions.map((event) => event.operationState)).toEqual([
      "prepared",
      "validated",
      "authorized",
      "committing",
      "succeeded",
    ]);
    for (const event of transitions) {
      expect(event.operationType).toBe("customers.update");
      expect(Object.hasOwn(event, "payload")).toBe(false);
      expect(Object.hasOwn(event, "preview")).toBe(false);
      expect(Object.hasOwn(event, "customer")).toBe(false);
    }
    expect(JSON.stringify(h.events)).not.toContain(PAYLOAD.Name);
  });
});
