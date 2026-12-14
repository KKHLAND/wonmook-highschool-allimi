export type AppTab =
  | 'overview'
  | 'disclosures'
  | 'documents'
  | 'schedule'
  | 'meals'
  | 'assistant'
  | 'mcp';

export interface SchoolBasicInfo {
  schoolName: string;
  hgCd: string;
  shlIdfCd: string;
  sdSchulCode: string;
  atptOfcdcScCode: string;
  establishmentType?: string;
  establishmentForm?: string;
  schoolCharacteristic?: string;
  foundedDate?: string;
  phone?: string;
  fax?: string;
  adminOfficePhone?: string;
  teachersOfficePhone?: string;
  address?: string;
  studentCountSummary?: string;
  teacherCountSummary?: string;
  gymSpace?: string;
  educationOffice?: string;
  homepage?: string;
  latitude?: number;
  longitude?: number;
  sourceUrl: string;
}

export interface KeyInfoCard {
  title: string;
  summaryText: string;
  metrics: Record<string, string | number>;
}

export interface NearbySchool {
  name: string;
  shlIdfCd?: string;
}

export interface CatalogItem {
  categoryId: string;
  categoryName: string;
  gsUrl: string;
  gsHangmokCd: string;
  gsHangmokNo: string;
  gsHangmokNm: string;
  years: string[];
  roundCount: number;
  attachmentCount: number;
  latestRoundLabel?: string;
  hasLatestData: boolean;
}

export interface SchoolOverviewData {
  syncedAt: string;
  basicInfo: SchoolBasicInfo;
  availableYears: string[];
  keyInfoCards: KeyInfoCard[];
  nearbySchools: NearbySchool[];
  stats: {
    totalCategories: number;
    totalItems: number;
    totalRoundsCollected: number;
    totalAttachments: number;
    extractedAttachments: number;
  };
}

export interface ParsedTable {
  title?: string;
  caption?: string;
  headers: string[];
  headerRows: string[][];
  rows: string[][];
  records: Record<string, string>[];
}

export interface AttachmentRef {
  id: string;
  gsHangmokCd: string;
  gsHangmokNo: string;
  gsHangmokNm: string;
  year: string;
  chasu: string;
  roundLabel: string;
  fileSeq: string;
  fileName: string;
  extension: string;
  downloadUrl: string;
  context?: string;
  sizeBytes?: number;
  extractionStatus?: string;
  textLength?: number;
  textPreview?: string;
}

export interface DisclosureRoundData {
  roundKey: string;
  year: string;
  chasu: string;
  label: string;
  fetchedAt: string;
  sourceUrl: string;
  hasData: boolean;
  noticeText?: string;
  disclosureMeta: Record<string, string>;
  headings: string[];
  tables: ParsedTable[];
  textSections: string[];
  footnotes: string[];
  attachments: AttachmentRef[];
  markdown: string;
}

export interface DisclosureItemResponse {
  item: {
    categoryId: string;
    categoryName: string;
    gsHangmokCd: string;
    gsHangmokNo: string;
    gsHangmokNm: string;
  };
  availableRounds: Array<{
    value: string;
    year: string;
    chasu: string;
    label: string;
  }>;
  rounds: DisclosureRoundData[];
}

export interface SearchHit {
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
}

export interface AttachmentListItem {
  id: string;
  roundLabel: string;
  itemNo: string;
  itemName: string;
  fileName: string;
  sizeLabel: string;
  extractionLabel: string;
  extension: string;
}

export interface AttachmentContentResponse {
  fileName: string;
  id: string;
  itemInfo: string;
  context?: string;
  downloadUrl: string;
  totalLength: number;
  nextOffset: number | null;
  text: string;
  offset: number;
  limit: number;
  durationMs: number;
}

export interface ScheduleEvent {
  date: string;
  dateFormatted: string;
  eventName: string;
  eventContent?: string;
  gradeTargets: string[];
  dayType?: string;
  academicYear?: string;
}

export interface MealEntry {
  date: string;
  dateFormatted: string;
  mealType: string;
  dishes: string[];
  calories?: string;
  originInfo?: string;
  nutritionInfo?: string;
}

export interface McpStatus {
  connected: boolean;
  transportMode?: 'stdio' | 'in-memory';
  isServerless?: boolean;
  remoteHttpEndpoint?: string;
  serverName: string;
  serverPath: string;
  connectedAt: string | null;
  lastError: string | null;
  stderr: string[];
  counts: {
    tools: number;
    resources: number;
    resourceTemplates: number;
    prompts: number;
  };
  tools: Array<{
    name: string;
    title?: string;
    description?: string;
    inputSchema: {
      type?: string;
      properties?: Record<
        string,
        {
          type?: string;
          description?: string;
          enum?: string[];
          default?: unknown;
        }
      >;
      required?: string[];
    };
  }>;
  resources: Array<{
    uri: string;
    name: string;
    title?: string;
    description?: string;
    mimeType?: string;
  }>;
  resourceTemplates: Array<{
    uriTemplate: string;
    name: string;
    title?: string;
    description?: string;
    mimeType?: string;
  }>;
  prompts: Array<{
    name: string;
    title?: string;
    description?: string;
    arguments?: Array<{ name: string; description?: string; required?: boolean }>;
  }>;
  callLogs: Array<{
    id: string;
    timestamp: string;
    kind: 'tool' | 'resource' | 'prompt';
    name: string;
    args?: Record<string, unknown>;
    durationMs: number;
    ok: boolean;
    error?: string;
    responseBytes: number;
  }>;
}

export interface AssistantResponse {
  mode: 'mcp-router' | 'gemini-mcp';
  answer: string;
  traces: Array<{
    tool: string;
    args: Record<string, unknown>;
    durationMs: number;
    summary: string;
  }>;
  references: Array<{
    type: 'disclosure' | 'attachment' | 'schedule' | 'meal';
    id: string;
    label: string;
    sublabel?: string;
  }>;
}
