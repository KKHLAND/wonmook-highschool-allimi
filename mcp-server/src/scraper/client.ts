import {
  SCHOOLINFO_ORIGIN,
  WONMOOK_DEFAULT_ATPT_CODE,
  WONMOOK_DEFAULT_SD_SCHUL_CODE,
  WONMOOK_HG_CD,
  WONMOOK_SCHOOL_NAME,
} from '../constants.js';
import {
  extractAvailableRounds,
  parseDisclosureRoundHtml,
  parseSchoolOverviewHtml,
  type AvailableRoundOption,
  type ParsedOverviewPage,
} from '../parsers/html-parser.js';
import type {
  DisclosureCatalogItem,
  DisclosureRoundData,
  MealEntry,
  ScheduleEvent,
} from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  retries = 3,
  timeoutMs = 20000,
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
          Referer: `${SCHOOLINFO_ORIGIN}/Main.do`,
          ...(init.headers ?? {}),
        },
      });
      clearTimeout(timer);

      if (res.ok) return res;
      if (res.status >= 500 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 500 * attempt));
        continue;
      }
      throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * attempt));
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function decodeHtmlBuffer(buf: ArrayBuffer, contentType: string | null): string {
  const ct = (contentType ?? '').toLowerCase();
  const encoding = ct.includes('utf-8') || ct.includes('utf8') ? 'utf-8' : 'euc-kr';
  try {
    return new TextDecoder(encoding).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

export class SchoolinfoClient {
  async fetchSchoolOverview(hgCd = WONMOOK_HG_CD): Promise<ParsedOverviewPage> {
    const url = `${SCHOOLINFO_ORIGIN}/ei/ss/Pneiss_b01_s0.do?HG_CD=${encodeURIComponent(hgCd)}`;
    const res = await fetchWithRetry(url, { redirect: 'follow' });
    const buf = await res.arrayBuffer();
    const html = decodeHtmlBuffer(buf, res.headers.get('content-type'));
    return parseSchoolOverviewHtml(html, res.url || url);
  }

  buildDisclosureUrl(
    shlIdfCd: string,
    item: DisclosureCatalogItem,
    year: string,
    chasu?: string,
  ): string {
    const params = new URLSearchParams({
      SHL_IDF_CD: shlIdfCd,
      HG_NM: WONMOOK_SCHOOL_NAME,
      GS_HANGMOK_CD: item.gsHangmokCd,
      GS_HANGMOK_NO: item.gsHangmokNo,
      GS_HANGMOK_NM: item.gsHangmokNm,
      GS_BURYU_CD: item.gsBuryuCd,
      JG_BURYU_CD: item.jgBuryuCd,
      JG_HANGMOK_CD: item.jgHangmokCd,
      JG_GUBUN: item.jgGubun,
      JG_YEAR: year,
      JG_YEAR2: year,
      CHOSEN_JG_YEAR: year,
      PRE_JG_YEAR: year,
      GS_TYPE: 'Y',
      SORT: 'BR',
      LOAD_TYPE: 'single',
    });

    if (chasu !== undefined && chasu !== '') {
      params.set('JG_CHASU', chasu);
      params.set('POP_YN', '');
    }

    const basePath = item.gsUrl.startsWith('/') ? item.gsUrl : `/${item.gsUrl}`;
    return `${SCHOOLINFO_ORIGIN}${basePath}?${params.toString()}`;
  }

  async fetchDisclosureHtml(
    shlIdfCd: string,
    item: DisclosureCatalogItem,
    year: string,
    chasu?: string,
  ): Promise<{ html: string; url: string; availableRounds: AvailableRoundOption[] }> {
    const url = this.buildDisclosureUrl(shlIdfCd, item, year, chasu);
    const res = await fetchWithRetry(url, {
      headers: {
        Referer: `${SCHOOLINFO_ORIGIN}/ei/ss/Pneiss_b01_s0.do?SHL_IDF_CD=${shlIdfCd}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const buf = await res.arrayBuffer();
    const html = decodeHtmlBuffer(buf, res.headers.get('content-type'));
    const availableRounds = extractAvailableRounds(html);
    return { html, url, availableRounds };
  }

  async fetchDisclosureRound(
    shlIdfCd: string,
    item: DisclosureCatalogItem,
    round: { value: string; year: string; chasu: string; label: string },
  ): Promise<{ data: DisclosureRoundData; availableRounds: AvailableRoundOption[] }> {
    const { html, url, availableRounds } = await this.fetchDisclosureHtml(
      shlIdfCd,
      item,
      round.year,
      round.chasu,
    );
    const data = parseDisclosureRoundHtml(html, item, round, url, shlIdfCd);
    return { data, availableRounds };
  }

  async downloadAttachment(
    downloadUrl: string,
    shlIdfCd: string,
  ): Promise<{ buffer: Buffer; contentDispositionFileName?: string; contentType?: string }> {
    const res = await fetchWithRetry(
      downloadUrl,
      {
        headers: {
          Referer: `${SCHOOLINFO_ORIGIN}/ei/ss/Pneiss_b01_s0.do?SHL_IDF_CD=${shlIdfCd}`,
        },
      },
      3,
      45000,
    );
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const cd = res.headers.get('content-disposition') ?? '';
    let fileName: string | undefined;

    const utf8Match = cd.match(/filename\*=UTF-8''([^;\s]+)/i);
    if (utf8Match) {
      try {
        fileName = decodeURIComponent(utf8Match[1]);
      } catch {
        fileName = utf8Match[1];
      }
    } else {
      const plainMatch = cd.match(/filename="?([^";\r\n]+)"?/i);
      if (plainMatch) {
        const raw = plainMatch[1].trim();
        try {
          fileName = decodeURIComponent(raw);
        } catch {
          // Sometimes servers send raw latin1-encoded EUC-KR bytes in header
          try {
            const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0) & 0xff);
            const decoded = new TextDecoder('euc-kr').decode(bytes);
            fileName = decoded.includes('\uFFFD') ? raw : decoded;
          } catch {
            fileName = raw;
          }
        }
      }
    }

    return {
      buffer,
      contentDispositionFileName: fileName,
      contentType: res.headers.get('content-type') ?? undefined,
    };
  }

  private async fetchNeisJsonPaginated(
    baseNeisUrl: string,
    rootKey: 'mealServiceDietInfo' | 'SchoolSchedule',
  ): Promise<Array<Record<string, string>>> {
    const allRows: Array<Record<string, string>> = [];
    const pageSize = 100;
    let pageIndex = 1;

    while (true) {
      const u = new URL(baseNeisUrl);
      u.searchParams.set('pIndex', String(pageIndex));
      u.searchParams.set('pSize', String(pageSize));

      const res = await fetch(u.toString(), {
        headers: {
          'User-Agent': USER_AGENT,
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText} for ${u.toString()}`);
      }

      const json = (await res.json()) as Record<
        string,
        Array<{
          head?: Array<{ list_total_count?: number; RESULT?: { CODE?: string; MESSAGE?: string } }>;
          row?: Array<Record<string, string>>;
        }>
      >;

      const block = json[rootKey];
      if (!block || block.length < 2) break;

      const totalCount = block[0]?.head?.[0]?.list_total_count ?? 0;
      const rows = block[1]?.row ?? [];
      allRows.push(...rows);

      if (allRows.length >= totalCount || rows.length < pageSize) break;
      pageIndex++;
    }

    return allRows;
  }

  async fetchMeals(
    fromYmd: string,
    toYmd: string,
    atptOfcdcScCode = WONMOOK_DEFAULT_ATPT_CODE,
    sdSchulCode = WONMOOK_DEFAULT_SD_SCHUL_CODE,
  ): Promise<MealEntry[]> {
    const body = new URLSearchParams({
      sdSchulCode,
      atptOfcdcScCode,
      mlsvFromYmd: fromYmd,
      mlsvToYmd: toYmd,
    });

    const urlRes = await fetchWithRetry(`${SCHOOLINFO_ORIGIN}/getMealInfoApiUrl.do`, {
      method: 'POST',
      body: body.toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const neisUrl = (await urlRes.text()).trim();
    if (!neisUrl || !neisUrl.startsWith('http')) {
      return [];
    }

    const rows = await this.fetchNeisJsonPaginated(neisUrl, 'mealServiceDietInfo');
    return rows.map((r) => {
      const date = r.MLSV_YMD ?? '';
      const dateFormatted =
        date.length === 8 ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : date;
      const dishes = (r.DDISH_NM ?? '')
        .split(/<br\s*\/?>/gi)
        .map((d) => d.trim())
        .filter(Boolean);
      return {
        date,
        dateFormatted,
        mealType: r.MMEAL_SC_NM ?? '중식',
        dishes,
        calories: r.CAL_INFO,
        originInfo: r.ORPLC_INFO?.replace(/<br\s*\/?>/gi, ', '),
        nutritionInfo: r.NTR_INFO?.replace(/<br\s*\/?>/gi, ', '),
      };
    });
  }

  async fetchAcademicSchedule(
    fromYmd: string,
    toYmd: string,
    atptOfcdcScCode = WONMOOK_DEFAULT_ATPT_CODE,
    sdSchulCode = WONMOOK_DEFAULT_SD_SCHUL_CODE,
  ): Promise<ScheduleEvent[]> {
    const body = new URLSearchParams({
      sdSchulCode,
      atptOfcdcScCode,
      aaFromYmd: fromYmd,
      aaToYmd: toYmd,
    });

    const urlRes = await fetchWithRetry(`${SCHOOLINFO_ORIGIN}/getSchoolScheduleApiUrl.do`, {
      method: 'POST',
      body: body.toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const neisUrl = (await urlRes.text()).trim();
    if (!neisUrl || !neisUrl.startsWith('http')) {
      return [];
    }

    const rows = await this.fetchNeisJsonPaginated(neisUrl, 'SchoolSchedule');
    return rows.map((r) => {
      const date = r.AA_YMD ?? '';
      const dateFormatted =
        date.length === 8 ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : date;
      const gradeTargets: string[] = [];
      if (r.ONE_GRADE_EVENT_YN === 'Y') gradeTargets.push('1학년');
      if (r.TW_GRADE_EVENT_YN === 'Y') gradeTargets.push('2학년');
      if (r.THREE_GRADE_EVENT_YN === 'Y') gradeTargets.push('3학년');

      return {
        date,
        dateFormatted,
        eventName: (r.EVENT_NM ?? '').trim(),
        eventContent: (r.EVENT_CNTNT ?? '').trim() || undefined,
        gradeTargets,
        dayType: (r.SBTR_DD_SC_NM ?? '').trim() || undefined,
        academicYear: (r.AY ?? '').trim() || undefined,
      };
    });
  }
}
