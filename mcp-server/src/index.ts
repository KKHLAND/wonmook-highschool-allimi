#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createWonmookMcpServer } from './server.js';

async function main() {
  const server = createWonmookMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[wonmook-highschool-mcp] Server running on stdio');
}

main().catch((err) => {
  console.error('[wonmook-highschool-mcp] Fatal error:', err);
  process.exit(1);
});
