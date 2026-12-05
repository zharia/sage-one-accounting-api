#!/usr/bin/env node
/**
 * Executable entry point for the Sage One Accounting MCP server.
 *
 * Configured as the `sage-one-accounting-mcp` bin in package.json.
 *
 * Transport selection (M009-S05; ADR-022):
 *
 * - **stdio** (default, unchanged behaviour) — local single-operator use;
 * - **Streamable HTTP** — when `SAGE_MCP_TRANSPORT=http` or `--http` is
 *   passed. Requires `SAGE_MCP_REMOTE_PRINCIPALS_FILE` and the usual
 *   `SAGE_*` variables and refuses to start otherwise (fail closed).
 *
 * `--help` prints the transport contract without starting anything.
 */
import { runHttpServer } from "./server/run-http.js";
import { runStdioServer } from "./server/run-stdio.js";

const args = new Set(process.argv.slice(2));

if (args.has("--help") || args.has("-h")) {
  console.error(`sage-one-accounting-mcp — Sage One Accounting MCP server

Usage:
  sage-one-accounting-mcp [--http]     serve MCP over Streamable HTTP
  sage-one-accounting-mcp              serve MCP over stdio (default)

Transports:
  stdio   local single-operator mode; configured by SAGE_COMPANY_ID and
          SAGE_API_KEY or SAGE_USERNAME/SAGE_PASSWORD (unchanged from
          previous releases).
  http    Streamable HTTP; additionally requires
          SAGE_MCP_REMOTE_PRINCIPALS_FILE (server-side bearer principals)
          and is normally fronted by a TLS reverse proxy. See
          docs/mcp/deployment.md for every variable.

Selecting http: set SAGE_MCP_TRANSPORT=http or pass --http.
`);
  process.exit(0);
}

const wantsHttp = args.has("--http") || process.env["SAGE_MCP_TRANSPORT"] === "http";

if (wantsHttp) {
  runHttpServer();
} else {
  runStdioServer();
}
