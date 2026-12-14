import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveProjectRoot(): string {
  const candidates = [
    process.env.WONMOOK_MCP_ROOT,
    path.resolve(__dirname, '..'),
    path.resolve(process.cwd(), 'mcp-server'),
    process.cwd(),
  ].filter(Boolean) as string[];

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'data', 'overview.json'))) {
      return dir;
    }
  }
  return path.resolve(__dirname, '..');
}

export const PROJECT_ROOT = resolveProjectRoot();
export const DATA_DIR = path.join(PROJECT_ROOT, 'data');
export const DISCLOSURES_DIR = path.join(DATA_DIR, 'disclosures');
export const ATTACHMENTS_TEXT_DIR = path.join(DATA_DIR, 'attachments-text');
export const ATTACHMENTS_FILES_DIR = path.join(DATA_DIR, 'files');

export const SCHOOLINFO_ORIGIN = 'https://www.schoolinfo.go.kr';
export const WONMOOK_HG_CD = 'B100005364';
export const WONMOOK_DEFAULT_SHL_IDF_CD = 'c764ee83-d85c-4315-ac07-fd28c83d2463';
export const WONMOOK_SCHOOL_NAME = '원묵고등학교';
export const WONMOOK_DEFAULT_SD_SCHUL_CODE = '7010805';
export const WONMOOK_DEFAULT_ATPT_CODE = 'B10';

export const CATEGORY_MAP: Record<string, string> = {
  '1': '교육활동',
  '2': '교육여건',
  '3': '학생현황',
  '4': '교원현황',
  '5': '예결산현황',
  '6': '학업성취사항',
};
