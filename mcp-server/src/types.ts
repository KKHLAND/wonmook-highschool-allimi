export interface DisclosureCatalogItem {
  categoryId: string;
  categoryName: string;
  gsUrl: string;
  gsHangmokCd: string;
  gsHangmokNo: string;
  gsHangmokNm: string;
  gsBuryuCd: string;
  jgBuryuCd: string;
  jgHangmokCd: string;
  jgGubun: string;
}

export interface SchoolBasicInfo {
  schoolName: string;
  hgCd: string;
  shlIdfCd: string;
  sdSchulCode: string;
  atptOfcdcScCode: string;
  establishmentType?: string; // 설립구분 (공립)
  establishmentForm?: string; // 설립유형 (단설)
  schoolCharacteristic?: string; // 학교특성 (일반고등학교)
  foundedDate?: string; // 설립일자
  phone?: string; // 대표번호
  fax?: string; // 팩스
  adminOfficePhone?: string; // 행정실
  teachersOfficePhone?: string; // 교무실
  address?: string; // 주소
  studentCountSummary?: string; // 학생수
  teacherCountSummary?: string; // 교원수
  gymSpace?: string; // 체육집회공간
  educationOffice?: string; // 관할교육청
  homepage?: string; // 홈페이지
  latitude?: number;
  longitude?: number;
  metaDescription?: string;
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

export interface SchoolOverviewData {
  syncedAt: string;
  basicInfo: SchoolBasicInfo;
  availableYears: string[];
  keyInfoCards: KeyInfoCard[];
  nearbySchools: NearbySchool[];
  catalog: DisclosureCatalogItem[];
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
  downloadParams: Record<string, string>;
  context?: string; // e.g., subject/grade/table row info where this file appeared
  sizeBytes?: number;
  localFilePath?: string;
  textFilePath?: string;
  extractionStatus?: 'extracted' | 'empty' | 'unsupported' | 'failed' | 'skipped';
  extractionError?: string;
  textLength?: number;
  textPreview?: string;
}

export interface DisclosureRoundData {
  roundKey: string; // e.g. "20263" or "20260" or "2026"
  year: string;
  chasu: string;
  label: string; // e.g. "(3차) 2026년 09월" or "2026년 07월 09일"
  fetchedAt: string;
  sourceUrl: string;
  hasData: boolean;
  noticeText?: string;
  disclosureMeta: Record<string, string>; // 공시항목 설명, 기준일, 담당자 등
  headings: string[];
  tables: ParsedTable[];
  textSections: string[];
  footnotes: string[];
  attachments: AttachmentRef[];
  markdown: string;
}

export interface DisclosureItemFile {
  item: DisclosureCatalogItem;
  syncedAt: string;
  availableRounds: Array<{
    value: string;
    year: string;
    chasu: string;
    label: string;
  }>;
  rounds: DisclosureRoundData[];
}

export interface MealEntry {
  date: string; // YYYYMMDD
  dateFormatted: string; // YYYY-MM-DD
  mealType: string; // 조식/중식/석식
  dishes: string[];
  calories?: string;
  originInfo?: string;
  nutritionInfo?: string;
}

export interface MealDataFile {
  syncedAt: string;
  fromYmd: string;
  toYmd: string;
  meals: MealEntry[];
}

export interface ScheduleEvent {
  date: string; // YYYYMMDD
  dateFormatted: string; // YYYY-MM-DD
  eventName: string;
  eventContent?: string;
  gradeTargets: string[];
  dayType?: string; // 공휴일/휴업일/해당없음
  academicYear?: string;
}

export interface ScheduleDataFile {
  syncedAt: string;
  fromYmd: string;
  toYmd: string;
  events: ScheduleEvent[];
}
