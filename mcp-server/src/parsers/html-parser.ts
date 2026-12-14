import path from 'node:path';
import * as cheerio from 'cheerio';
import type { AnyNode, Element } from 'domhandler';
import {
  CATEGORY_MAP,
  SCHOOLINFO_ORIGIN,
  WONMOOK_DEFAULT_ATPT_CODE,
  WONMOOK_DEFAULT_SD_SCHUL_CODE,
  WONMOOK_DEFAULT_SHL_IDF_CD,
  WONMOOK_HG_CD,
  WONMOOK_SCHOOL_NAME,
} from '../constants.js';
import type {
  AttachmentRef,
  DisclosureCatalogItem,
  DisclosureRoundData,
  KeyInfoCard,
  NearbySchool,
  ParsedTable,
  SchoolBasicInfo,
} from '../types.js';

function cleanText(s: string | undefined | null): string {
  if (!s) return '';
  return s.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface ParsedOverviewPage {
  basicInfo: SchoolBasicInfo;
  availableYears: string[];
  keyInfoCards: KeyInfoCard[];
  nearbySchools: NearbySchool[];
  catalog: DisclosureCatalogItem[];
}

export function parseSchoolOverviewHtml(html: string, sourceUrl: string): ParsedOverviewPage {
  const $ = cheerio.load(html);

  const shlIdfCd =
    $('input[name="SHL_IDF_CD"]').first().attr('value')?.trim() ||
    html.match(/SHL_IDF_CD[\s"'=:]+([a-f0-9-]{36})/i)?.[1] ||
    WONMOOK_DEFAULT_SHL_IDF_CD;

  const sdSchulCode =
    html.match(/var\s+sdSchulCode\s*=\s*["']([^"']+)["']/)?.[1] || WONMOOK_DEFAULT_SD_SCHUL_CODE;

  const lctnScCd = html.match(/var\s+lctnScCd\s*=\s*["']([^"']+)["']/)?.[1] || '01';
  const atptMap: Record<string, string> = {
    '01': 'B10', '02': 'C10', '03': 'D10', '04': 'E10', '05': 'F10',
    '06': 'G10', '07': 'H10', '08': 'I10', '09': 'J10', '10': 'K10',
    '11': 'M10', '12': 'N10', '13': 'P10', '14': 'Q10', '15': 'R10',
    '16': 'S10', '17': 'T10', '20': 'V10',
  };
  const atptOfcdcScCode = atptMap[lctnScCd] ?? WONMOOK_DEFAULT_ATPT_CODE;

  const basicMap: Record<string, string> = {};
  $('.basicInfo .basic_data span.md').each((_, el) => {
    const label = cleanText($(el).find('span.mt').text()).replace(/:\s*$/, '').trim();
    const clone = $(el).clone();
    clone.find('span.mt').remove();
    const value = cleanText(clone.text());
    if (label && value) {
      basicMap[label] = value;
    }
  });

  const homepage = $('.basicInfo .basic_data a.alink').attr('href')?.trim() || basicMap['홈페이지'];
  const latStr = html.match(/var\s+lat\s*=\s*["']([0-9.]+)["']/)?.[1];
  const lngStr = html.match(/var\s+lng\s*=\s*["']([0-9.]+)["']/)?.[1];
  const metaDescription = $('meta[name="description"]').attr('content')?.trim();

  const basicInfo: SchoolBasicInfo = {
    schoolName: WONMOOK_SCHOOL_NAME,
    hgCd: WONMOOK_HG_CD,
    shlIdfCd,
    sdSchulCode,
    atptOfcdcScCode,
    establishmentType: basicMap['설립구분'],
    establishmentForm: basicMap['설립유형'],
    schoolCharacteristic: basicMap['학교특성'],
    foundedDate: basicMap['설립일자'],
    phone: basicMap['대표번호'],
    fax: basicMap['팩스'],
    adminOfficePhone: basicMap['행정실'],
    teachersOfficePhone: basicMap['교무실'],
    address: basicMap['주소'],
    studentCountSummary: basicMap['학생수'],
    teacherCountSummary: basicMap['교원수'],
    gymSpace: basicMap['체육집회공간'],
    educationOffice: basicMap['관할교육청'],
    homepage,
    latitude: latStr ? Number(latStr) : undefined,
    longitude: lngStr ? Number(lngStr) : undefined,
    metaDescription,
    sourceUrl,
  };

  // Extract available disclosure years
  const yearSet = new Set<string>();
  $('#gsYear option, #m_gsYear option').each((_, el) => {
    const val = cleanText($(el).attr('value'));
    if (/^\d{4}$/.test(val)) yearSet.add(val);
  });
  const availableYears = [...yearSet].sort((a, b) => Number(b) - Number(a));

  // Extract KeyInfo summary cards
  const keyInfoCards: KeyInfoCard[] = [];
  $('.KeyInfo .box').each((_, boxEl) => {
    const $box = $(boxEl);
    const title = cleanText($box.find('.boxtt').clone().find('button, a').remove().end().text());
    if (!title || title === '급식정보' || title === '학사일정') return;

    const metrics: Record<string, string | number> = {};
    const parsedTables = extractTablesFromRoot($, $box);
    for (const tbl of parsedTables) {
      if (tbl.records.length > 0) {
        for (const rec of tbl.records) {
          for (const [k, v] of Object.entries(rec)) {
            if (k && v) {
              const num = Number(v.replace(/,/g, ''));
              metrics[k] = Number.isFinite(num) && v !== '' ? num : v;
            }
          }
        }
      }
    }

    const summaryText = parsedTables
      .map((t) =>
        t.records.map((r) => Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(', ')).join(' / '),
      )
      .filter(Boolean)
      .join(' | ');

    keyInfoCards.push({
      title,
      summaryText: summaryText || title,
      metrics,
    });
  });

  // Extract nearby schools
  const nearbyMap = new Map<string, NearbySchool>();
  for (const m of html.matchAll(/favoriteSchul\s*\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\)/g)) {
    const [, id, name] = m;
    if (name && name !== WONMOOK_SCHOOL_NAME && !nearbyMap.has(name)) {
      nearbyMap.set(name, { name, shlIdfCd: id });
    }
  }
  const nearbySchools = [...nearbyMap.values()];

  // Extract complete disclosure catalog from JS list1..list6 arrays
  const catalog = extractCatalogFromOverviewHtml(html, $);

  return {
    basicInfo,
    availableYears,
    keyInfoCards,
    nearbySchools,
    catalog,
  };
}

function extractCatalogFromOverviewHtml(html: string, $: cheerio.CheerioAPI): DisclosureCatalogItem[] {
  const items: DisclosureCatalogItem[] = [];
  const seen = new Set<string>();

  // Method 1: Parse JS `var hanmok1 = new Object(); ... list1.push(hanmok1);` blocks
  const blockRegex =
    /var\s+hanmok(\d+)\s*=\s*new\s+Object\(\);([\s\S]*?)list\1\.push\(hanmok\1\);/g;

  for (const match of html.matchAll(blockRegex)) {
    const catId = match[1];
    const body = match[2];
    const getProp = (prop: string) => {
      const m = body.match(new RegExp(`hanmok${catId}\\.${prop}\\s*=\\s*["']([^"']*)["']`, 'i'));
      return m?.[1]?.trim() ?? '';
    };

    const gsUrl = getProp('gsUrl');
    const gsHangmokCd = getProp('gsHangmokCd');
    const gsHangmokNo = getProp('gsHangmokNo');
    const gsHangmokNm = getProp('gshangmokNm') || getProp('gsHangmokNm');
    const gsBuryuCd = getProp('gsBuryuCd');
    const jgBuryuCd = getProp('jgBuryuCd');
    const jgHangmokCd = getProp('jgHangmokCd');
    const jgGubun = getProp('jgGubun');

    if (gsUrl && gsHangmokCd && !seen.has(gsHangmokCd)) {
      seen.add(gsHangmokCd);
      items.push({
        categoryId: catId,
        categoryName: CATEGORY_MAP[catId] ?? `분류${catId}`,
        gsUrl,
        gsHangmokCd,
        gsHangmokNo,
        gsHangmokNm,
        gsBuryuCd,
        jgBuryuCd,
        jgHangmokCd,
        jgGubun,
      });
    }
  }

  // Fallback Method 2: Parse desktop loadGongSi(...) onclick attributes if list blocks weren't found
  if (items.length === 0) {
    $('a[onclick*="loadGongSi"], button[onclick*="loadGongSi"]').each((_, el) => {
      const oc = $(el).attr('onclick') ?? '';
      const args = [...oc.matchAll(/'([^']*)'/g)].map((m) => m[1]);
      if (args.length >= 8) {
        const [gsUrl, gsHangmokCd, gsHangmokNo, gsHangmokNm, gsBuryuCd, jgBuryuCd, jgHangmokCd, jgGubun] = args;
        if (!seen.has(gsHangmokCd)) {
          seen.add(gsHangmokCd);
          items.push({
            categoryId: '0',
            categoryName: '기타',
            gsUrl,
            gsHangmokCd,
            gsHangmokNo,
            gsHangmokNm,
            gsBuryuCd,
            jgBuryuCd,
            jgHangmokCd,
            jgGubun,
          });
        }
      }
    });
  }

  return items;
}

/**
 * Expand an HTML table handling rowspan and colspan accurately into header rows and body rows.
 */
function parseHtmlTable($: cheerio.CheerioAPI, tableEl: Element): ParsedTable | null {
  const $table = $(tableEl);
  const caption = cleanText($table.find('caption').first().text()) || undefined;

  // Find nearest preceding heading if any
  let title: string | undefined;
  const prevHeading = $table.prevAll('h1, h2, h3, h4, h5, h6, .tit, .sub_tit, .table_tit, p.title').first();
  if (prevHeading.length > 0) {
    const t = cleanText(prevHeading.text());
    if (t && t.length <= 120) title = t;
  }

  const allTrs = $table.find('tr').filter((_, tr) => {
    // Only rows directly belonging to this table (avoid nested table rows)
    return $(tr).closest('table')[0] === tableEl;
  });

  if (allTrs.length === 0) return null;

  const grid: Array<{ isHeader: boolean; cells: string[] }> = [];
  const spanMap = new Map<string, { text: string; remaining: number }>();

  allTrs.each((rowIdx, trEl) => {
    const $tr = $(trEl);
    const inThead = $tr.closest('thead').length > 0;
    const $cells = $tr.children('th, td');
    const allTh = $cells.length > 0 && $cells.toArray().every((c) => c.tagName.toLowerCase() === 'th');
    const isHeader = inThead || (rowIdx === 0 && allTh);

    const rowCells: string[] = [];
    let colIdx = 0;

    const fillPendingSpans = () => {
      while (spanMap.has(`${rowIdx},${colIdx}`)) {
        const entry = spanMap.get(`${rowIdx},${colIdx}`)!;
        rowCells[colIdx] = entry.text;
        colIdx++;
      }
    };

    $cells.each((_, cellEl) => {
      fillPendingSpans();
      const $cell = $(cellEl).clone();
      $cell.find('script, style').remove();
      // Preserve line breaks inside cells nicely as space or semicolon
      $cell.find('br').replaceWith(' / ');
      const text = cleanText($cell.text());
      const colspan = Math.max(1, parseInt($cell.attr('colspan') || '1', 10) || 1);
      const rowspan = Math.max(1, parseInt($cell.attr('rowspan') || '1', 10) || 1);

      for (let c = 0; c < colspan; c++) {
        rowCells[colIdx + c] = text;
        if (rowspan > 1) {
          for (let r = 1; r < rowspan; r++) {
            spanMap.set(`${rowIdx + r},${colIdx + c}`, {
              text,
              remaining: rowspan - r,
            });
          }
        }
      }
      colIdx += colspan;
    });

    fillPendingSpans();
    if (rowCells.some((c) => c.length > 0)) {
      grid.push({ isHeader, cells: rowCells });
    }
  });

  if (grid.length === 0) return null;

  const maxCols = Math.max(...grid.map((r) => r.cells.length));
  for (const r of grid) {
    while (r.cells.length < maxCols) r.cells.push('');
  }

  // Split leading header rows from body rows
  const headerRows: string[][] = [];
  const bodyRows: string[][] = [];
  let inHeaderSection = true;

  for (const r of grid) {
    if (inHeaderSection && r.isHeader) {
      headerRows.push(r.cells);
    } else {
      inHeaderSection = false;
      bodyRows.push(r.cells);
    }
  }

  // Build composite column headers from multi-row headers
  const headers: string[] = [];
  if (headerRows.length > 0) {
    for (let c = 0; c < maxCols; c++) {
      const parts: string[] = [];
      for (const hRow of headerRows) {
        const val = hRow[c] ?? '';
        if (val && parts[parts.length - 1] !== val) {
          parts.push(val);
        }
      }
      headers.push(parts.join(' > ') || `컬럼${c + 1}`);
    }
  } else if (bodyRows.length > 0) {
    for (let c = 0; c < maxCols; c++) {
      headers.push(`컬럼${c + 1}`);
    }
  }

  // Deduplicate identical header names by adding suffix
  const headerCounts = new Map<string, number>();
  const uniqueHeaders = headers.map((h) => {
    const count = (headerCounts.get(h) ?? 0) + 1;
    headerCounts.set(h, count);
    return count > 1 ? `${h} (${count})` : h;
  });

  const records: Record<string, string>[] = bodyRows.map((row) => {
    const obj: Record<string, string> = {};
    for (let c = 0; c < uniqueHeaders.length; c++) {
      obj[uniqueHeaders[c]] = row[c] ?? '';
    }
    return obj;
  });

  return {
    title,
    caption,
    headers: uniqueHeaders,
    headerRows,
    rows: bodyRows,
    records,
  };
}

function extractTablesFromRoot($: cheerio.CheerioAPI, $root: cheerio.Cheerio<AnyNode>): ParsedTable[] {
  const tables: ParsedTable[] = [];
  $root.find('table').each((_, el) => {
    // Skip nested tables that are just layout wrappers if they contain another table
    if ($(el).find('table').length > 0) return;
    const parsed = parseHtmlTable($, el);
    if (parsed && (parsed.rows.length > 0 || parsed.headerRows.length > 0)) {
      tables.push(parsed);
    }
  });
  return tables;
}

export interface AvailableRoundOption {
  value: string;
  year: string;
  chasu: string;
  label: string;
  selected: boolean;
}

export function extractAvailableRounds(html: string): AvailableRoundOption[] {
  const $ = cheerio.load(html);
  const options: AvailableRoundOption[] = [];

  $('#select_trans_dt option').each((_, el) => {
    const val = cleanText($(el).attr('value'));
    const label = cleanText($(el).text());
    const selected = $(el).attr('selected') !== undefined;
    if (val && val.length >= 4) {
      options.push({
        value: val,
        year: val.slice(0, 4),
        chasu: val.slice(4),
        label: label || val,
        selected,
      });
    }
  });

  return options;
}

function escapeMdCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
}

function tableToMarkdown(table: ParsedTable): string {
  const lines: string[] = [];
  if (table.title) lines.push(`### ${table.title}`);
  else if (table.caption) lines.push(`### ${table.caption}`);

  if (table.headers.length === 0) return lines.join('\n');

  lines.push(`| ${table.headers.map(escapeMdCell).join(' | ')} |`);
  lines.push(`| ${table.headers.map(() => '---').join(' | ')} |`);
  for (const row of table.rows) {
    lines.push(`| ${row.map(escapeMdCell).join(' | ')} |`);
  }
  return lines.join('\n');
}

export function parseDisclosureRoundHtml(
  html: string,
  item: DisclosureCatalogItem,
  round: { value: string; year: string; chasu: string; label: string },
  sourceUrl: string,
  shlIdfCd: string,
): DisclosureRoundData {
  const $ = cheerio.load(html);

  // Extract hidden form params for attachment downloads (#eiFileDownForm)
  const formParams: Record<string, string> = {};
  $('#eiFileDownForm input[type="hidden"], form[action*="EiFileDownLoad"] input[type="hidden"]').each(
    (_, el) => {
      const name = $(el).attr('name');
      const value = $(el).attr('value') ?? '';
      if (name) formParams[name] = value;
    },
  );

  // Fallback defaults for download params
  const baseDownloadParams: Record<string, string> = {
    SHL_IDF_CD: formParams.SHL_IDF_CD || shlIdfCd,
    JG_BURYU_CD: formParams.JG_BURYU_CD || item.jgBuryuCd,
    JG_HANGMOK_CD: formParams.JG_HANGMOK_CD || item.jgHangmokCd,
    JG_GUBUN: formParams.JG_GUBUN || item.jgGubun,
    JG_YEAR: formParams.JG_YEAR || round.year,
    JG_CHASU: formParams.JG_CHASU || round.chasu || '1',
    USE_YN: formParams.USE_YN || 'Y',
  };

  // Extract attachments BEFORE mutating DOM
  const attachments: AttachmentRef[] = [];
  const seenFileSeq = new Set<string>();

  const registerAttachment = (
    fileSeq: string,
    rawFileName: string,
    extraParams?: Record<string, string>,
    context?: string,
  ) => {
    const key = `${fileSeq}::${extraParams?.JG_YEAR ?? baseDownloadParams.JG_YEAR}::${extraParams?.JG_CHASU ?? baseDownloadParams.JG_CHASU}`;
    if (!fileSeq || seenFileSeq.has(key)) return;
    seenFileSeq.add(key);

    const cleanedName = cleanText(rawFileName)
      .replace(/\s*\(\s*[0-9.,]+\s*(?:KB|MB|GB|B|Bytes?)\s*\)\s*$/i, '')
      .replace(/\s*(다운로드|미리보기|첨부파일)\s*$/g, '')
      .trim();
    const fileName = cleanedName || `attachment_${fileSeq}`;
    const ext = path.extname(fileName).toLowerCase();
    const downloadParams: Record<string, string> = {
      ...baseDownloadParams,
      ...(extraParams ?? {}),
      FILE_SEQ: fileSeq,
    };

    const qs = new URLSearchParams(downloadParams).toString();
    const downloadUrl = `${SCHOOLINFO_ORIGIN}/servlets/EiFileDownLoad.do?${qs}`;
    const id = `${item.gsHangmokCd}_${downloadParams.JG_YEAR}_${downloadParams.JG_CHASU || '0'}_${fileSeq}`;

    attachments.push({
      id,
      gsHangmokCd: item.gsHangmokCd,
      gsHangmokNo: item.gsHangmokNo,
      gsHangmokNm: item.gsHangmokNm,
      year: downloadParams.JG_YEAR,
      chasu: downloadParams.JG_CHASU,
      roundLabel: round.label,
      fileSeq,
      fileName,
      extension: ext,
      downloadUrl,
      downloadParams,
      context: context ? cleanText(context) : undefined,
    });
  };

  // Pattern A: links/buttons invoking getEiFile*(fileSeq) or similar JS download functions
  $('a[onclick], a[href*="getEiFile"], button[onclick*="getEiFile"], a[onclick*="fileDown"], button[onclick*="fileDown"]').each(
    (_, el) => {
      const $el = $(el);
      const attr = ($el.attr('onclick') || '') + ' ' + ($el.attr('href') || '');

      // Match getEiFile43('63') or getEiFile12('0') or getEiFile('1', '2026', '1')
      const m = attr.match(/getEiFile\w*\s*\(([^)]+)\)/i);
      if (m) {
        const args = [...m[1].matchAll(/['"]([^'"]*)['"]|(\d+)/g)].map((x) => x[1] ?? x[2]);
        const fileSeq = args[0];
        if (fileSeq !== undefined) {
          // Derive filename from element text, title, or sibling/parent
          let fileName = cleanText($el.text()) || cleanText($el.attr('title'));
          if (!fileName || /^(다운로드|첨부파일|파일다운로드)$/i.test(fileName)) {
            const $row = $el.closest('tr, li, .file_box, .attach_box');
            const candidate = cleanText($row.find('.file_name, .filename, .tit, td').first().text());
            if (candidate) fileName = candidate;
          }

          // Derive context from enclosing table row or list item
          let context: string | undefined;
          const $tr = $el.closest('tr');
          if ($tr.length > 0) {
            const rowTexts = $tr
              .children('th, td')
              .map((__, c) => cleanText($(c).text()))
              .get()
              .filter((t) => t && t !== fileName && !/^(미리보기|다운로드|보기)$/.test(t));
            if (rowTexts.length > 0) context = rowTexts.join(' | ');
          } else {
            const $li = $el.closest('li');
            if ($li.length > 0) {
              const liText = cleanText($li.text()).replace(fileName, '').replace(/미리보기|다운로드/g, '').trim();
              if (liText) context = liText;
            }
          }

          registerAttachment(fileSeq, fileName, undefined, context);
        }
      }
    },
  );

  // Pattern B: direct href to EiFileDownLoad.do
  $('a[href*="EiFileDownLoad.do"]').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href') || '';
    try {
      const u = new URL(href, SCHOOLINFO_ORIGIN);
      const fileSeq = u.searchParams.get('FILE_SEQ') || '';
      const extra: Record<string, string> = {};
      u.searchParams.forEach((v, k) => {
        extra[k] = v;
      });
      if (fileSeq) {
        registerAttachment(fileSeq, cleanText($el.text()) || `file_${fileSeq}`, extra);
      }
    } catch {
      // ignore invalid URL
    }
  });

  // Remove script/style/form controls that add noise to text extraction
  const $clean = cheerio.load(html);
  $clean('script, style, noscript, form#excelprint, form#eiFileDownForm, form#documentPreviewForm, form#srcForm').remove();

  // Extract headings
  const headings: string[] = [];
  $clean('h1, h2, h3, h4, h5, .tit_gongsi, .sub_tit, .cont_tit').each((_, el) => {
    const t = cleanText($clean(el).text());
    if (t && !headings.includes(t) && t.length < 200) {
      headings.push(t);
    }
  });

  // Extract disclosure metadata (공시담당자, 연락처, 공시항목 설명, 자료기준일 등)
  const disclosureMeta: Record<string, string> = {};
  $clean('dl').each((_, dlEl) => {
    const dts = $clean(dlEl).find('dt');
    const dds = $clean(dlEl).find('dd');
    dts.each((idx, dtEl) => {
      const k = cleanText($clean(dtEl).text()).replace(/:\s*$/, '');
      const v = cleanText($clean(dds[idx]).text());
      if (k && v) disclosureMeta[k] = v;
    });
  });

  // Look for standard schoolinfo footer/header info like "자료기준일", "공시시기", "담당자"
  const fullBodyText = cleanText($clean.root().text());
  const dateStdMatch = fullBodyText.match(/자료기준일\s*[:：]?\s*([0-9.\-년월일\s~()]+?)(?=\s{2,}|공시|담당|$)/);
  if (dateStdMatch) disclosureMeta['자료기준일'] = cleanText(dateStdMatch[1]);

  // Extract all data tables (including hidden detail tables like 자세히 보기!)
  const tables = extractTablesFromRoot($clean, $clean.root());

  // Extract non-table text sections and footnotes
  const textSections: string[] = [];
  const footnotes: string[] = [];
  const seenText = new Set<string>();

  $clean('p, li, .txt_info, .info_box, .notice, .note, .caution, .guide, .desc, .comment, .box_txt').each((_, el) => {
    // Skip elements inside tables or select/option or buttons
    if ($clean(el).closest('table, select, button').length > 0) return;
    // Skip container elements that wrap multiple children already visited
    if ($clean(el).children('p, ul, ol, table').length > 0) return;

    const t = cleanText($clean(el).text());
    if (!t || t.length < 4 || seenText.has(t)) return;
    // Skip boilerplate UI labels
    if (/^(엑셀다운로드|인쇄|닫기|미리보기|더보기|자세히 보기|간단히 보기|자료제출일|공시년월|확인|선택)$/.test(t)) return;
    seenText.add(t);

    if (/^(※|\*|주\)|참고|비고|안내)/.test(t) || $clean(el).is('.note, .caution, .guide, .txt_info')) {
      footnotes.push(t);
    } else {
      textSections.push(t);
    }
  });

  // Determine whether disclosure data exists for this round
  const noDataMatch = fullBodyText.match(
    /(공시\s*자료가\s*없습니다|등록된\s*자료가\s*없습니다|조회된\s*자료가\s*없습니다|해당\s*자료가\s*없습니다|공시할\s*내용이\s*없습니다|자율공시\s*내역이\s*없습니다)/,
  );
  const hasMeaningfulTableRows = tables.some((t) =>
    t.rows.some((r) =>
      r.some(
        (cell) =>
          cell.length > 0 &&
          !/(자료가\s*없습니다|내역이\s*없습니다|해당\s*없음|조회된\s*내용이\s*없습니다)/.test(cell),
      ),
    ),
  );
  const hasData = hasMeaningfulTableRows || attachments.length > 0 || (!noDataMatch && textSections.length > 2);

  // Build Markdown representation
  const mdParts: string[] = [];
  mdParts.push(`# [${item.gsHangmokNo}] ${item.gsHangmokNm} (${round.label || round.year})`);
  mdParts.push(`- 분류: ${item.categoryName}`);
  mdParts.push(`- 항목코드: ${item.gsHangmokCd} (항목번호: ${item.gsHangmokNo})`);
  mdParts.push(`- 공시연도/차수: ${round.year} / ${round.label}`);
  mdParts.push(`- 출처: ${sourceUrl}`);

  if (Object.keys(disclosureMeta).length > 0) {
    mdParts.push('\n## 메타정보');
    for (const [k, v] of Object.entries(disclosureMeta)) {
      mdParts.push(`- **${k}**: ${v}`);
    }
  }

  if (!hasData && noDataMatch) {
    mdParts.push(`\n> ${noDataMatch[1]}`);
  }

  if (tables.length > 0) {
    mdParts.push('\n## 공시 표 데이터');
    for (const t of tables) {
      mdParts.push('\n' + tableToMarkdown(t));
    }
  }

  if (attachments.length > 0) {
    mdParts.push(`\n## 첨부파일 (${attachments.length}건)`);
    for (const att of attachments) {
      const ctx = att.context ? ` — ${att.context}` : '';
      mdParts.push(`- \`${att.id}\` **${att.fileName}**${ctx}`);
    }
  }

  if (textSections.length > 0) {
    mdParts.push('\n## 본문 및 설명');
    for (const s of textSections) {
      mdParts.push(`- ${s}`);
    }
  }

  if (footnotes.length > 0) {
    mdParts.push('\n## 주석 및 참고사항');
    for (const f of footnotes) {
      mdParts.push(`- ${f}`);
    }
  }

  return {
    roundKey: round.value,
    year: round.year,
    chasu: round.chasu,
    label: round.label,
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    hasData,
    noticeText: noDataMatch?.[1],
    disclosureMeta,
    headings,
    tables,
    textSections,
    footnotes,
    attachments,
    markdown: mdParts.join('\n'),
  };
}
