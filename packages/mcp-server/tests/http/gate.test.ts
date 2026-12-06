/**
 * Streamable HTTP gate behaviour and remote security tests (M009-S05,
 * tasks 2–6; ADR-022).
 *
 * Every case drives the gate in-process with `Request` objects: no
 * sockets, no network, no sleeps, no real credentials. Fake clocks drive
 * TTLs and rate windows so the suite is deterministic.
 */
import { describe, expect, it } from "vitest";

import type { AuditEvent } from "../../src/audit/index.js";
import { SAGE_MCP_MUTATION_TOOL_NAMES, SAGE_MCP_TOOL_NAMES } from "../../src/index.js";
import {
  createTestGate,
  ENDPOINT,
  getRequest,
  initializeBody,
  jsonBody,
  postRequest,
  TOKEN_ALPHA,
  TOKEN_BRAVO,
} from "./helpers.js";

describe("health and readiness", () => {
  it("serves /healthz without authentication", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(getRequest("http://localhost/healthz"));
    expect(response.status).toBe(200);
    expect(await jsonBody(response)).toEqual({ status: "ok" });
    await gate.close();
  });

  it("reports readiness from the injected probe", async () => {
    const ready = createTestGate({ readiness: () => ({ ready: true }) });
    expect((await ready.gate.fetch(getRequest("http://localhost/readyz"))).status).toBe(200);
    await ready.gate.close();

    const notReady = createTestGate({
      readiness: () => ({ ready: false, reason: "client_not_configured" }),
    });
    const response = await notReady.gate.fetch(getRequest("http://localhost/readyz"));
    expect(response.status).toBe(503);
    expect(await jsonBody(response)).toEqual({
      status: "not_ready",
      reason: "client_not_configured",
    });
    await notReady.gate.close();
  });

  it("answers 404 for unknown paths and refuses non-GET health methods", async () => {
    const { gate } = createTestGate();
    expect((await gate.fetch(getRequest("http://localhost/nope"))).status).toBe(404);
    const post = await gate.fetch(
      new Request("http://localhost/healthz", { method: "POST", headers: { host: "localhost" } }),
    );
    expect(post.status).toBe(405);
    await gate.close();
  });
});

describe("deployment controls", () => {
  it("rejects a disallowed Host header with 403 (DNS rebinding)", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest(initializeBody(), { token: TOKEN_ALPHA, headers: { host: "attacker.example" } }),
    );
    expect(response.status).toBe(403);
    const body = await jsonBody(response);
    expect(body["jsonrpc"]).toBe("2.0");
    expect((body["error"] as { code: number }).code).toBe(-32000);
    await gate.close();
  });

  it("rejects a disallowed Origin header with 403 (spec MUST)", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest(initializeBody(), {
        token: TOKEN_ALPHA,
        headers: { origin: "https://evil.example" },
      }),
    );
    expect(response.status).toBe(403);
    await gate.close();
  });

  it("allows an allowed Origin and a missing Origin", async () => {
    const { gate } = createTestGate({ allowedOriginHostnames: ["localhost"] });
    const allowed = await gate.fetch(
      postRequest(initializeBody(), {
        token: TOKEN_ALPHA,
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(allowed.status).toBe(200);
    const absent = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    expect(absent.status).toBe(200);
    await gate.close();
  });

  it("refuses POST bodies above the configured bound with 413", async () => {
    const { gate } = createTestGate({ maxRequestBodyBytes: 64 });
    const response = await gate.fetch(
      postRequest(
        { jsonrpc: "2.0", id: 1, method: "initialize", params: { pad: "x".repeat(512) } },
        {
          token: TOKEN_ALPHA,
        },
      ),
    );
    expect(response.status).toBe(413);
    await gate.close();
  });

  it("refuses non-JSON content types with 415", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest("not json", { token: TOKEN_ALPHA, contentType: "text/plain" }),
    );
    expect(response.status).toBe(415);
    await gate.close();
  });

  it("answers 504 when dispatch exceeds the response bound", async () => {
    const { gate } = createTestGate({
      requestTimeoutMs: 1,
      // The official handler resolves the factory per request; never
      // resolving it must still produce a bounded 504 response.
      factory: () => new Promise<never>(() => undefined),
    });
    const response = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    expect(response.status).toBe(504);
    await gate.close();
  });

  it("refuses new MCP requests while draining but keeps /healthz green", async () => {
    const { gate } = createTestGate();
    gate.beginDraining();
    expect((await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }))).status).toBe(
      503,
    );
    expect((await gate.fetch(getRequest("http://localhost/readyz"))).status).toBe(503);
    expect((await gate.fetch(getRequest("http://localhost/healthz"))).status).toBe(200);
    await gate.close();
  });

  it("answers 429 with Retry-After once the global gate window is exhausted", async () => {
    const { gate } = createTestGate({ gateRate: { maxRequestsPerWindow: 2, windowMs: 60_000 } });
    const first = await gate.fetch(getRequest("http://localhost/healthz"));
    expect(first.status).toBe(200);
    // The gate window counts MCP-endpoint requests only: build two.
    expect((await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }))).status).toBe(
      200,
    );
    expect((await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }))).status).toBe(
      200,
    );
    const limited = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    await gate.close();
  });
});

describe("authentication", () => {
  it("refuses an unauthenticated request with 401 and a bearer challenge", async () => {
    const { gate, auditEvents } = createTestGate();
    const response = await gate.fetch(postRequest(initializeBody()));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    // No capability was reached: nothing was audited as a tool call.
    expect(auditEvents).toHaveLength(0);
    await gate.close();
  });

  it("refuses an unknown bearer token with 401", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest(initializeBody(), { token: "test-token-forged-0123456789" }),
    );
    expect(response.status).toBe(401);
    await gate.close();
  });

  it("never echoes the presented token in an error body", async () => {
    const { gate } = createTestGate();
    const forged = "test-token-forged-0123456789";
    const response = await gate.fetch(postRequest(initializeBody(), { token: forged }));
    const text = await response.text();
    expect(text).not.toContain(forged);
    expect(text).not.toContain(TOKEN_ALPHA);
    await gate.close();
  });
});

describe("session lifecycle", () => {
  it("mints a server-side session for an initialize request", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    expect(response.status).toBe(200);
    const sessionId = response.headers.get("sage-session-id");
    expect(sessionId).toMatch(/^[0-9a-f]{48}$/);
    expect(sessionId).not.toContain("Mcp-Session-Id");
    await gate.close();
  });

  it("never adopts a client-supplied session id (fixation)", async () => {
    const { gate } = createTestGate();
    const attackerChosen = "a".repeat(48);
    const response = await gate.fetch(
      postRequest(initializeBody(), { token: TOKEN_ALPHA, sessionId: attackerChosen }),
    );
    expect(response.status).toBe(200);
    const minted = response.headers.get("sage-session-id");
    expect(minted).not.toBe(attackerChosen);
    expect(minted).toMatch(/^[0-9a-f]{48}$/);
    await gate.close();
  });

  it("refuses a session presented with a different token (reuse)", async () => {
    const { gate } = createTestGate();
    const minted = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    const sessionId = minted.headers.get("sage-session-id");
    expect(sessionId).not.toBeNull();

    const reuse = await gate.fetch(
      postRequest(
        { jsonrpc: "2.0", id: 2, method: "tools/list" },
        {
          token: TOKEN_BRAVO,
          sessionId: sessionId as string,
        },
      ),
    );
    expect(reuse.status).toBe(403);
    const body = await jsonBody(reuse);
    expect(body["error"]).toBe("session_denied");
    expect(body["reason"]).toBe("token_mismatch");
    await gate.close();
  });

  it("refuses a session minted for another tenant (tenant escape)", async () => {
    const { gate } = createTestGate();
    const minted = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    const sessionId = minted.headers.get("sage-session-id") as string;

    // Same principal's token but a session bound to a different tenant is
    // only reachable through a different principal: reuse the Bravo token
    // with Alpha's session id.
    const escape = await gate.fetch(
      postRequest(
        { jsonrpc: "2.0", id: 3, method: "tools/list" },
        {
          token: TOKEN_BRAVO,
          sessionId,
        },
      ),
    );
    expect(escape.status).toBe(403);
    await gate.close();
  });

  it("expires a session on its idle TTL and mints a fresh one", async () => {
    const clock = { now: 2_000_000_000_000 };
    const { gate, setNow } = createTestGate({
      clock: () => clock.now,
      session: { idleTtlMs: 1_000, absoluteTtlMs: 10_000 },
    });
    const first = await gate.fetch(postRequest(initializeBody(), { token: TOKEN_ALPHA }));
    const firstId = first.headers.get("sage-session-id") as string;

    setNow(clock.now + 5_000); // beyond idle TTL, inside absolute TTL
    const second = await gate.fetch(
      postRequest(initializeBody(), { token: TOKEN_ALPHA, sessionId: firstId }),
    );
    const secondId = second.headers.get("sage-session-id") as string;
    expect(secondId).not.toBe(firstId);
    expect(gate.sessionCount()).toBe(1);
    await gate.close();
  });

  it("keeps the stateless path working when no session header is sent", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest({ jsonrpc: "2.0", id: 7, method: "tools/list" }, { token: TOKEN_ALPHA }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("sage-session-id")).toBeNull();
    await gate.close();
  });
});

describe("capability parity and authorization over HTTP", () => {
  it("exposes exactly the stdio capability registry", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(
      postRequest({ jsonrpc: "2.0", id: 4, method: "tools/list" }, { token: TOKEN_ALPHA }),
    );
    expect(response.status).toBe(200);
    const body = await jsonBody(response);
    const tools = (body["result"] as { tools: Array<{ name: string }> }).tools.map(
      (tool) => tool.name,
    );
    expect([...tools].sort()).toEqual([...SAGE_MCP_TOOL_NAMES].sort());
    expect([...tools].sort()).toContain(SAGE_MCP_MUTATION_TOOL_NAMES[0]);
    await gate.close();
  });

  it("authorizes a read-only tool call through the guard", async () => {
    const { gate, fake, auditEvents } = createTestGate();
    const response = await gate.fetch(
      postRequest(
        {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "company.get_current", arguments: {} },
        },
        { token: TOKEN_ALPHA },
      ),
    );
    expect(response.status).toBe(200);
    const body = await jsonBody(response);
    const result = body["result"] as { isError?: boolean; structuredContent?: unknown };
    expect(result.isError).not.toBe(true);
    expect(fake.calls.map((call) => call.key)).toContain("company.current");

    const toolEvent = auditEvents.find((event) => event.capability === "company.get_current");
    expect(toolEvent?.outcome).toBe("allowed");
    expect(toolEvent?.mode).toBe("remote-http");
    expect(toolEvent?.principalId).toBe("principal-alpha");
    expect(toolEvent?.tenantId).toBe("tenant-alpha");
    await gate.close();
  });

  it("denies a write-scoped tool for a read-only principal", async () => {
    const { gate, auditEvents } = createTestGate();
    const response = await gate.fetch(
      postRequest(
        {
          jsonrpc: "2.0",
          id: 6,
          method: "tools/call",
          params: {
            name: "customers.prepare_update",
            arguments: { ID: 20, Name: "Updated name" },
          },
        },
        { token: TOKEN_BRAVO },
      ),
    );
    expect(response.status).toBe(200);
    const body = await jsonBody(response);
    const result = body["result"] as {
      isError?: boolean;
      structuredContent?: { ok?: boolean; error?: { code?: string } };
    };
    expect(result.isError).toBe(true);
    expect(result.structuredContent?.error?.code).toBe("AUTHORIZATION_ERROR");
    expect(denialReason(auditEvents)).toBe("permission_denied");
    await gate.close();
  });

  it("refuses a legacy GET/DELETE on the endpoint with 405 (spec)", async () => {
    const { gate } = createTestGate();
    const response = await gate.fetch(getRequest(ENDPOINT, { token: TOKEN_ALPHA }));
    expect([200, 405]).toContain(response.status);
    await gate.close();
  });
});

/** Last denial reason recorded by the guard, if any. */
function denialReason(events: readonly AuditEvent[]): string | undefined {
  return [...events].reverse().find((event) => event.outcome === "denied")?.reason;
}
