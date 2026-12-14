import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ATTACHMENTS_TEXT_DIR,
  DATA_DIR,
  DISCLOSURES_DIR,
} from '../constants.js';
import type {
  AttachmentRef,
  DisclosureCatalogItem,
  DisclosureItemFile,
  MealDataFile,
  ScheduleDataFile,
  SchoolOverviewData,
} from '../types.js';

export interface SearchHit {
  sourceType: 'disclosure' | 'attachment';
  score: number;
  gsHangmokCd: string;
  gsHangmokNo: string;
  gsHangmokNm: string;
  categoryName: string;
  year: string;
  roundLabel: string;
  attachmentId?: string;
  fileName?: string;
  snippet: string;
}

export class WonmookDataStore {
  private overview: SchoolOverviewData | null = null;
  private disclosures = new Map<string, DisclosureItemFile>();
  private attachmentsIndex: AttachmentRef[] = [];
  private attachmentTextCache = new Map<string, string>();
  private schedule: ScheduleDataFile | null = null;
  private meals: MealDataFile | null = null;
  private loaded = false;

  async ensureLoaded(): Promise<void> {
    if (!this.loaded) {
      await this.reload();
    }
  }

  async reload(): Promise<void> {
    this.disclosures.clear();
    this.attachmentTextCache.clear();
    this.attachmentsIndex = [];
    this.overview = null;
    this.schedule = null;
    this.meals = null;

    try {
      const raw = await fs.readFile(path.join(DATA_DIR, 'overview.json'), 'utf8');
      this.overview = JSON.parse(raw) as SchoolOverviewData;
    } catch {
      this.overview = null;
    }

    try {
      const files = await fs.readdir(DISCLOSURES_DIR);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const raw = await fs.readFile(path.join(DISCLOSURES_DIR, file), 'utf8');
        const parsed = JSON.parse(raw) as DisclosureItemFile;
        this.disclosures.set(parsed.item.gsHangmokCd, parsed);
      }
    } catch {
      // directory not yet created
    }

    try {
      const raw = await fs.readFile(path.join(DATA_DIR, 'attachments-index.json'), 'utf8');
      this.attachmentsIndex = JSON.parse(raw) as AttachmentRef[];
    } catch {
      // rebuild from disclosures
      for (const itemFile of this.disclosures.values()) {
        for (const r of itemFile.rounds) {
          this.attachmentsIndex.push(...r.attachments);
        }
      }
    }

    try {
      const raw = await fs.readFile(path.join(DATA_DIR, 'schedule.json'), 'utf8');
      this.schedule = JSON.parse(raw) as ScheduleDataFile;
    } catch {
      this.schedule = null;
    }

    try {
      const raw = await fs.readFile(path.join(DATA_DIR, 'meals.json'), 'utf8');
      this.meals = JSON.parse(raw) as MealDataFile;
    } catch {
      this.meals = null;
    }

    this.loaded = true;
  }

  async getOverview(): Promise<SchoolOverviewData | null> {
    await this.ensureLoaded();
    return this.overview;
  }

  async getCatalog(categoryFilter?: string): Promise<DisclosureCatalogItem[]> {
    await this.ensureLoaded();
    const catalog = this.overview?.catalog ?? [...this.disclosures.values()].map((d) => d.item);
    if (!categoryFilter) return catalog;
    const norm = categoryFilter.trim().toLowerCase();
    return catalog.filter(
      (c) =>
        c.categoryId.toLowerCase() === norm ||
        c.categoryName.toLowerCase().includes(norm),
    );
  }

  async resolveCatalogItem(query: string): Promise<DisclosureCatalogItem | null> {
    await this.ensureLoaded();
    const catalog = await this.getCatalog();
    const q = query.trim().toLowerCase();
    const qStrippedZero = q.replace(/^0+/, '');

    // 1. Exact match on gsHangmokNo or gsHangmokCd
    const exact = catalog.find(
      (c) =>
        c.gsHangmokNo.toLowerCase() === q ||
        c.gsHangmokCd.toLowerCase() === q ||
        c.gsHangmokCd.replace(/^0+/, '').toLowerCase() === qStrippedZero,
    );
    if (exact) return exact;

    // 2. Exact match on item name
    const exactName = catalog.find((c) => c.gsHangmokNm.toLowerCase() === q);
    if (exactName) return exactName;

    // 3. Partial match on item name or item number
    const partial = catalog.find(
      (c) =>
        c.gsHangmokNm.toLowerCase().includes(q) ||
        c.gsHangmokNo.toLowerCase().includes(q),
    );
    return partial ?? null;
  }

  async getDisclosureItemFile(query: string): Promise<DisclosureItemFile | null> {
    await this.ensureLoaded();
    const item = await this.resolveCatalogItem(query);
    if (!item) return null;
    return this.disclosures.get(item.gsHangmokCd) ?? null;
  }

  async getCategoryItemFiles(category: string): Promise<DisclosureItemFile[]> {
    await this.ensureLoaded();
    const items = await this.getCatalog(category);
    const out: DisclosureItemFile[] = [];
    for (const item of items) {
      const f = this.disclosures.get(item.gsHangmokCd);
      if (f) out.push(f);
    }
    return out;
  }

  async listAttachments(filters?: {
    year?: string;
    item?: string;
    extension?: string;
    keyword?: string;
    extractedOnly?: boolean;
  }): Promise<AttachmentRef[]> {
    await this.ensureLoaded();
    let list = [...this.attachmentsIndex];

    if (filters?.year) {
      list = list.filter((a) => a.year === filters.year);
    }
    if (filters?.item) {
      const resolved = await this.resolveCatalogItem(filters.item);
      if (resolved) {
        list = list.filter((a) => a.gsHangmokCd === resolved.gsHangmokCd);
      } else {
        const q = filters.item.toLowerCase();
        list = list.filter(
          (a) =>
            a.gsHangmokNo.toLowerCase().includes(q) ||
            a.gsHangmokNm.toLowerCase().includes(q) ||
            a.gsHangmokCd.toLowerCase() === q,
        );
      }
    }
    if (filters?.extension) {
      const ext = filters.extension.startsWith('.')
        ? filters.extension.toLowerCase()
        : `.${filters.extension.toLowerCase()}`;
      list = list.filter((a) => a.extension.toLowerCase() === ext);
    }
    if (filters?.keyword) {
      const kw = filters.keyword.toLowerCase();
      list = list.filter(
        (a) =>
          a.fileName.toLowerCase().includes(kw) ||
          (a.context?.toLowerCase().includes(kw) ?? false) ||
          a.gsHangmokNm.toLowerCase().includes(kw),
      );
    }
    if (filters?.extractedOnly) {
      list = list.filter((a) => a.extractionStatus === 'extracted');
    }

    return list;
  }

  async getAttachmentById(attachmentId: string): Promise<AttachmentRef | null> {
    await this.ensureLoaded();
    return this.attachmentsIndex.find((a) => a.id === attachmentId) ?? null;
  }

  async getAttachmentText(attachmentId: string): Promise<string | null> {
    await this.ensureLoaded();
    if (this.attachmentTextCache.has(attachmentId)) {
      return this.attachmentTextCache.get(attachmentId)!;
    }

    const att = this.attachmentsIndex.find((a) => a.id === attachmentId);
    const candidatePath = att?.textFilePath
      ? path.join(DATA_DIR, att.textFilePath)
      : path.join(ATTACHMENTS_TEXT_DIR, `${attachmentId}.txt`);

    try {
      const text = await fs.readFile(candidatePath, 'utf8');
      this.attachmentTextCache.set(attachmentId, text);
      return text;
    } catch {
      return null;
    }
  }

  async getSchedule(): Promise<ScheduleDataFile | null> {
    await this.ensureLoaded();
    return this.schedule;
  }

  async getMeals(): Promise<MealDataFile | null> {
    await this.ensureLoaded();
    return this.meals;
  }

  async search(
    query: string,
    options?: {
      year?: string;
      category?: string;
      includeAttachments?: boolean;
      limit?: number;
    },
  ): Promise<SearchHit[]> {
    await this.ensureLoaded();
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    if (tokens.length === 0) return [];

    const includeAttachments = options?.includeAttachments ?? true;
    const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100);
    const hits: SearchHit[] = [];

    const catFilter = options?.category?.trim().toLowerCase();

    const extractSnippet = (text: string, tokenList: string[], radius = 140): string => {
      const lower = text.toLowerCase();
      let firstIdx = -1;
      for (const tok of tokenList) {
        const idx = lower.indexOf(tok);
        if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
          firstIdx = idx;
        }
      }
      if (firstIdx === -1) return text.slice(0, radius * 2);
      const start = Math.max(0, firstIdx - radius);
      const end = Math.min(text.length, firstIdx + radius * 2);
      const prefix = start > 0 ? '...' : '';
      const suffix = end < text.length ? '...' : '';
      return prefix + text.slice(start, end).replace(/\s+/g, ' ').trim() + suffix;
    };

    const scoreText = (text: string, tokenList: string[], titleBoost = ''): number => {
      const lower = text.toLowerCase();
      const lowerTitle = titleBoost.toLowerCase();
      let matchedTokens = 0;
      let score = 0;

      for (const tok of tokenList) {
        let count = 0;
        let pos = 0;
        while ((pos = lower.indexOf(tok, pos)) !== -1) {
          count++;
          pos += tok.length;
          if (count >= 25) break;
        }
        if (count > 0) {
          matchedTokens++;
          score += Math.min(count, 10) * 2;
        }
        if (lowerTitle.includes(tok)) {
          score += 12;
        }
      }

      // Require all tokens to appear for multi-word queries if possible; heavily boost full matches
      if (matchedTokens === 0) return 0;
      if (matchedTokens === tokenList.length) score += 20;
      if (lower.includes(tokenList.join(' '))) score += 15;
      return score;
    };

    // 1. Search disclosure rounds
    for (const itemFile of this.disclosures.values()) {
      const { item } = itemFile;
      if (
        catFilter &&
        item.categoryId.toLowerCase() !== catFilter &&
        !item.categoryName.toLowerCase().includes(catFilter)
      ) {
        continue;
      }

      for (const round of itemFile.rounds) {
        if (options?.year && round.year !== options.year) continue;
        const combined = [
          item.gsHangmokNo,
          item.gsHangmokNm,
          round.label,
          round.markdown,
        ].join('\n');

        const s = scoreText(combined, tokens, `${item.gsHangmokNo} ${item.gsHangmokNm}`);
        if (s > 0) {
          hits.push({
            sourceType: 'disclosure',
            score: s,
            gsHangmokCd: item.gsHangmokCd,
            gsHangmokNo: item.gsHangmokNo,
            gsHangmokNm: item.gsHangmokNm,
            categoryName: item.categoryName,
            year: round.year,
            roundLabel: round.label,
            snippet: extractSnippet(round.markdown, tokens),
          });
        }
      }
    }

    // 2. Search attachments (filename + context + full extracted text)
    if (includeAttachments) {
      const itemCategoryMap = new Map(
        (await this.getCatalog()).map((c) => [c.gsHangmokCd, c.categoryName]),
      );

      for (const att of this.attachmentsIndex) {
        if (options?.year && att.year !== options.year) continue;
        const categoryName = itemCategoryMap.get(att.gsHangmokCd) ?? '';
        if (catFilter && !categoryName.toLowerCase().includes(catFilter)) continue;

        const text = (await this.getAttachmentText(att.id)) ?? '';
        const metaStr = `${att.fileName} ${att.context ?? ''} ${att.gsHangmokNo} ${att.gsHangmokNm}`;
        const combined = text ? `${metaStr}\n${text}` : metaStr;

        const s = scoreText(combined, tokens, metaStr);
        if (s > 0) {
          hits.push({
            sourceType: 'attachment',
            score: s,
            gsHangmokCd: att.gsHangmokCd,
            gsHangmokNo: att.gsHangmokNo,
            gsHangmokNm: att.gsHangmokNm,
            categoryName,
            year: att.year,
            roundLabel: att.roundLabel,
            attachmentId: att.id,
            fileName: att.fileName,
            snippet: extractSnippet(text || metaStr, tokens),
          });
        }
      }
    }

    hits.sort((a, b) => b.score - a.score || b.year.localeCompare(a.year));
    return hits.slice(0, limit);
  }
}
