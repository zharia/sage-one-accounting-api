/**
 * Packed MCP consumer test (M009-S05, task 7; DoD "packed consumer project
 * installs and launches both packages").
 *
 * Builds and packs **both** publishable artefacts exactly as they would be
 * released (`pnpm build` + `pnpm pack` for the SDK and the MCP package),
 * installs the two tarballs into a throwaway consumer project with pnpm,
 * and launches the documented `sage-one-accounting-mcp` stdio command from
 * `node_modules/.bin` — package name, `exports` map, `bin` entry and emitted
 * `dist/` only, never repository source imports.
 *
 * The consumer performs a real initialize handshake, lists the capability
 * registry and invokes a purely local tool. No network, no credentials,
 * no sockets in the assertion path.
 *
 * Distinct from `tests/live/` (WP008.4) and from the package's own
 * protocol tests (which run `dist/cli.js` from the repository).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const MCP_ROOT = join(REPO_ROOT, "packages", "mcp-server");
const CONSUMER_SCRIPT = join(REPO_ROOT, "tests/e2e/consumer/mcp-consumer.mjs");

let workDir: string;
let consumerDir: string;

function run(command: string, args: string[], cwd: string): string {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
}

/** Packs `cwd` and returns the tarball this pack produced (dir diff). */
function pack(cwd: string, destination: string): string {
  const before = new Set(readdirSync(destination));
  run("pnpm", ["pack", "--pack-destination", destination], cwd);
  const produced = readdirSync(destination).filter(
    (file) => file.endsWith(".tgz") && !before.has(file),
  );
  expect(produced, `pnpm pack in ${cwd} must produce exactly one new .tgz`).toHaveLength(1);
  return produced[0] as string;
}

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), "sage-mcp-e2e-"));
  const tarballDir = join(workDir, "tarball");
  consumerDir = join(workDir, "consumer");
  mkdirSync(tarballDir, { recursive: true });

  // 1. Build the publishable artefacts (dist/ may not exist yet).
  run("pnpm", ["build"], REPO_ROOT);
  run("pnpm", ["--filter", "@bytemoney/sage-one-accounting-mcp", "run", "build"], REPO_ROOT);

  // 2. Pack both packages — the same tarballs `changeset publish` uploads.
  const sdkTarball = pack(REPO_ROOT, tarballDir);
  const mcpTarball = pack(MCP_ROOT, tarballDir);

  // 3. Scaffold the consumer project.
  rmSync(consumerDir, { recursive: true, force: true });
  mkdirSync(consumerDir, { recursive: true });
  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify(
      {
        name: "sage-mcp-consumer",
        private: true,
        type: "module",
        // Pin the same pnpm the repository uses so the corepack shim in the
        // Nix shell resolves from cache instead of downloading.
        packageManager: "pnpm@11.26.0",
        dependencies: {
          "@bytemoney/sage-one-accounting-api": `file:${join(tarballDir, sdkTarball)}`,
          "@bytemoney/sage-one-accounting-mcp": `file:${join(tarballDir, mcpTarball)}`,
        },
      },
      null,
      2,
    ),
  );
  // pnpm 11 reads overrides from pnpm-workspace.yaml (not package.json):
  // pin the MCP package's `workspace:*`-rewritten dependency onto the
  // packed SDK tarball so the consumer never resolves it from a registry.
  writeFileSync(
    join(consumerDir, "pnpm-workspace.yaml"),
    [
      "overrides:",
      `  "@bytemoney/sage-one-accounting-api": "file:${join(tarballDir, sdkTarball)}"`,
      "",
    ].join("\n"),
  );
  run("pnpm", ["install"], consumerDir);

  // 4. Drop the consumer program into the consumer project.
  copyFileSync(CONSUMER_SCRIPT, join(consumerDir, "mcp-consumer.mjs"));
}, 600_000);

afterAll(() => {
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

describe("packed MCP consumer (M009-S05 task 7)", () => {
  it("installs both packed packages and launches the documented stdio command", () => {
    const result = spawnSync("node", ["mcp-consumer.mjs"], {
      cwd: consumerDir,
      encoding: "utf8",
      env: process.env,
      timeout: 60_000,
    });

    expect(result.stderr ?? "", "consumer must not write to stderr").toBe("");
    expect(result.stdout, "consumer must report success").toContain("MCP_CONSUMER_OK");
    expect(result.status, `consumer failed:\n${result.stdout}\n${result.stderr}`).toBe(0);
  }, 120_000);

  it("declares bin, exports, engines and resolves the SDK from the packed tarball", () => {
    const script = `
      const fs = require('fs');
      const mcp = require('./node_modules/@bytemoney/sage-one-accounting-mcp/package.json');
      const sdk = require('./node_modules/@bytemoney/sage-one-accounting-api/package.json');
      const virtual = fs.readdirSync('./node_modules/.pnpm')
        .find((entry) => entry.startsWith('@bytemoney+sage-one-accounting-mcp@'));
      const sdkLink = fs.readlinkSync(
        './node_modules/.pnpm/' + virtual + '/node_modules/@bytemoney/sage-one-accounting-api',
      );
      console.log(JSON.stringify({
        name: mcp.name,
        version: mcp.version,
        bin: mcp.bin,
        exports: mcp.exports,
        engines: mcp.engines,
        sdkRange: mcp.dependencies['@bytemoney/sage-one-accounting-api'],
        sdkVersion: sdk.version,
        sdkIsPackedTarball: sdkLink.includes('file+'),
      }));
    `;
    const raw = run("node", ["-e", script], consumerDir);
    const manifest = JSON.parse(raw.trim()) as {
      name: string;
      version: string;
      bin: Record<string, string>;
      exports: Record<string, unknown>;
      engines: { node: string };
      sdkRange: string;
      sdkVersion: string;
      sdkIsPackedTarball: boolean;
    };

    expect(manifest.name).toBe("@bytemoney/sage-one-accounting-mcp");
    expect(manifest.bin["sage-one-accounting-mcp"]).toBeTruthy();
    expect(manifest.exports["."]).toBeTruthy();
    expect(manifest.engines.node).toBe(">=24.0.0");
    // The MCP package's dependency on the SDK must be satisfied by the SDK
    // tarball packed in this run — not by a registry copy (compatibility
    // declaration, task 8).
    expect(manifest.sdkRange).toBeTruthy();
    expect(manifest.sdkVersion).toBe("0.2.0-next.0");
    expect(manifest.sdkIsPackedTarball).toBe(true);
  }, 30_000);
});
