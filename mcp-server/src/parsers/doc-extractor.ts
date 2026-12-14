import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import CFB from 'cfb';
import AdmZip from 'adm-zip';
import * as XLSX from 'xlsx';
import * as cheerio from 'cheerio';
import { PROJECT_ROOT } from '../constants.js';

export interface ExtractionResult {
  status: 'extracted' | 'empty' | 'unsupported' | 'failed';
  text: string;
  error?: string;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extract UTF-16LE text from HWP 5.x binary buffer using OLE2 CFB + zlib.
 * Handles normal HWP5 files (BodyText/Section*) and falls back to PrvText for encrypted/distribution files.
 */
function extractHwpText(buffer: Buffer): string {
  const container = CFB.read(buffer, { type: 'buffer' });

  const findEntry = (target: string) =>
    container.FileIndex.find((e) => e.name.toLowerCase() === target.toLowerCase()) ??
    CFB.find(container, target);

  // Read FileHeader flags
  const headerEntry = findEntry('FileHeader') ?? CFB.find(container, '/FileHeader');
  let isCompressed = true;
  let isEncrypted = false;
  let isDistribution = false;

  if (headerEntry && headerEntry.content && headerEntry.content.length >= 40) {
    const headerBuf = Buffer.from(headerEntry.content as Uint8Array);
    const flags = headerBuf.readUInt32LE(36);
    isCompressed = Boolean(flags & 0x01);
    isEncrypted = Boolean(flags & 0x02);
    isDistribution = Boolean(flags & 0x04);
  }

  const sections: Array<{ index: number; content: Uint8Array }> = [];
  for (let i = 0; i < container.FullPaths.length; i++) {
    const fullPath = container.FullPaths[i];
    const match = fullPath.match(/BodyText\/Section(\d+)$/i);
    if (match) {
      const entry = container.FileIndex[i];
      if (entry && entry.content && entry.content.length > 0) {
        sections.push({
          index: Number(match[1]),
          content: entry.content as Uint8Array,
        });
      }
    }
  }
  sections.sort((a, b) => a.index - b.index);

  const extractedParts: string[] = [];

  if (!isEncrypted && !isDistribution && sections.length > 0) {
    for (const section of sections) {
      let data = Buffer.from(section.content);
      if (isCompressed) {
        try {
          data = zlib.inflateRawSync(data);
        } catch {
          try {
            data = zlib.inflateSync(data);
          } catch {
            // Keep raw if not actually compressed
          }
        }
      }
      const sectionText = parseHwp5SectionRecords(data);
      if (sectionText) extractedParts.push(sectionText);
    }
  }

  let result = normalizeExtractedText(extractedParts.join('\n\n'));

  // Fallback to PrvText (always plain UTF-16LE preview text in HWP5)
  if (!result) {
    const prvEntry = findEntry('PrvText') ?? CFB.find(container, '/PrvText');
    if (prvEntry && prvEntry.content && prvEntry.content.length > 0) {
      const prvBuf = Buffer.from(prvEntry.content as Uint8Array);
      result = normalizeExtractedText(prvBuf.toString('utf16le'));
    }
  }

  return result;
}

/**
 * Parse HWP5 binary records in a BodyText/Section stream.
 * Record tagId 67 = HWPTAG_PARA_TEXT (UTF-16LE with control characters).
 */
function parseHwp5SectionRecords(data: Buffer): string {
  const lines: string[] = [];
  let offset = 0;

  // Extended (16 bytes = 8 WCHAR) & Inline (16 bytes = 8 WCHAR) control chars in HWP5 spec
  const EIGHT_WCHAR_CONTROLS = new Set([
    1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
  ]);

  while (offset + 4 <= data.length) {
    const header = data.readUInt32LE(offset);
    offset += 4;
    const tagId = header & 0x3ff;
    let size = (header >>> 20) & 0xfff;
    if (size === 0xfff) {
      if (offset + 4 > data.length) break;
      size = data.readUInt32LE(offset);
      offset += 4;
    }

    if (offset + size > data.length) break;

    if (tagId === 67 && size >= 2) {
      const record = data.subarray(offset, offset + size);
      let para = '';
      const charCount = Math.floor(record.length / 2);

      for (let i = 0; i < charCount; i++) {
        const code = record.readUInt16LE(i * 2);
        if (code < 32) {
          if (EIGHT_WCHAR_CONTROLS.has(code)) {
            if (code === 9) para += '\t';
            i += 7; // Skip remaining 7 WCHARs of the 8-WCHAR control
          } else if (code === 10 || code === 13) {
            para += '\n';
          } else if (code === 24) {
            para += '-';
          } else if (code === 30 || code === 31) {
            para += ' ';
          }
        } else {
          para += String.fromCharCode(code);
        }
      }

      const trimmed = para.replace(/[ \t]+$/gm, '').trim();
      if (trimmed) lines.push(trimmed);
    }

    offset += size;
  }

  return lines.join('\n');
}

/**
 * Extract text from HWPX (OWPML ZIP archive containing Contents/section*.xml).
 */
function extractHwpxText(buffer: Buffer): string {
  const zip = new AdmZip(buffer);
  const sectionEntries = zip
    .getEntries()
    .filter((e) => /^Contents\/section\d+\.xml$/i.test(e.entryName))
    .sort((a, b) => {
      const na = Number(a.entryName.match(/\d+/)?.[0] ?? 0);
      const nb = Number(b.entryName.match(/\d+/)?.[0] ?? 0);
      return na - nb;
    });

  const parts: string[] = [];

  for (const entry of sectionEntries) {
    const xml = entry.getData().toString('utf8');
    const $ = cheerio.load(xml, { xmlMode: true });

    // Extract paragraph-by-paragraph preserving cell/row boundaries cleanly
    const lines: string[] = [];
    $('hp\\:p, p').each((_, pEl) => {
      const text = $(pEl)
        .find('hp\\:t, t')
        .map((__, tEl) => $(tEl).text())
        .get()
        .join('')
        .trim();
      if (text) lines.push(text);
    });

    if (lines.length > 0) {
      parts.push(lines.join('\n'));
    } else {
      // Fallback: grab all text nodes
      const fallback = $.root().text().replace(/\s+/g, ' ').trim();
      if (fallback) parts.push(fallback);
    }
  }

  // Fallback to Preview/PrvText.txt if section parsing produced nothing
  if (parts.length === 0) {
    const prv = zip.getEntry('Preview/PrvText.txt');
    if (prv) {
      parts.push(prv.getData().toString('utf8'));
    }
  }

  return normalizeExtractedText(parts.join('\n\n'));
}

/**
 * Extract text from DOCX (ZIP archive containing word/document.xml).
 */
function extractDocxText(buffer: Buffer): string {
  const zip = new AdmZip(buffer);
  const docEntry = zip.getEntry('word/document.xml');
  if (!docEntry) return '';

  const xml = docEntry.getData().toString('utf8');
  const $ = cheerio.load(xml, { xmlMode: true });
  const lines: string[] = [];

  $('w\\:p').each((_, pEl) => {
    const text = $(pEl)
      .find('w\\:t')
      .map((__, tEl) => $(tEl).text())
      .get()
      .join('')
      .trim();
    if (text) lines.push(text);
  });

  return normalizeExtractedText(lines.join('\n'));
}

/**
 * Extract text from PDF using pdfjs-dist legacy build with local CMap support for Korean fonts.
 */
async function extractPdfText(buffer: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const cMapUrl = pathToFileURL(path.join(PROJECT_ROOT, 'node_modules', 'pdfjs-dist', 'cmaps')).href + '/';
  const standardFontDataUrl =
    pathToFileURL(path.join(PROJECT_ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts')).href + '/';

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl,
    useSystemFonts: true,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  const pages: string[] = [];

  try {
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();

      let lastY: number | null = null;
      let line = '';
      const pageLines: string[] = [];

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
        const y = textItem.transform ? Math.round(textItem.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (line.trim()) pageLines.push(line.trim());
          line = textItem.str;
        } else {
          line += (line && textItem.str && !line.endsWith(' ') && !textItem.str.startsWith(' ') ? ' ' : '') + textItem.str;
        }
        if (textItem.hasEOL) {
          if (line.trim()) pageLines.push(line.trim());
          line = '';
          lastY = null;
        } else if (y !== null) {
          lastY = y;
        }
      }
      if (line.trim()) pageLines.push(line.trim());
      if (pageLines.length > 0) {
        pages.push(`--- Page ${pageNum} ---\n${pageLines.join('\n')}`);
      }
    }
  } finally {
    await doc.destroy();
  }

  return normalizeExtractedText(pages.join('\n\n'));
}

/**
 * Extract text from Excel (.xlsx / .xls / .csv) using SheetJS.
 */
function extractSpreadsheetText(buffer: Buffer): string {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sections: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    const nonEmptyRows = rows
      .map((r) => r.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim()))
      .filter((r) => r.some((c) => c.length > 0));

    if (nonEmptyRows.length > 0) {
      const lines = nonEmptyRows.map((r) => r.join(' | '));
      sections.push(`=== Sheet: ${sheetName} ===\n${lines.join('\n')}`);
    }
  }

  return normalizeExtractedText(sections.join('\n\n'));
}

/**
 * Extract text from plain text / CSV / HTML with UTF-8 / EUC-KR fallback.
 */
function extractPlainText(buffer: Buffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  if (utf8.includes('\uFFFD')) {
    try {
      return normalizeExtractedText(new TextDecoder('euc-kr').decode(buffer));
    } catch {
      return normalizeExtractedText(utf8);
    }
  }
  return normalizeExtractedText(utf8);
}

/**
 * Extract text from ZIP archives containing supported files.
 */
async function extractZipText(buffer: Buffer): Promise<string> {
  const zip = new AdmZip(buffer);
  const parts: string[] = [];

  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const ext = path.extname(entry.entryName).toLowerCase();
    if (['.hwp', '.hwpx', '.pdf', '.xlsx', '.xls', '.docx', '.txt', '.csv'].includes(ext)) {
      const innerBuf = entry.getData();
      const res = await extractDocumentTextFromBuffer(innerBuf, entry.entryName);
      if (res.status === 'extracted' && res.text) {
        parts.push(`=== Embedded File: ${entry.entryName} ===\n${res.text}`);
      }
    }
  }

  return normalizeExtractedText(parts.join('\n\n'));
}

export async function extractDocumentTextFromBuffer(
  buffer: Buffer,
  fileName: string,
): Promise<ExtractionResult> {
  const ext = path.extname(fileName).toLowerCase();

  try {
    let text = '';

    // Check magic bytes as well as extension (sometimes .hwp is actually .hwpx ZIP or vice versa!)
    const isZipMagic = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
    const isOleMagic = buffer.length >= 8 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
    const isPdfMagic = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';

    if (ext === '.hwp') {
      if (isZipMagic) {
        text = extractHwpxText(buffer);
      } else if (isOleMagic) {
        text = extractHwpText(buffer);
      } else if (isPdfMagic) {
        text = await extractPdfText(buffer);
      } else {
        text = extractHwpText(buffer);
      }
    } else if (ext === '.hwpx') {
      text = isOleMagic ? extractHwpText(buffer) : extractHwpxText(buffer);
    } else if (ext === '.pdf' || isPdfMagic) {
      text = await extractPdfText(buffer);
    } else if (ext === '.xlsx' || ext === '.xls') {
      text = extractSpreadsheetText(buffer);
    } else if (ext === '.docx') {
      text = extractDocxText(buffer);
    } else if (ext === '.zip') {
      text = await extractZipText(buffer);
    } else if (ext === '.txt' || ext === '.csv' || ext === '.md') {
      text = extractPlainText(buffer);
    } else {
      return {
        status: 'unsupported',
        text: '',
        error: `Unsupported file extension: ${ext || '(none)'}`,
      };
    }

    if (!text) {
      return { status: 'empty', text: '' };
    }

    return { status: 'extracted', text };
  } catch (err) {
    return {
      status: 'failed',
      text: '',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function extractDocumentTextFromFile(
  filePath: string,
  originalFileName?: string,
): Promise<ExtractionResult> {
  const buffer = await fs.readFile(filePath);
  return extractDocumentTextFromBuffer(buffer, originalFileName ?? path.basename(filePath));
}
