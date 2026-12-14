import express from 'express';
import cors from 'cors';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createWonmookMcpServer } from '../../mcp-server/dist/server.js';
import { mcpBridge, sharedDataStore, type McpTransportMode } from './mcpClient.js';
import { runSmartAssistant } from './smartAssistant.js';

export const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Helper to parse search_schoolinfo markdown into structured hits while preserving raw markdown
function parseSearchMarkdown(md: string) {
  const hits: Array<{
    rank: number;
    sourceType: 'disclosure' | 'attachment';
    title: string;
    attachmentId?: string;
    itemNo?: string;
    itemName?: string;
    itemCode?: string;
    categoryName?: string;
    roundLabel?: string;
    snippet: string;
  }> = [];

  const blocks = md.split(/\n## (\d+)\.\s+/);
  for (let i = 1; i < blocks.length; i += 2) {
    const rank = Number(blocks[i]);
    const body = blocks[i + 1] ?? '';
    const lines = body.split('\n');
    const heading = lines[0]?.trim() ?? '';

    const snippetLine = lines.find((l) => l.startsWith('- **발췌**:'));
    const snippet = snippetLine ? snippetLine.replace(/^- \*\*발췌\*\*:\s*/, '').trim() : '';

    if (heading.startsWith('[첨부문서]')) {
      const title = heading.replace(/^\[첨부문서\]\s*/, '').trim();
      const attMatch = body.match(/첨부파일 ID\*\*:\s*`([^`]+)`/);
      const itemMatch = body.match(/공시항목\*\*:\s*\[([^\]]+)\]\s*([^(]+)\(([^/]+)\/\s*([^)]+)\)/);
      hits.push({
        rank,
        sourceType: 'attachment',
        title,
        attachmentId: attMatch?.[1],
        itemNo: itemMatch?.[1]?.trim(),
        itemName: itemMatch?.[2]?.trim(),
        categoryName: itemMatch?.[3]?.trim(),
        roundLabel: itemMatch?.[4]?.trim(),
        snippet,
      });
    } else if (heading.startsWith('[공시항목]')) {
      const m = heading.match(/^\[공시항목\]\s*\[([^\]]+)\]\s*(.+)$/);
      const metaMatch = body.match(/분류 \/ 차수\*\*:\s*([^/]+)\/\s*([^(]+)\(항목코드:\s*([^)]+)\)/);
      hits.push({
        rank,
        sourceType: 'disclosure',
        title: m ? `[${m[1]}] ${m[2]}` : heading,
        itemNo: m?.[1]?.trim(),
        itemName: m?.[2]?.trim(),
        categoryName: metaMatch?.[1]?.trim(),
        roundLabel: metaMatch?.[2]?.trim(),
        itemCode: metaMatch?.[3]?.trim(),
        snippet,
      });
    }
  }
  return hits;
}

// Helper to parse list_attachments markdown table
function parseAttachmentsTable(md: string) {
  const rows: Array<{
    id: string;
    roundLabel: string;
    itemNo: string;
    itemName: string;
    fileName: string;
    sizeLabel: string;
    extractionLabel: string;
    extension: string;
  }> = [];

  const totalMatch = md.match(/표시\s*(\d+)건\s*\/\s*전체 일치\s*(\d+)건/);
  const totalMatched = totalMatch ? Number(totalMatch[2]) : 0;

  for (const line of md.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cols = line
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cols.length < 6) continue;
    const id = cols[0].replace(/^`|`$/g, '');
    const roundLabel = cols[1];
    const itemMatch = cols[2].match(/^\[([^\]]+)\]\s*(.*)$/);
    const fileName = cols[3];
    const extMatch = fileName.match(/(\.[a-zA-Z0-9]+)$/);
    rows.push({
      id,
      roundLabel,
      itemNo: itemMatch?.[1] ?? '',
      itemName: itemMatch?.[2] ?? cols[2],
      fileName,
      sizeLabel: cols[4],
      extractionLabel: cols[5],
      extension: (extMatch?.[1] ?? '').toLowerCase(),
    });
  }

  return { totalMatched: totalMatched || rows.length, items: rows };
}

// Helper to parse get_attachment_content markdown
function parseAttachmentContent(md: string) {
  const sepMatch = md.match(/\n\n---\n/);
  const sepIdx = sepMatch?.index ?? -1;
  const headerPart = sepIdx >= 0 ? md.slice(0, sepIdx) : '';
  const bodyPart = sepIdx >= 0 ? md.slice(sepIdx + sepMatch![0].length) : md;

  const titleMatch = headerPart.match(/^#\s+(.+)$/m);
  const idMatch = headerPart.match(/첨부ID\*\*:\s*`([^`]+)`/);
  const itemMatch = headerPart.match(/공시항목\*\*:\s*(.+)$/m);
  const contextMatch = headerPart.match(/구분\/맥락\*\*:\s*(.+)$/m);
  const urlMatch = headerPart.match(/원본 다운로드 URL\*\*:\s*(.+)$/m);
  const lenMatch = headerPart.match(/전체 길이\*\*:\s*([\d,]+)자/);
  const nextOffsetMatch = headerPart.match(/다음 offset=(\d+)/);

  return {
    fileName: titleMatch?.[1]?.trim() ?? '',
    id: idMatch?.[1]?.trim() ?? '',
    itemInfo: itemMatch?.[1]?.trim() ?? '',
    context: contextMatch?.[1]?.trim(),
    downloadUrl: urlMatch?.[1]?.trim() ?? '',
    totalLength: lenMatch ? Number(lenMatch[1].replace(/,/g, '')) : bodyPart.length,
    nextOffset: nextOffsetMatch ? Number(nextOffsetMatch[1]) : null,
    text: bodyPart,
    rawMarkdown: md,
  };
}

// =========================================================================
// Remote Streamable HTTP MCP Endpoint (Stateless — works on Vercel & Local)
// =========================================================================

app.post('/api/mcp', async (req, res) => {
  const mcpServer = createWonmookMcpServer(sharedDataStore);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    mcpServer.close().catch(() => {});
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[api/mcp] Streamable HTTP error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Internal MCP server error',
        },
        id: null,
      });
    }
  }
});

app.get('/api/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed. Send JSON-RPC POST requests to /api/mcp.',
    },
    id: null,
  });
});

app.delete('/api/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Stateless MCP endpoint does not require session DELETE.' },
    id: null,
  });
});

// =========================================================================
// MCP Core Management Endpoints
// =========================================================================

app.get('/api/health', async (_req, res) => {
  try {
    await mcpBridge.ensureConnected();
    res.json({
      ok: true,
      mcpConnected: true,
      transportMode: mcpBridge.getTransportMode(),
      isServerless: Boolean(process.env.VERCEL),
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      mcpConnected: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});

app.get('/api/mcp/status', async (_req, res) => {
  try {
    const status = await mcpBridge.getStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/mcp/reconnect', async (req, res) => {
  try {
    const { serverPath, transportMode } = (req.body ?? {}) as {
      serverPath?: string;
      transportMode?: McpTransportMode;
    };
    const effectiveMode: McpTransportMode | undefined = process.env.VERCEL
      ? 'in-memory'
      : transportMode;
    await mcpBridge.reconnect(serverPath, effectiveMode);
    const status = await mcpBridge.getStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/mcp/tools/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const args = (req.body?.arguments ?? req.body ?? {}) as Record<string, unknown>;
    if (name === 'sync_schoolinfo' && process.env.VERCEL) {
      res.json({
        text: 'Vercel 서버리스 환경은 읽기 전용 파일시스템이므로 로컬 파일 동기화(sync_schoolinfo)를 직접 저장할 수 없습니다. 대신 각 조회 도구의 `live: true` 옵션을 사용하거나 GitHub Actions 정기 동기화를 이용해 주세요.',
        isError: true,
        durationMs: 0,
        logId: 'vercel-readonly',
        json: null,
      });
      return;
    }
    const result = await mcpBridge.callTool(name, args);
    let parsedJson: unknown = null;
    try {
      if (result.text.trim().startsWith('{') || result.text.trim().startsWith('[')) {
        parsedJson = JSON.parse(result.text);
      }
    } catch {
      parsedJson = null;
    }
    res.json({ ...result, json: parsedJson });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/mcp/resources', async (req, res) => {
  try {
    const uri = String(req.query.uri ?? '');
    if (!uri) {
      res.status(400).json({ error: 'uri 쿼리 파라미터가 필요합니다.' });
      return;
    }
    const result = await mcpBridge.readResource(uri);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/mcp/prompts/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const args = (req.body?.arguments ?? {}) as Record<string, string>;
    const result = await mcpBridge.getPrompt(name, args);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// =========================================================================
// High-Level Domain Endpoints (100% backed by real MCP Server calls)
// =========================================================================

app.get('/api/overview', async (_req, res) => {
  try {
    const [overviewRes, catalogRes] = await Promise.all([
      mcpBridge.callToolJson('get_school_overview', {}),
      mcpBridge.callToolJson('list_disclosure_categories', {}),
    ]);
    res.json({
      overview: overviewRes.data,
      catalog: catalogRes.data,
      mcpMeta: {
        overviewMs: overviewRes.durationMs,
        catalogMs: catalogRes.durationMs,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/disclosures/:item', async (req, res) => {
  try {
    const item = req.params.item;
    const year = req.query.year ? String(req.query.year) : undefined;
    const allRounds = req.query.all_rounds === 'true';
    const live = req.query.live === 'true';

    const args: Record<string, unknown> = {
      item,
      all_rounds: allRounds,
      live,
    };
    if (year) args.year = year;

    const result = await mcpBridge.callToolJson('get_disclosure_item', args);
    res.json({
      data: result.data,
      live,
      durationMs: result.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/disclosures/:item/compare', async (req, res) => {
  try {
    const item = req.params.item;
    const [structured, cmpMd] = await Promise.all([
      mcpBridge.callToolJson('get_disclosure_item', { item, all_rounds: true }),
      mcpBridge.callTool('compare_disclosure_years', { item }),
    ]);
    res.json({
      data: structured.data,
      markdown: cmpMd.text,
      durationMs: structured.durationMs + cmpMd.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const query = String(req.query.q ?? '').trim();
    if (!query) {
      res.json({ query: '', hits: [], markdown: '' });
      return;
    }
    const year = req.query.year ? String(req.query.year) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;
    const includeAttachments = req.query.include_attachments !== 'false';
    const limit = Math.min(Math.max(Number(req.query.limit || 20), 1), 50);

    const args: Record<string, unknown> = {
      query,
      include_attachments: includeAttachments,
      limit,
    };
    if (year) args.year = year;
    if (category) args.category = category;

    const result = await mcpBridge.callTool('search_schoolinfo', args);
    const hits = parseSearchMarkdown(result.text);
    res.json({
      query,
      hits,
      markdown: result.text,
      durationMs: result.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/attachments', async (req, res) => {
  try {
    const year = req.query.year ? String(req.query.year) : undefined;
    const item = req.query.item ? String(req.query.item) : undefined;
    const extension = req.query.extension ? String(req.query.extension) : undefined;
    const keyword = req.query.keyword ? String(req.query.keyword) : undefined;
    const limit = Math.min(Math.max(Number(req.query.limit || 250), 1), 300);

    const args: Record<string, unknown> = { limit };
    if (year) args.year = year;
    if (item) args.item = item;
    if (extension) args.extension = extension;
    if (keyword) args.keyword = keyword;

    const result = await mcpBridge.callTool('list_attachments', args);
    const parsed = parseAttachmentsTable(result.text);
    res.json({
      ...parsed,
      durationMs: result.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/attachments/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const offset = Math.max(Number(req.query.offset || 0), 0);
    const limit = Math.min(Math.max(Number(req.query.limit || 16000), 500), 50000);

    const result = await mcpBridge.callTool('get_attachment_content', {
      attachment_id: id,
      offset,
      limit,
    });
    if (result.isError) {
      res.status(404).json({ error: result.text });
      return;
    }
    const parsed = parseAttachmentContent(result.text);
    res.json({
      ...parsed,
      offset,
      limit,
      durationMs: result.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/schedule', async (req, res) => {
  try {
    const year = req.query.year ? String(req.query.year) : undefined;
    const month = req.query.month ? String(req.query.month) : undefined;
    const keyword = req.query.keyword ? String(req.query.keyword) : undefined;
    const live = req.query.live === 'true';

    if (live) {
      const fromDate = req.query.from_date
        ? String(req.query.from_date)
        : `${year ?? '2026'}-${(month ?? '01').padStart(2, '0')}-01`;
      const toDate = req.query.to_date
        ? String(req.query.to_date)
        : `${year ?? '2026'}-${(month ?? '12').padStart(2, '0')}-31`;
      const result = await mcpBridge.callTool('get_academic_schedule', {
        from_date: fromDate,
        to_date: toDate,
        ...(keyword ? { keyword } : {}),
        live: true,
      });
      res.json({ live: true, markdown: result.text, durationMs: result.durationMs });
      return;
    }

    const resource = await mcpBridge.readResource('wonmook://schedule');
    const parsed = JSON.parse(resource.text) as {
      syncedAt?: string;
      fromYmd?: string;
      toYmd?: string;
      events: Array<{
        date: string;
        dateFormatted: string;
        eventName: string;
        eventContent?: string;
        gradeTargets: string[];
        dayType?: string;
        academicYear?: string;
      }>;
    };

    let events = parsed.events ?? [];
    if (year) {
      events = events.filter((e) => e.date.startsWith(year));
    }
    if (month) {
      const mm = month.padStart(2, '0');
      events = events.filter((e) => e.date.slice(4, 6) === mm);
    }
    if (keyword) {
      const kw = keyword.toLowerCase();
      events = events.filter(
        (e) =>
          e.eventName.toLowerCase().includes(kw) ||
          (e.eventContent?.toLowerCase().includes(kw) ?? false),
      );
    }

    res.json({
      syncedAt: parsed.syncedAt,
      totalCount: parsed.events?.length ?? 0,
      events,
      durationMs: resource.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/meals', async (req, res) => {
  try {
    const date = req.query.date ? String(req.query.date).replace(/-/g, '') : undefined;
    const month = req.query.month ? String(req.query.month) : undefined;
    const keyword = req.query.keyword ? String(req.query.keyword) : undefined;
    const live = req.query.live === 'true';

    if (live) {
      const fromDate = req.query.from_date ? String(req.query.from_date) : date;
      const toDate = req.query.to_date ? String(req.query.to_date) : date;
      const result = await mcpBridge.callTool('get_school_meals', {
        ...(fromDate ? { from_date: fromDate } : {}),
        ...(toDate ? { to_date: toDate } : {}),
        ...(keyword ? { keyword } : {}),
        live: true,
      });
      res.json({ live: true, markdown: result.text, durationMs: result.durationMs });
      return;
    }

    const resource = await mcpBridge.readResource('wonmook://meals');
    const parsed = JSON.parse(resource.text) as {
      syncedAt?: string;
      fromYmd?: string;
      toYmd?: string;
      meals: Array<{
        date: string;
        dateFormatted: string;
        mealType: string;
        dishes: string[];
        calories?: string;
        originInfo?: string;
        nutritionInfo?: string;
      }>;
    };

    let meals = parsed.meals ?? [];
    if (date) {
      meals = meals.filter((m) => m.date === date);
    }
    if (month) {
      const ym = month.replace(/-/g, '');
      meals = meals.filter((m) => m.date.startsWith(ym));
    }
    if (keyword) {
      const kw = keyword.toLowerCase();
      meals = meals.filter((m) => m.dishes.some((d) => d.toLowerCase().includes(kw)));
    }

    res.json({
      syncedAt: parsed.syncedAt,
      fromYmd: parsed.fromYmd,
      toYmd: parsed.toYmd,
      totalCount: parsed.meals?.length ?? 0,
      meals,
      durationMs: resource.durationMs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/sync', async (req, res) => {
  if (process.env.VERCEL) {
    res.status(400).json({
      error:
        'Vercel 서버리스 환경은 읽기 전용 파일시스템입니다. 실시간 조회는 각 화면의 `실시간` 버튼을 이용하고, 전체 스냅샷 갱신은 GitHub Actions 동기화 워크플로를 이용해 주세요.',
    });
    return;
  }
  try {
    const body = (req.body ?? {}) as {
      items?: string[];
      years?: string[];
      download_attachments?: boolean;
      force_redownload?: boolean;
    };
    const result = await mcpBridge.callTool('sync_schoolinfo', {
      ...(body.items && body.items.length > 0 ? { items: body.items } : {}),
      ...(body.years && body.years.length > 0 ? { years: body.years } : {}),
      download_attachments: body.download_attachments ?? true,
      force_redownload: body.force_redownload ?? false,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/assistant', async (req, res) => {
  try {
    const { question, geminiApiKey } = (req.body ?? {}) as {
      question?: string;
      geminiApiKey?: string;
    };
    if (!question || !question.trim()) {
      res.status(400).json({ error: '질문을 입력해 주세요.' });
      return;
    }
    const result = await runSmartAssistant(mcpBridge, question, geminiApiKey);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

export default app;
