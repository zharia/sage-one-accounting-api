/**
 * Packed-package consumer test (M008 WP008.6 §5.6.4).
 *
 * Strategy: pack the SDK exactly as it would publish (`pnpm build` +
 * `pnpm pack`), install the tarball into a throwaway consumer project with
 * pnpm, and execute a consumer-level program that imports the SDK *as a
 * package* — package name, `exports` map and emitted `dist/` only, never
 * repository source imports. The consumer drives authentication, a
 * representative domain service, response/request validation and typed error
 * propagation through a controlled mock transport (no network).
 *
 * This is distinct from `tests/live/` (WP008.4), which targets the real Sage
 * API, and from contract tests, which import source directly.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { beforeAll, afterAll, describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const CONSUMER_SCRIPT = join(REPO_ROOT, "tests/e2e/consumer/consumer.mjs");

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

beforeAll(() => {
  workDir = mkdtempSync(join(tmpdir(), "sage-e2e-"));
  consumerDir = join(workDir, "consumer");

  // 1. Build the publishable artefact (dist/ may not exist yet).
  run("pnpm", ["build"], REPO_ROOT);

  // 2. Pack it — the same tarball `changeset publish` would upload.
  const tarballDir = join(workDir, "tarball");
  run("pnpm", ["pack", "--pack-destination", tarballDir], REPO_ROOT);
  const tarball = readdirSync(tarballDir).find((file) => file.endsWith(".tgz"));
  expect(tarball, "pnpm pack must produce a .tgz").toBeTruthy();

  // 3. Scaffold a consumer project and install the tarball as a dependency.
  rmSync(consumerDir, { recursive: true, force: true });
  mkdirSync(consumerDir, { recursive: true });
  // pnpm needs a package.json in the target dir; write it directly.
  writeFileSync(
    join(consumerDir, "package.json"),
    JSON.stringify(
      {
        name: "sage-e2e-consumer",
        private: true,
        type: "module",
        // Pin the same pnpm the repository uses so the corepack shim in the
        // Nix shell resolves from cache instead of downloading.
        packageManager: "pnpm@11.26.0",
      },
      null,
      2,
    ),
  );
  run("pnpm", ["add", join(tarballDir, tarball as string)], consumerDir);

  // 4. Drop the consumer program into the consumer project.
  copyFileSync(CONSUMER_SCRIPT, join(consumerDir, "consumer.mjs"));
}, 300_000);

afterAll(() => {
  if (workDir) rmSync(workDir, { recursive: true, force: true });
});

describe("packed-package consumer (WP008.6 §5.6.4)", () => {
  it("installs, imports and exercises the SDK from the packed tarball", () => {
    const result = spawnSync("node", ["consumer.mjs"], {
      cwd: consumerDir,
      encoding: "utf8",
      env: process.env,
      timeout: 60_000,
    });

    expect(result.stderr ?? "", "consumer must not write to stderr").toBe("");
    expect(result.stdout, "consumer must report success").toContain("E2E_CONSUMER_OK");
    expect(result.status, `consumer failed:\n${result.stdout}\n${result.stderr}`).toBe(0);
  }, 120_000);
});
