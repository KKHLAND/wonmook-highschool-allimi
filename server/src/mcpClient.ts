import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createWonmookMcpServer } from '../../mcp-server/dist/server.js';
import { WonmookDataStore } from '../../mcp-server/dist/store/data-store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_MCP_SERVER_PATH = path.resolve(
  __dirname,
  '..',
  '..',
  'mcp-server',
  'dist',
  'index.js',
);

export type McpTransportMode = 'stdio' | 'in-memory';

export const sharedDataStore = new WonmookDataStore();

export interface McpCallLogEntry {
  id: string;
  timestamp: string;
  kind: 'tool' | 'resource' | 'prompt';
  name: string;
  args?: Record<string, unknown>;
  durationMs: number;
  ok: boolean;
  error?: string;
  responseBytes: number;
}

export interface McpToolInfo {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface McpResourceInfo {
  uri: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

export interface McpTemplateInfo {
  uriTemplate: string;
  name: string;
  title?: string;
  description?: string;
  mimeType?: string;
}

export interface McpPromptInfo {
  name: string;
  title?: string;
  description?: string;
  arguments?: Array<{ name: string; description?: string; required?: boolean }>;
}

function resolveDefaultTransportMode(): McpTransportMode {
  if (process.env.MCP_TRANSPORT === 'memory' || process.env.MCP_TRANSPORT === 'in-memory') {
    return 'in-memory';
  }
  if (process.env.MCP_TRANSPORT === 'stdio') {
    return 'stdio';
  }
  return process.env.VERCEL ? 'in-memory' : 'stdio';
}

export class WonmookMcpBridge {
  private client: Client | null = null;
  private stdioTransport: StdioClientTransport | null = null;
  private inMemoryServer: McpServer | null = null;
  private connecting: Promise<void> | null = null;
  private serverPath: string;
  private transportMode: McpTransportMode;
  private connectedAt: string | null = null;
  private lastError: string | null = null;
  private stderrLines: string[] = [];
  private tools: McpToolInfo[] = [];
  private staticResources: McpResourceInfo[] = [];
  private resourceTemplates: McpTemplateInfo[] = [];
  private prompts: McpPromptInfo[] = [];
  private callLogs: McpCallLogEntry[] = [];
  private callSeq = 0;

  constructor(
    serverPath = process.env.WONMOOK_MCP_SERVER_PATH || DEFAULT_MCP_SERVER_PATH,
    transportMode: McpTransportMode = resolveDefaultTransportMode(),
  ) {
    this.serverPath = serverPath;
    this.transportMode = transportMode;
  }

  getServerPath(): string {
    return this.serverPath;
  }

  getTransportMode(): McpTransportMode {
    return this.transportMode;
  }

  async ensureConnected(): Promise<Client> {
    if (this.client) return this.client;
    if (!this.connecting) {
      this.connecting = this.connectInternal().finally(() => {
        this.connecting = null;
      });
    }
    await this.connecting;
    if (!this.client) {
      throw new Error(this.lastError || 'MCP 서버에 연결하지 못했습니다.');
    }
    return this.client;
  }

  private async connectInternal(): Promise<void> {
    await this.disconnect();
    this.lastError = null;
    this.stderrLines = [];

    const client = new Client({
      name: 'wonmook-highschool-web-app',
      version: '1.0.0',
    });

    let connectedStdio: StdioClientTransport | null = null;
    let connectedInMem: McpServer | null = null;

    try {
      if (this.transportMode === 'in-memory') {
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        const mcpServer = createWonmookMcpServer(sharedDataStore);
        await mcpServer.connect(serverTransport);
        await client.connect(clientTransport);
        connectedInMem = mcpServer;
      } else {
        const transport = new StdioClientTransport({
          command: process.execPath,
          args: [this.serverPath],
          stderr: 'pipe',
        });

        if (transport.stderr) {
          transport.stderr.on('data', (chunk: Buffer) => {
            const line = chunk.toString('utf8').trim();
            if (line) {
              this.stderrLines.push(line);
              if (this.stderrLines.length > 40) this.stderrLines.shift();
            }
          });
        }

        transport.onclose = () => {
          if (this.client === client) {
            this.client = null;
            this.stdioTransport = null;
          }
        };

        transport.onerror = (err) => {
          this.lastError = err instanceof Error ? err.message : String(err);
        };

        await client.connect(transport);
        connectedStdio = transport;
      }

      const [toolsRes, resourcesRes, templatesRes, promptsRes] = await Promise.all([
        client.listTools(),
        client.listResources(),
        client.listResourceTemplates(),
        client.listPrompts(),
      ]);

      this.tools = toolsRes.tools.map((t) => ({
        name: t.name,
        title: (t as { title?: string }).title,
        description: t.description,
        inputSchema: (t.inputSchema ?? {}) as Record<string, unknown>,
      }));

      this.staticResources = resourcesRes.resources
        .filter(
          (r) =>
            r.uri === 'wonmook://overview' ||
            r.uri === 'wonmook://catalog' ||
            r.uri === 'wonmook://schedule' ||
            r.uri === 'wonmook://meals',
        )
        .filter((r, idx, arr) => arr.findIndex((x) => x.uri === r.uri) === idx)
        .map((r) => ({
          uri: r.uri,
          name: r.name,
          title: (r as { title?: string }).title,
          description: r.description,
          mimeType: r.mimeType,
        }));

      this.resourceTemplates = templatesRes.resourceTemplates.map((t) => ({
        uriTemplate: t.uriTemplate,
        name: t.name,
        title: (t as { title?: string }).title,
        description: t.description,
        mimeType: t.mimeType,
      }));

      this.prompts = promptsRes.prompts.map((p) => ({
        name: p.name,
        title: (p as { title?: string }).title,
        description: p.description,
        arguments: p.arguments,
      }));

      this.stdioTransport = connectedStdio;
      this.inMemoryServer = connectedInMem;
      this.client = client;
      this.connectedAt = new Date().toISOString();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      try {
        await client.close();
      } catch {
        // ignore
      }
      try {
        await connectedStdio?.close();
      } catch {
        // ignore
      }
      try {
        await connectedInMem?.close();
      } catch {
        // ignore
      }
      await this.disconnect();
      throw err;
    }
  }

  async reconnect(newServerPath?: string, mode?: McpTransportMode): Promise<void> {
    if (mode) {
      this.transportMode = mode;
    }
    if (newServerPath && newServerPath.trim()) {
      this.serverPath = path.resolve(newServerPath.trim());
    }
    await this.connectInternal();
  }

  async disconnect(): Promise<void> {
    const oldClient = this.client;
    const oldStdio = this.stdioTransport;
    const oldInMem = this.inMemoryServer;
    this.client = null;
    this.stdioTransport = null;
    this.inMemoryServer = null;
    try {
      await oldClient?.close();
    } catch {
      // ignore
    }
    try {
      await oldStdio?.close();
    } catch {
      // ignore
    }
    try {
      await oldInMem?.close();
    } catch {
      // ignore
    }
  }

  private pushLog(entry: Omit<McpCallLogEntry, 'id' | 'timestamp'>): McpCallLogEntry {
    const full: McpCallLogEntry = {
      id: `mcp-${++this.callSeq}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.callLogs.unshift(full);
    if (this.callLogs.length > 60) {
      this.callLogs.pop();
    }
    return full;
  }

  async callTool(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<{ text: string; isError: boolean; durationMs: number; logId: string }> {
    const start = Date.now();
    try {
      const client = await this.ensureConnected();
      const result = await client.callTool({ name, arguments: args });
      const content = (result.content ?? []) as Array<{ type: string; text?: string }>;
      const text = content
        .filter((c) => c.type === 'text')
        .map((c) => c.text ?? '')
        .join('\n');
      const durationMs = Date.now() - start;
      const isError = Boolean(result.isError);
      const log = this.pushLog({
        kind: 'tool',
        name,
        args,
        durationMs,
        ok: !isError,
        error: isError ? text.slice(0, 200) : undefined,
        responseBytes: Buffer.byteLength(text, 'utf8'),
      });
      return { text, isError, durationMs, logId: log.id };
    } catch (err) {
      const durationMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog({
        kind: 'tool',
        name,
        args,
        durationMs,
        ok: false,
        error: msg,
        responseBytes: 0,
      });
      throw err;
    }
  }

  async callToolJson<T = unknown>(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<{ data: T; durationMs: number; logId: string }> {
    const res = await this.callTool(name, { ...args, format: 'json' });
    if (res.isError) {
      throw new Error(res.text || `MCP 도구 ${name} 호출 오류`);
    }
    return {
      data: JSON.parse(res.text) as T,
      durationMs: res.durationMs,
      logId: res.logId,
    };
  }

  async readResource(uri: string): Promise<{
    uri: string;
    mimeType?: string;
    text: string;
    durationMs: number;
    logId: string;
  }> {
    const start = Date.now();
    try {
      const client = await this.ensureConnected();
      const res = await client.readResource({ uri });
      const first = res.contents[0] as { uri: string; mimeType?: string; text?: string } | undefined;
      const text = first?.text ?? '';
      const durationMs = Date.now() - start;
      const log = this.pushLog({
        kind: 'resource',
        name: uri,
        durationMs,
        ok: true,
        responseBytes: Buffer.byteLength(text, 'utf8'),
      });
      return {
        uri: first?.uri ?? uri,
        mimeType: first?.mimeType,
        text,
        durationMs,
        logId: log.id,
      };
    } catch (err) {
      const durationMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog({
        kind: 'resource',
        name: uri,
        durationMs,
        ok: false,
        error: msg,
        responseBytes: 0,
      });
      throw err;
    }
  }

  async getPrompt(
    name: string,
    args: Record<string, string> = {},
  ): Promise<{
    description?: string;
    messages: Array<{ role: string; text: string }>;
    durationMs: number;
    logId: string;
  }> {
    const start = Date.now();
    try {
      const client = await this.ensureConnected();
      const res = await client.getPrompt({ name, arguments: args });
      const messages = res.messages.map((m) => ({
        role: m.role,
        text: m.content.type === 'text' ? m.content.text : JSON.stringify(m.content),
      }));
      const totalBytes = Buffer.byteLength(messages.map((m) => m.text).join('\n'), 'utf8');
      const durationMs = Date.now() - start;
      const log = this.pushLog({
        kind: 'prompt',
        name,
        args,
        durationMs,
        ok: true,
        responseBytes: totalBytes,
      });
      return {
        description: res.description,
        messages,
        durationMs,
        logId: log.id,
      };
    } catch (err) {
      const durationMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : String(err);
      this.pushLog({
        kind: 'prompt',
        name,
        args,
        durationMs,
        ok: false,
        error: msg,
        responseBytes: 0,
      });
      throw err;
    }
  }

  async getStatus() {
    try {
      await this.ensureConnected();
    } catch {
      // status reports disconnected error gracefully
    }
    return {
      connected: Boolean(this.client),
      transportMode: this.transportMode,
      isServerless: Boolean(process.env.VERCEL),
      remoteHttpEndpoint: '/api/mcp',
      serverName: 'wonmook-highschool-schoolinfo',
      serverPath:
        this.transportMode === 'in-memory'
          ? 'in-memory://wonmook-highschool'
          : this.serverPath,
      connectedAt: this.connectedAt,
      lastError: this.lastError,
      stderr: this.stderrLines,
      counts: {
        tools: this.tools.length,
        resources: this.staticResources.length,
        resourceTemplates: this.resourceTemplates.length,
        prompts: this.prompts.length,
      },
      tools: this.tools,
      resources: this.staticResources,
      resourceTemplates: this.resourceTemplates,
      prompts: this.prompts,
      callLogs: this.callLogs,
    };
  }
}

export const mcpBridge = new WonmookMcpBridge();
