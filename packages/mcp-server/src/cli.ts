#!/usr/bin/env node
/**
 * Executable entry point for the Sage One Accounting MCP server (stdio).
 * Configured as the `sage-one-accounting-mcp` bin in package.json.
 */
import { runStdioServer } from "./server/run-stdio.js";

runStdioServer();
