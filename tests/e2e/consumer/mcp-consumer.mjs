/**
 * MCP packed-consumer program (M009-S05, task 7).
 *
 * Runs inside a throwaway project that installed the packed MCP and SDK
 * tarballs with pnpm. It launches the documented stdio command
 * (`sage-one-accounting-mcp`) as a child process and drives the JSON-RPC
 * handshake over its pipes:
 *
 *   initialize → notifications/initialized → tools/list →
 *   tools/call operations.get
 *
 * `operations.get` is a **local** read: with no prepared operation it must
 * answer the stable `OPERATION_NOT_FOUND` envelope, which proves the whole
 * path — bin, package exports, server factory, capability registry, guard,
 * error mapping — without any network call and without credentials.
 *
 * Offline by construction: no sockets, no sleeps (event-driven waits with
 * timeout guards only), no real secrets.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const REQUEST_TIMEOUT_MS = 15_000;
const CLI_BIN = join(process.cwd(), "node_modules", ".bin", "sage-one-accounting-mcp");

const UNKNOWN_OPERATION = "11111111-1111-4111-8111-111111111111";

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

if (!existsSync(CLI_BIN)) {
  fail(`missing installed bin: ${CLI_BIN}`);
}

const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("SAGE_")),
);
// Fully configured, entirely fake local configuration: the server must
// start, list capabilities and answer a local operation lookup without
// contacting anything.
env["SAGE_COMPANY_ID"] = "1";
env["SAGE_API_KEY"] = "consumer-test-api-key-000000000000";

const child = spawn(CLI_BIN, [], { stdio: "pipe", env });
let stdoutBuffer = "";
let stderrBuffer = "";
const pending = new Map();
let nextId = 1;

child.stdout.on("data", (chunk) => {
  stdoutBuffer += String(chunk);
  let index = stdoutBuffer.indexOf("\n");
  while (index !== -1) {
    const line = stdoutBuffer.slice(0, index);
    stdoutBuffer = stdoutBuffer.slice(index + 1);
    index = stdoutBuffer.indexOf("\n");
    if (line.trim() === "") continue;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      fail(`non-JSON line on stdout: ${line.slice(0, 200)}`);
    }
    if (message.id !== undefined && pending.has(message.id)) {
      const resolve = pending.get(message.id);
      pending.delete(message.id);
      resolve(message);
    }
  }
});
child.stderr.on("data", (chunk) => {
  stderrBuffer += String(chunk);
});

function request(method, params) {
  const id = nextId;
  nextId += 1;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`timed out waiting for ${method}`));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, (message) => {
      clearTimeout(timer);
      resolve(message);
    });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

function notify(method, params) {
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
}

async function main() {
  const initialized = await request("initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "mcp-packed-consumer", version: "0.0.0" },
  });
  if (initialized.error) fail(`initialize failed: ${JSON.stringify(initialized.error)}`);
  if (initialized.result?.serverInfo?.name !== "sage-one-accounting-mcp") {
    fail(`unexpected serverInfo: ${JSON.stringify(initialized.result?.serverInfo)}`);
  }
  notify("notifications/initialized", {});

  const tools = await request("tools/list", {});
  if (tools.error) fail(`tools/list failed: ${JSON.stringify(tools.error)}`);
  const names = (tools.result?.tools ?? []).map((tool) => tool.name).sort();
  if (!names.includes("company.get_current") || !names.includes("operations.get")) {
    fail(`capability registry incomplete: ${JSON.stringify(names)}`);
  }

  const call = await request("tools/call", {
    name: "operations.get",
    arguments: { operationId: UNKNOWN_OPERATION },
  });
  if (call.error) fail(`tools/call failed: ${JSON.stringify(call.error)}`);
  const payload = call.result?.structuredContent;
  if (call.result?.isError !== true || payload?.error?.code !== "OPERATION_NOT_FOUND") {
    fail(`expected OPERATION_NOT_FOUND, got: ${JSON.stringify(call.result)}`);
  }

  child.stdin.end();
  await new Promise((resolve) => child.on("exit", resolve));

  if (stderrBuffer.includes("API_KEY") && stderrBuffer.includes(env["SAGE_API_KEY"])) {
    fail("credentials leaked to stderr");
  }

  process.stdout.write(
    `MCP_CONSUMER_OK tools=${names.length} operation_code=${payload.error.code}\n`,
  );
}

main().catch((error) => fail(`consumer failed: ${error?.message ?? error}`));
