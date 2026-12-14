import type {
  AssistantResponse,
  AttachmentContentResponse,
  AttachmentListItem,
  CatalogItem,
  DisclosureItemResponse,
  DisclosureRoundData,
  McpStatus,
  MealEntry,
  ScheduleEvent,
  SchoolOverviewData,
  SearchHit,
} from './types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `요청 실패 (${res.status})`);
  }
  return data as T;
}

export const api = {
  getOverview: () =>
    fetchJson<{
      overview: SchoolOverviewData;
      catalog: CatalogItem[];
      mcpMeta: { overviewMs: number; catalogMs: number };
    }>('/api/overview'),

  getMcpStatus: () => fetchJson<McpStatus>('/api/mcp/status'),

  reconnectMcp: (serverPath?: string) =>
    fetchJson<McpStatus>('/api/mcp/reconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverPath }),
    }),

  callMcpTool: (name: string, args: Record<string, unknown>) =>
    fetchJson<{
      text: string;
      isError: boolean;
      durationMs: number;
      logId: string;
      json: unknown;
    }>(`/api/mcp/tools/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ arguments: args }),
    }),

  readMcpResource: (uri: string) =>
    fetchJson<{
      uri: string;
      mimeType?: string;
      text: string;
      durationMs: number;
      logId: string;
    }>(`/api/mcp/resources?uri=${encodeURIComponent(uri)}`),

  getMcpPrompt: (name: string, args: Record<string, string>) =>
    fetchJson<{
      description?: string;
      messages: Array<{ role: string; text: string }>;
      durationMs: number;
      logId: string;
    }>(`/api/mcp/prompts/${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ arguments: args }),
    }),

  getDisclosure: (
    item: string,
    opts?: { year?: string; allRounds?: boolean; live?: boolean },
  ) => {
    const qs = new URLSearchParams();
    if (opts?.year) qs.set('year', opts.year);
    if (opts?.allRounds) qs.set('all_rounds', 'true');
    if (opts?.live) qs.set('live', 'true');
    const qStr = qs.toString();
    return fetchJson<{
      data: DisclosureItemResponse | DisclosureRoundData;
      live: boolean;
      durationMs: number;
    }>(`/api/disclosures/${encodeURIComponent(item)}${qStr ? `?${qStr}` : ''}`);
  },

  compareDisclosure: (item: string) =>
    fetchJson<{
      data: DisclosureItemResponse;
      markdown: string;
      durationMs: number;
    }>(`/api/disclosures/${encodeURIComponent(item)}/compare`),

  search: (params: {
    q: string;
    year?: string;
    category?: string;
    includeAttachments?: boolean;
    limit?: number;
  }) => {
    const qs = new URLSearchParams({ q: params.q });
    if (params.year) qs.set('year', params.year);
    if (params.category) qs.set('category', params.category);
    if (params.includeAttachments === false) qs.set('include_attachments', 'false');
    if (params.limit) qs.set('limit', String(params.limit));
    return fetchJson<{
      query: string;
      hits: SearchHit[];
      markdown: string;
      durationMs: number;
    }>(`/api/search?${qs.toString()}`);
  },

  listAttachments: (params?: {
    year?: string;
    item?: string;
    extension?: string;
    keyword?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', params.year);
    if (params?.item) qs.set('item', params.item);
    if (params?.extension) qs.set('extension', params.extension);
    if (params?.keyword) qs.set('keyword', params.keyword);
    if (params?.limit) qs.set('limit', String(params.limit));
    const qStr = qs.toString();
    return fetchJson<{
      totalMatched: number;
      items: AttachmentListItem[];
      durationMs: number;
    }>(`/api/attachments${qStr ? `?${qStr}` : ''}`);
  },

  getAttachmentContent: (id: string, offset = 0, limit = 16000) =>
    fetchJson<AttachmentContentResponse>(
      `/api/attachments/${encodeURIComponent(id)}?offset=${offset}&limit=${limit}`,
    ),

  getSchedule: (params?: { year?: string; month?: string; keyword?: string; live?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.year) qs.set('year', params.year);
    if (params?.month) qs.set('month', params.month);
    if (params?.keyword) qs.set('keyword', params.keyword);
    if (params?.live) qs.set('live', 'true');
    const qStr = qs.toString();
    return fetchJson<{
      syncedAt?: string;
      totalCount?: number;
      events?: ScheduleEvent[];
      live?: boolean;
      markdown?: string;
      durationMs: number;
    }>(`/api/schedule${qStr ? `?${qStr}` : ''}`);
  },

  getMeals: (params?: {
    date?: string;
    month?: string;
    keyword?: string;
    live?: boolean;
    fromDate?: string;
    toDate?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.month) qs.set('month', params.month);
    if (params?.keyword) qs.set('keyword', params.keyword);
    if (params?.live) qs.set('live', 'true');
    if (params?.fromDate) qs.set('from_date', params.fromDate);
    if (params?.toDate) qs.set('to_date', params.toDate);
    const qStr = qs.toString();
    return fetchJson<{
      syncedAt?: string;
      fromYmd?: string;
      toYmd?: string;
      totalCount?: number;
      meals?: MealEntry[];
      live?: boolean;
      markdown?: string;
      durationMs: number;
    }>(`/api/meals${qStr ? `?${qStr}` : ''}`);
  },

  askAssistant: (question: string, geminiApiKey?: string) =>
    fetchJson<AssistantResponse>('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, geminiApiKey }),
    }),

  syncSchoolinfo: (opts?: { items?: string[]; years?: string[]; download_attachments?: boolean }) =>
    fetchJson<{ text: string; isError: boolean; durationMs: number }>('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts ?? {}),
    }),
};
