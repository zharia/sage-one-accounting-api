/**
 * Test harness for driving the built MCP stdio executable
 * (`dist/cli.js`) over a real pipe, offline and without secrets.
 *
 * Deterministic by construction: event-driven waits with timeout guards
 * only; no sleeps, no network, no retries.
 */
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";

const CLI_PATH = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));

/** A JSON-RPC 2.0 response as observed on the wire. */
export interface WireResponse {
  readonly jsonrpc: string;
  readonly id?: number | string | null;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly code: number; readonly message: string };
}

/** Validated `initialize` result payload. */
export interface InitializeResult {
  readonly protocolVersion: string;
  readonly capabilities: Record<string, unknown>;
  readonly serverInfo: { readonly name: string; readonly version: string };
}

const REQUEST_TIMEOUT_MS = 10_000;

interface PipedStreams {
  readonly stdin: Writable;
  readonly stdout: Readable;
  readonly stderr: Readable;
}

function requirePipes(child: ChildProcess): PipedStreams {
  const { stdin, stdout, stderr } = child;
  if (stdin === null || stdout === null || stderr === null) {
    throw new Error("expected the MCP CLI to run with piped stdio");
  }
  return { stdin, stdout, stderr };
}

/**
 * Owns one `dist/cli.js` child process and exposes a minimal JSON-RPC
 * line client over its stdio pipes.
 */
export class StdioServerUnderTest {
  private readonly child: ChildProcess;
  private readonly stdin: Writable;
  private readonly stdout: Readable;
  private readonly stderrStream: Readable;
  private readonly pending = new Map<number, (response: WireResponse) => void>();
  private readonly exitPromise: Promise<{
    readonly code: number | null;
    readonly signal: NodeJS.Signals | null;
  }>;
  private buffer = "";
  private stderrBuffer = "";
  private nextId = 1;
  private exited = false;
  private readonly stderrWaiters: Array<{
    readonly needle: string;
    readonly resolve: () => void;
    readonly reject: (error: Error) => void;
  }> = [];

  /** stdout lines that were not valid JSON — must stay empty. */
  readonly nonJsonStdoutLines: string[] = [];
  /** Responses that matched no outstanding request — must stay empty. */
  readonly unsolicitedResponses: WireResponse[] = [];

  constructor() {
    // Strip every SAGE_* variable so spawned servers always run in the
    // unconfigured state regardless of the developer shell: deterministic
    // NOT_CONFIGURED behaviour, no credentials anywhere in test processes.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith("SAGE_")),
    );
    this.child = spawn(process.execPath, [CLI_PATH], { stdio: "pipe", env });
    const streams = requirePipes(this.child);
    this.stdin = streams.stdin;
    this.stdout = streams.stdout;
    this.stderrStream = streams.stderr;

    this.exitPromise = new Promise((resolve) => {
      this.child.on("exit", (code, signal) => {
        this.exited = true;
        resolve({ code, signal });
      });
    });

    this.stdout.on("data", (chunk: Buffer | string) => this.onStdout(chunk));
    this.stderrStream.on("data", (chunk: Buffer | string) => this.appendStderr(String(chunk)));
  }

  private appendStderr(text: string): void {
    this.stderrBuffer += text;
    for (let i = this.stderrWaiters.length - 1; i >= 0; i -= 1) {
      const waiter = this.stderrWaiters[i];
      if (waiter !== undefined && this.stderrBuffer.includes(waiter.needle)) {
        this.stderrWaiters.splice(i, 1);
        waiter.resolve();
      }
    }
  }

  /**
   * Resolves once the given text has appeared on stderr — used to wait for
   * the CLI's readiness marker before signalling it (deterministic; no
   * sleeps). Rejects on timeout.
   */
  waitForStderrContains(needle: string): Promise<void> {
    if (this.stderrBuffer.includes(needle)) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.stderrWaiters.indexOf(waiter);
        if (index !== -1) this.stderrWaiters.splice(index, 1);
        reject(new Error(`timed out waiting for stderr to contain: ${needle}`));
      }, REQUEST_TIMEOUT_MS);
      const waiter = {
        needle,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
        reject: (error: Error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
      this.stderrWaiters.push(waiter);
    });
  }

  get stderr(): string {
    return this.stderrBuffer;
  }

  private onStdout(chunk: Buffer | string): void {
    this.buffer += String(chunk);
    let newlineIndex = this.buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      const line = this.buffer.slice(0, newlineIndex);
      this.buffer = this.buffer.slice(newlineIndex + 1);
      newlineIndex = this.buffer.indexOf("\n");
      if (line.trim() === "") continue;
      let message: WireResponse;
      try {
        message = JSON.parse(line) as WireResponse;
      } catch {
        this.nonJsonStdoutLines.push(line);
        continue;
      }
      if (typeof message.id === "number") {
        const resolve = this.pending.get(message.id);
        if (resolve !== undefined) {
          this.pending.delete(message.id);
          resolve(message);
        } else {
          this.unsolicitedResponses.push(message);
        }
      } else {
        this.unsolicitedResponses.push(message);
      }
    }
  }

  /** Sends a JSON-RPC request and resolves with its response. */
  request(method: string, params?: Record<string, unknown>): Promise<WireResponse> {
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
      this.stdin.write(`${JSON.stringify(message)}\n`);
    });
  }

  /** Sends a JSON-RPC notification (no response expected). */
  notify(method: string, params?: Record<string, unknown>): void {
    const message: Record<string, unknown> = { jsonrpc: "2.0", method };
    if (params !== undefined) message["params"] = params;
    this.stdin.write(`${JSON.stringify(message)}\n`);
  }

  /** Writes raw bytes to the server's stdin (for malformed-input tests). */
  writeRaw(text: string): void {
    this.stdin.write(text);
  }

  /** Closes stdin (EOF), which the stdio binding treats as a shutdown request. */
  closeStdin(): void {
    this.stdin.end();
  }

  /** Resolves when the child process exits; rejects on timeout. */
  waitForExit(): Promise<{ readonly code: number | null; readonly signal: NodeJS.Signals | null }> {
    const timeout = new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("timed out waiting for the MCP CLI to exit")),
        REQUEST_TIMEOUT_MS,
      );
      // The timer must not keep the process alive after the child exits.
      this.child.on("exit", () => clearTimeout(timer));
    });
    return Promise.race([this.exitPromise, timeout]);
  }

  /** Sends SIGINT and resolves with the exit status. */
  async interruptAndWaitForExit(): Promise<{
    readonly code: number | null;
    readonly signal: NodeJS.Signals | null;
  }> {
    if (this.exited) return this.exitPromise;
    this.child.kill("SIGINT");
    return this.waitForExit();
  }

  /** Kills the child if it is still running (test cleanup). */
  async kill(): Promise<void> {
    if (this.exited) return;
    this.child.kill("SIGKILL");
    await this.exitPromise;
  }
}

/**
 * Completes the documented 2025-era `initialize` handshake (protocol
 * version 2025-11-25) and validates the result shape.
 */
export async function initializeLegacy(client: StdioServerUnderTest): Promise<InitializeResult> {
  const response = await client.request("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "mcp-protocol-tests", version: "0.0.0" },
  });
  if (response.error !== undefined) {
    throw new Error(`initialize failed: ${response.error.code} ${response.error.message}`);
  }
  const result = response.result;
  if (result === undefined) throw new Error("initialize returned no result");
  const { protocolVersion, capabilities, serverInfo } = result;
  if (typeof protocolVersion !== "string")
    throw new Error("initialize result has no protocolVersion string");
  if (capabilities === null || typeof capabilities !== "object" || Array.isArray(capabilities)) {
    throw new Error("initialize result has no capabilities object");
  }
  if (serverInfo === null || typeof serverInfo !== "object" || Array.isArray(serverInfo)) {
    throw new Error("initialize result has no serverInfo object");
  }
  const info = serverInfo as { name?: unknown; version?: unknown };
  if (typeof info.name !== "string" || typeof info.version !== "string") {
    throw new Error("initialize result serverInfo lacks name/version strings");
  }
  return {
    protocolVersion,
    capabilities: capabilities as Record<string, unknown>,
    serverInfo: { name: info.name, version: info.version },
  };
}

/** Performs the handshake and sends `notifications/initialized`. */
export async function initializeAndAcknowledge(
  client: StdioServerUnderTest,
): Promise<InitializeResult> {
  const result = await initializeLegacy(client);
  client.notify("notifications/initialized");
  return result;
}
