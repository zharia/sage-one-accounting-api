/**
 * In-process MCP session harness (M009-S02).
 *
 * Wires an `McpServer` to one end of an `InMemoryTransport` linked pair and
 * drives the other end as a minimal raw JSON-RPC client (the server package
 * ships no `Client` class, so requests are sent as plain JSON-RPC messages
 * and responses matched by id).
 *
 * Deterministic by construction: event-driven waits with timeout guards
 * only; no sleeps, no network, no spawned processes, no secrets.
 */
import type { JSONRPCMessage, McpServer } from "@modelcontextprotocol/server";
import { InMemoryTransport } from "@modelcontextprotocol/server";

const REQUEST_TIMEOUT_MS = 10_000;

/** A JSON-RPC response as observed over the linked transport. */
export interface WireResponse {
  readonly jsonrpc: string;
  readonly id?: number | string | null;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/**
 * A connected in-memory client session against a live `McpServer`.
 *
 * Completes the documented `initialize` handshake on creation, then exposes
 * `request`/`notify` for arbitrary JSON-RPC methods.
 */
export class InMemorySession {
  private readonly clientTransport: InMemoryTransport;
  private readonly pending = new Map<number, (response: WireResponse) => void>();
  private nextId = 1;
  private closed = false;
  /** Responses that matched no outstanding request — must stay empty. */
  readonly unsolicitedResponses: WireResponse[] = [];

  private constructor(clientTransport: InMemoryTransport) {
    this.clientTransport = clientTransport;
    clientTransport.onmessage = (message: JSONRPCMessage) => this.onMessage(message);
  }

  /**
   * Connects `server` to a linked in-memory transport and completes the
   * `initialize` handshake (`notifications/initialized` is sent too).
   *
   * @param server - Server built by `createSageMcpServer`.
   * @returns A ready-to-use session.
   */
  static async connect(server: McpServer): Promise<InMemorySession> {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const session = new InMemorySession(clientTransport);
    await server.connect(serverTransport);
    await clientTransport.start();

    const init = await session.request("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "mcp-in-memory-tests", version: "0.0.0" },
    });
    if (init.error !== undefined) {
      throw new Error(`initialize failed: ${init.error.code} ${init.error.message}`);
    }
    session.notify("notifications/initialized");
    return session;
  }

  private onMessage(message: JSONRPCMessage): void {
    const response = message as WireResponse;
    if (typeof response.id === "number") {
      const resolve = this.pending.get(response.id);
      if (resolve !== undefined) {
        this.pending.delete(response.id);
        resolve(response);
        return;
      }
    }
    this.unsolicitedResponses.push(response);
  }

  /** Sends a JSON-RPC request and resolves with its response. */
  request(method: string, params?: Record<string, unknown>): Promise<WireResponse> {
    if (this.closed) return Promise.reject(new Error("session closed"));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise<WireResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new Error(`timed out after ${REQUEST_TIMEOUT_MS}ms waiting for response to ${method}`),
        );
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, (response) => {
        clearTimeout(timer);
        resolve(response);
      });
      const message: Record<string, unknown> = { jsonrpc: "2.0", id, method };
      if (params !== undefined) message["params"] = params;
      void this.clientTransport
        .send(message as unknown as JSONRPCMessage)
        .catch((error: unknown) => {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
  }

  /** Sends a JSON-RPC notification (no response expected). */
  notify(method: string, params?: Record<string, unknown>): void {
    const message: Record<string, unknown> = { jsonrpc: "2.0", method };
    if (params !== undefined) message["params"] = params;
    void this.clientTransport.send(message as unknown as JSONRPCMessage);
  }

  /** Closes both ends of the linked pair. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.clientTransport.close();
  }
}
