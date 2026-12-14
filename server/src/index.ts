import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app } from './app.js';
import { mcpBridge } from './mcpClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3100);

// Serve built client locally when running `npm start`
const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

const server = app.listen(PORT, async () => {
  console.log(`[wonmook-app-server] Listening on http://localhost:${PORT}`);
  try {
    await mcpBridge.ensureConnected();
    console.log(
      `[wonmook-app-server] Connected to MCP server (${mcpBridge.getTransportMode()}): ${mcpBridge.getServerPath()}`,
    );
  } catch (err) {
    console.error('[wonmook-app-server] Initial MCP connection error:', err);
  }
});

async function shutdown() {
  await mcpBridge.disconnect();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
