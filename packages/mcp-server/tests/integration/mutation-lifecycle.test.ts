/**
 * Integration tests: controlled mutation lifecycle (M009-S04, tasks 4–7).
 *
 * Drives prepare → validate → authorize → commit → verify end to end
 * against the fake Sage client, both through the handlers directly
 * (state/audit assertions) and over the in-memory MCP protocol (guard,
 * schemas, annotations). Deterministic: injected clock, canned
 * responses, no sleeps, no network, no secrets.
 */
import { describe, expect, it } from "vitest";

import type { AuditEvent } from "../../src/audit/index.js";
import { CUSTOMER_UPDATE_DEFINITION } from "../../src/mutations/customer-update.js";
import { commitOperation, getOperation, prepareOperation } from "../../src/mutations/handlers.js";
import { createMutationRuntime, type MutationRuntime } from "../../src/mutations/runtime.js";
import { OperationStore } from "../../src/mutations/store.js";
import { NotConfiguredError } from "../../src/errors/index.js";
import { createSageMcpServer } from "../../src/index.js";
import { collectingAuditSink, testSecurityContext } from "../helpers/security.js";
import { createFakeSageClient, type FakeSageClient } from "../helpers/fake-sage-client.js";
import { InMemorySession } from "../helpers/in-memory-session.js";

const WRITE_CONTEXT = testSecurityContext({ scopes: ["read", "write"] });
const UPDATED_NAME = "Renamed Retail (Pty) Ltd";

interface Harness {
  readonly fake: FakeSageClient;
  readonly runtime: MutationRuntime;
  readonly store: OperationStore;
  readonly events: AuditEvent[];
  readonly clock: { now: number };
}

function harness(overrides: Partial<Parameters<typeof createMutationRuntime>[0]> = {}): Harness {
  const fake = createFakeSageClient();
  const clock = { now: 1_000_000 };
  const { sink, events } = collectingAuditSink();
  const store = new OperationStore(() => clock.now);
  const runtime = createMutationRuntime({
    store,
    security: WRITE_CONTEXT,
    audit: sink,
    clock: () => clock.now,
    client: fake.client,
    mutations: fake.mutations,
    ...overrides,
  });
  return { fake, runtime, store, events, clock };
}

const PAYLOAD = { ID: 20, Name: UPDATED_NAME } as const;

function saveCalls(fake: FakeSageClient): number {
  return fake.calls.filter((call) => call.key === "customers.save").length;
}

function transitionsOf(events: readonly AuditEvent[], operationId: string): string[] {
  return events
    .filter((event) => event.operationId === operationId)
    .map((event) => event.operationState ?? "missing");
}

describe("prepare → commit → verify (happy path)", () => {
  it("previews, validates, commits exactly once and verifies", async () => {
    const h = harness();

    // 1. Prepare: one GET for the `from` values (canned customer), no save.
    const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);
    expect(prepared.ok).toBe(true);
    expect(prepared.operation.state).toBe("validated");
    expect(prepared.operation.operationType).toBe("customers.update");
    expect(prepared.operation.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    expect(prepared.operation.binding).toEqual({
      principalId: "test-operator",
      tenantId: "local",
      companyId: 1,
    });
    expect(prepared.preview.target).toEqual({ resource: "Customer", id: 20 });
    expect(prepared.preview.fields).toEqual([
      { name: "Name", from: "Contoso (Pty) Ltd", to: UPDATED_NAME },
    ]);
    expect(prepared.preview.notes.length).toBeGreaterThan(0);
    expect(saveCalls(h.fake)).toBe(0);

    // The read-back after commit matches the submitted payload.
    h.fake.respondWith("customers.get", { ID: 20, Name: UPDATED_NAME, Active: true });

    // 2. Commit: exactly one save, verbatim wire payload (PascalCase,
    //    no transformed values), then a read-only verification GET.
    const committed = await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, {
      operationId: prepared.operation.operationId,
    });
    expect(committed.operation.state).toBe("succeeded");
    expect(committed.operation.targetId).toBe(20);
    expect(committed.verification).toEqual({ outcome: "verified", checkedFields: 1 });
    expect(saveCalls(h.fake)).toBe(1);
    expect(h.fake.argsOf("customers.save")?.[0]).toEqual(PAYLOAD);
    expect(h.fake.calls.map((call) => call.key)).toEqual([
      "customers.get",
      "customers.save",
      "customers.get",
    ]);

    // 3. The record is terminal; a replay is refused without another save.
    await expect(
      commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, {
        operationId: prepared.operation.operationId,
      }),
    ).rejects.toThrow(/already finished/);
    expect(saveCalls(h.fake)).toBe(1);

    // 4. Audit: full transition chain, payload-free, one per state.
    const states = transitionsOf(h.events, prepared.operation.operationId);
    expect(states).toEqual(["prepared", "validated", "authorized", "committing", "succeeded"]);
    const serialised = JSON.stringify(h.events);
    expect(serialised).not.toContain(UPDATED_NAME);
    expect(serialised).not.toContain("Contoso");
    for (const event of h.events) {
      expect(Object.hasOwn(event, "payload")).toBe(false);
      expect(Object.hasOwn(event, "preview")).toBe(false);
    }
  });

  it("reports a diverged read-back without retrying the mutation", async () => {
    const h = harness();
    // Canned customer keeps its old name: verification diverges.
    const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);
    const committed = await commitOperation(
      h.runtime,
      CUSTOMER_UPDATE_DEFINITION,
      { operationId: prepared.operation.operationId },
      "correlation-diverged",
    );
    expect(committed.operation.state).toBe("succeeded");
    expect(committed.verification).toEqual({ outcome: "diverged", checkedFields: 1 });
    expect(committed.customer?.Name).toBe("Contoso (Pty) Ltd");
    expect(saveCalls(h.fake)).toBe(1);
  });

  it("serves status through operations.get without issuing a mutation", async () => {
    const h = harness();
    const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);
    const status = await getOperation(h.runtime, {
      operationId: prepared.operation.operationId,
    });
    expect(status.operation.state).toBe("validated");
    expect(status.recovery).toBeUndefined();
    expect(saveCalls(h.fake)).toBe(0);
    expect(h.fake.calls).toHaveLength(1); // the prepare-time GET only
  });
});

describe("post-commit verification reads (task 7)", () => {
  it("verifies a committed operation with a fresh read-only GET", async () => {
    const h = harness();
    h.fake.respondWith("customers.get", { ID: 20, Name: UPDATED_NAME, Active: true });
    const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);
    const committed = await commitOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, {
      operationId: prepared.operation.operationId,
    });
    expect(committed.operation.state).toBe("succeeded");
    const before = saveCalls(h.fake);

    const status = await getOperation(h.runtime, {
      operationId: prepared.operation.operationId,
    });
    expect(status.operation.state).toBe("succeeded");
    expect(status.operation.verification).toBe("verified");
    expect(status.recovery).toBeUndefined();
    // Verify-without-retry: no additional mutation was ever issued.
    expect(saveCalls(h.fake)).toBe(before);
  });
});

describe("fail-closed configuration (NOT_CONFIGURED)", () => {
  it("refuses prepare without a read-only client", async () => {
    const h = harness({ client: undefined });
    await expect(
      prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD),
    ).rejects.toBeInstanceOf(NotConfiguredError);
    expect(h.store.size).toBe(0);
  });

  it("refuses prepare without a trusted security context", async () => {
    const h = harness({ security: undefined });
    await expect(
      prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD),
    ).rejects.toBeInstanceOf(NotConfiguredError);
    expect(h.store.size).toBe(0);
  });

  it("refuses commit without a mutation client, leaving the record claimable", async () => {
    const h = harness();
    const prepared = await prepareOperation(h.runtime, CUSTOMER_UPDATE_DEFINITION, PAYLOAD);

    const withoutMutations = createMutationRuntime({
      store: h.store,
      security: WRITE_CONTEXT,
      clock: () => h.clock.now,
      client: h.fake.client,
      // mutations intentionally absent
    });
    await expect(
      commitOperation(withoutMutations, CUSTOMER_UPDATE_DEFINITION, {
        operationId: prepared.operation.operationId,
      }),
    ).rejects.toBeInstanceOf(NotConfiguredError);

    // Nothing was sent and the record was not claimed: still `validated`.
    expect(saveCalls(h.fake)).toBe(0);
    expect(h.store.get(prepared.operation.operationId)?.state).toBe("validated");
  });
});

describe("protocol end to end (in-memory session)", () => {
  it("runs prepare → commit → status over tools/call with write scope", async () => {
    const fake = createFakeSageClient();
    const clock = { now: 5_000_000 };
    const { sink, events } = collectingAuditSink();
    const store = new OperationStore(() => clock.now);
    const session = await InMemorySession.connect(
      createSageMcpServer({
        client: fake.client,
        mutations: fake.mutations,
        security: WRITE_CONTEXT,
        audit: sink,
        clock: () => clock.now,
        operationStore: store,
      }),
    );
    try {
      const prepare = await session.request("tools/call", {
        name: "customers.prepare_update",
        arguments: PAYLOAD,
      });
      expect(prepare.error).toBeUndefined();
      const prepareContent = prepare.result as {
        isError?: boolean;
        structuredContent?: {
          ok: boolean;
          preview: { fields: Array<{ name: string; from: unknown; to: unknown }> };
          operation: { operationId: string; state: string };
        };
      };
      expect(prepareContent.isError).toBeUndefined();
      expect(prepareContent.structuredContent?.ok).toBe(true);
      expect(prepareContent.structuredContent?.preview.fields).toEqual([
        { name: "Name", from: "Contoso (Pty) Ltd", to: UPDATED_NAME },
      ]);
      const operationId = prepareContent.structuredContent?.operation.operationId;
      if (operationId === undefined) throw new Error("prepare returned no operationId");

      // Verification read-back matches the submitted payload.
      fake.respondWith("customers.get", { ID: 20, Name: UPDATED_NAME, Active: true });

      const commit = await session.request("tools/call", {
        name: "customers.commit_update",
        arguments: { operationId },
      });
      expect(commit.error).toBeUndefined();
      const commitContent = commit.result as {
        isError?: boolean;
        structuredContent?: {
          ok: boolean;
          operation: { state: string; targetId?: number };
          verification?: { outcome: string };
        };
      };
      expect(commitContent.isError).toBeUndefined();
      expect(commitContent.structuredContent?.operation.state).toBe("succeeded");
      expect(commitContent.structuredContent?.operation.targetId).toBe(20);
      expect(commitContent.structuredContent?.verification?.outcome).toBe("verified");
      expect(fake.calls.filter((call) => call.key === "customers.save")).toHaveLength(1);

      const status = await session.request("tools/call", {
        name: "operations.get",
        arguments: { operationId },
      });
      expect(status.error).toBeUndefined();
      const statusContent = status.result as {
        isError?: boolean;
        structuredContent?: { operation: { state: string } };
      };
      expect(statusContent.isError).toBeUndefined();
      expect(statusContent.structuredContent?.operation.state).toBe("succeeded");

      // Guard event and every prepare-time state transition share one
      // correlationId (runTool threads it into the handlers).
      const prepareEvents = events.filter(
        (event) => event.capability === "customers.prepare_update",
      );
      expect(prepareEvents).toHaveLength(3); // guard + prepared + validated
      expect(new Set(prepareEvents.map((event) => event.correlationId)).size).toBe(1);
      const transitionEvents = events.filter((event) => event.operationId === operationId);
      expect(transitionEvents.map((event) => event.operationState)).toEqual([
        "prepared",
        "validated",
        "authorized",
        "committing",
        "succeeded",
      ]);
      // No payload data anywhere in the audit trail.
      expect(JSON.stringify(events)).not.toContain(UPDATED_NAME);
    } finally {
      await session.close();
    }
  });
});
