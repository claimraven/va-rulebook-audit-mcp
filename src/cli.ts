#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { buildServer } from "./server.js";

try {
  await buildServer().connect(new StdioServerTransport());
} catch {
  console.error("Could not start the Claim Raven VA Rulebook Audit MCP server.");
  process.exitCode = 1;
}
