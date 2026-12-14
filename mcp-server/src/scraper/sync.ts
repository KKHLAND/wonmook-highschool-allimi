import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ATTACHMENTS_FILES_DIR,
  ATTACHMENTS_TEXT_DIR,
  DATA_DIR,
  DISCLOSURES_DIR,
  WONMOOK_HG_CD,
} from '../constants.js';
import { extractDocumentTextFromBuffer } from '../parsers/doc-extractor.js';
import { parseDisclosureRoundHtml } from '../parsers/html-parser.js';
import type {
  AttachmentRef,
  DisclosureCatalogItem,
  DisclosureItemFile,
  DisclosureRoundData,
  MealDataFile,
  ScheduleDataFile,
  ScheduleEvent,
  SchoolOverviewData,
} from '../types.js';
import { SchoolinfoClient } from './client.js';

export interface SyncOptions {
  itemFilter?: string[]; // gsHangmokCd or gsHangmokNo
  yearFilter?: string[]; // e.g. ['2026']
  downloadAttachments?: boolean; // default true
  forceRedownload?: boolean; // default false
  concurrency?: number; // default 4
  attachmentConcurrency?: number; // default 4
  includeScheduleAndMeals?: boolean; // default true
  onProgress?: (message: string) => void;
}

export interface SyncSummary {
  syncedAt: string;
  itemsSynced: number;
  roundsSynced: number;
  attachmentsFound: number;
  attachmentsExtracted: number;
  attachmentsFailed: number;
  scheduleEvents: number;
  mealEntries: number;
  errors: string[];
}

function sanitizeFileSegment(s: string): string {
  return s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120);
}

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next() {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, () =>
    next(),
  );
  await Promise.all(workers);
  return results;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    const stat = await fs.stat(p);
    return stat.size > 0;
  } catch {
    return false;
  }
}

export async function syncAllSchoolinfoData(options: SyncOptions = {}): Promise<SyncSummary> {
  const {
    itemFilter,
    yearFilter,
    downloadAttachments = true,
    forceRedownload = false,
    concurrency = 4,
    attachmentConcurrency = 4,
    includeScheduleAndMeals = true,
    onProgress = (msg) => console.error(msg),
  } = options;

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(DISCLOSURES_DIR, { recursive: true });
  await fs.mkdir(ATTACHMENTS_TEXT_DIR, { recursive: true });
  await fs.mkdir(ATTACHMENTS_FILES_DIR, { recursive: true });

  const client = new SchoolinfoClient();
  const syncedAt = new Date().toISOString();
  const errors: string[] = [];

  onProgress('[sync] Fetching school overview and catalog from schoolinfo.go.kr...');
  const overviewPage = await client.fetchSchoolOverview(WONMOOK_HG_CD);
  const shlIdfCd = overviewPage.basicInfo.shlIdfCd;
  const availableYears =
    overviewPage.availableYears.length > 0 ? overviewPage.availableYears : ['2026', '2025', '2024'];
  const defaultYear = availableYears[0];

  onProgress(
    `[sync] Resolved ${overviewPage.basicInfo.schoolName} (SHL_IDF_CD=${shlIdfCd}), ${overviewPage.catalog.length} items, years=[${availableYears.join(', ')}]`,
  );

  // Determine which items to sync
  let targetItems = overviewPage.catalog;
  if (itemFilter && itemFilter.length > 0) {
    const filterSet = new Set(itemFilter.map((s) => s.trim().toLowerCase()));
    targetItems = targetItems.filter(
      (it) =>
        filterSet.has(it.gsHangmokCd.toLowerCase()) ||
        filterSet.has(it.gsHangmokNo.toLowerCase()) ||
        filterSet.has(it.gsHangmokNm.toLowerCase()),
    );
  }

  let totalRoundsSynced = 0;
  const allAttachments: AttachmentRef[] = [];

  // Process disclosure items with controlled concurrency
  await runPool(targetItems, concurrency, async (item: DisclosureCatalogItem, idx: number) => {
    try {
      onProgress(
        `[sync] (${idx + 1}/${targetItems.length}) Fetching [${item.gsHangmokNo}] ${item.gsHangmokNm}...`,
      );

      // Initial fetch for default latest year to discover all available rounds in #select_trans_dt
      const initial = await client.fetchDisclosureHtml(shlIdfCd, item, defaultYear);
      const discoveredRounds = initial.availableRounds;

      // Build list of rounds to collect
      let roundsToFetch: Array<{ value: string; year: string; chasu: string; label: string }>;
      if (discoveredRounds.length > 0) {
        roundsToFetch = discoveredRounds.map((r) => ({
          value: r.value,
          year: r.year,
          chasu: r.chasu,
          label: r.label,
        }));
      } else {
        // Items without #select_trans_dt (e.g., 16-가 자율공시): check each available year
        roundsToFetch = availableYears.map((y) => ({
          value: y,
          year: y,
          chasu: '',
          label: `${y}년`,
        }));
      }

      if (yearFilter && yearFilter.length > 0) {
        const ySet = new Set(yearFilter);
        roundsToFetch = roundsToFetch.filter((r) => ySet.has(r.year));
      }

      const roundsData: DisclosureRoundData[] = [];
      const selectedDefault = discoveredRounds.find((r) => r.selected) ?? discoveredRounds[0];

      for (const r of roundsToFetch) {
        try {
          let roundData: DisclosureRoundData;

          // Reuse initial HTML if it matches this round
          if (
            (selectedDefault && r.value === selectedDefault.value) ||
            (discoveredRounds.length === 0 && r.year === defaultYear)
          ) {
            roundData = parseDisclosureRoundHtml(
              initial.html,
              item,
              r,
              initial.url,
              shlIdfCd,
            );
          } else {
            const fetched = await client.fetchDisclosureRound(shlIdfCd, item, r);
            roundData = fetched.data;
          }

          roundsData.push(roundData);
          totalRoundsSynced++;
        } catch (err) {
          const msg = `Failed round ${r.value} for [${item.gsHangmokNo}] ${item.gsHangmokNm}: ${err instanceof Error ? err.message : String(err)}`;
          errors.push(msg);
          onProgress(`[sync][warn] ${msg}`);
        }
      }

      // Download & extract attachments for this item's rounds
      const itemAttachments = roundsData.flatMap((rd) => rd.attachments);

      if (downloadAttachments && itemAttachments.length > 0) {
        onProgress(
          `[sync]   Downloading & extracting ${itemAttachments.length} attachment(s) for [${item.gsHangmokNo}]...`,
        );

        await runPool(itemAttachments, attachmentConcurrency, async (att) => {
          try {
            const textPath = path.join(ATTACHMENTS_TEXT_DIR, `${sanitizeFileSegment(att.id)}.txt`);

            // Check if text already extracted and cached (when not forcing redownload)
            const initialExt = att.extension || '';
            const provisionalFilePath = path.join(
              ATTACHMENTS_FILES_DIR,
              `${sanitizeFileSegment(att.id)}${initialExt}`,
            );

            if (!forceRedownload && initialExt && (await fileExists(provisionalFilePath)) && (await fileExists(textPath))) {
              const cachedText = await fs.readFile(textPath, 'utf8');
              const stat = await fs.stat(provisionalFilePath);
              att.sizeBytes = stat.size;
              att.localFilePath = path.relative(DATA_DIR, provisionalFilePath);
              att.textFilePath = path.relative(DATA_DIR, textPath);
              att.extractionStatus = cachedText.length > 0 ? 'extracted' : 'empty';
              att.textLength = cachedText.length;
              att.textPreview = cachedText.slice(0, 300);
              return;
            }

            const downloaded = await client.downloadAttachment(att.downloadUrl, shlIdfCd);
            if (downloaded.contentDispositionFileName) {
              const cdExt = path.extname(downloaded.contentDispositionFileName).toLowerCase();
              if (!att.extension && cdExt) {
                att.extension = cdExt;
              }
              if (att.fileName.startsWith('attachment_') || att.fileName.startsWith('file_')) {
                att.fileName = downloaded.contentDispositionFileName;
              }
            }

            const finalExt = att.extension || path.extname(att.fileName).toLowerCase() || '.bin';
            att.extension = finalExt;

            const binPath = path.join(
              ATTACHMENTS_FILES_DIR,
              `${sanitizeFileSegment(att.id)}${finalExt}`,
            );
            await fs.writeFile(binPath, downloaded.buffer);

            att.sizeBytes = downloaded.buffer.length;
            att.localFilePath = path.relative(DATA_DIR, binPath);

            const extraction = await extractDocumentTextFromBuffer(
              downloaded.buffer,
              att.fileName.endsWith(finalExt) ? att.fileName : `${att.fileName}${finalExt}`,
            );

            att.extractionStatus = extraction.status;
            att.extractionError = extraction.error;

            if (extraction.status === 'extracted' && extraction.text.length > 0) {
              await fs.writeFile(textPath, extraction.text, 'utf8');
              att.textFilePath = path.relative(DATA_DIR, textPath);
              att.textLength = extraction.text.length;
              att.textPreview = extraction.text.slice(0, 300);
            } else {
              att.textLength = 0;
            }
          } catch (err) {
            att.extractionStatus = 'failed';
            att.extractionError = err instanceof Error ? err.message : String(err);
            errors.push(`Attachment ${att.id} (${att.fileName}): ${att.extractionError}`);
          }
        });
      } else if (!downloadAttachments) {
        for (const att of itemAttachments) {
          att.extractionStatus = 'skipped';
        }
      }

      for (const att of itemAttachments) {
        allAttachments.push(att);
      }

      // If this was a partial yearFilter sync, merge with existing rounds on disk if present
      const itemFilePath = path.join(DISCLOSURES_DIR, `${item.gsHangmokCd}.json`);
      let finalRounds = roundsData;
      let finalAvailableRounds = discoveredRounds.map(({ value, year, chasu, label }) => ({
        value,
        year,
        chasu,
        label,
      }));

      if (yearFilter && yearFilter.length > 0) {
        try {
          const existing = JSON.parse(await fs.readFile(itemFilePath, 'utf8')) as DisclosureItemFile;
          const updatedKeys = new Set(roundsData.map((r) => r.roundKey));
          finalRounds = [
            ...roundsData,
            ...existing.rounds.filter((r) => !updatedKeys.has(r.roundKey)),
          ].sort((a, b) => b.roundKey.localeCompare(a.roundKey));
          if (finalAvailableRounds.length === 0) {
            finalAvailableRounds = existing.availableRounds;
          }
        } catch {
          // no existing file
        }
      }

      const itemPayload: DisclosureItemFile = {
        item,
        syncedAt,
        availableRounds: finalAvailableRounds,
        rounds: finalRounds,
      };

      await fs.writeFile(itemFilePath, JSON.stringify(itemPayload, null, 2), 'utf8');
    } catch (err) {
      const msg = `Failed item [${item.gsHangmokNo}] ${item.gsHangmokNm}: ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      onProgress(`[sync][error] ${msg}`);
    }
  });

  // Rebuild complete attachments index across all disclosure JSON files on disk
  const fullAttachmentsIndex: AttachmentRef[] = [];
  let totalRoundsOnDisk = 0;
  for (const catItem of overviewPage.catalog) {
    const p = path.join(DISCLOSURES_DIR, `${catItem.gsHangmokCd}.json`);
    try {
      const parsed = JSON.parse(await fs.readFile(p, 'utf8')) as DisclosureItemFile;
      totalRoundsOnDisk += parsed.rounds.length;
      for (const r of parsed.rounds) {
        for (const att of r.attachments) {
          fullAttachmentsIndex.push(att);
        }
      }
    } catch {
      // item not yet synced
    }
  }

  await fs.writeFile(
    path.join(DATA_DIR, 'attachments-index.json'),
    JSON.stringify(fullAttachmentsIndex, null, 2),
    'utf8',
  );

  // Sync Academic Schedule and Meals
  let scheduleEventsCount = 0;
  let mealEntriesCount = 0;

  if (includeScheduleAndMeals) {
    try {
      onProgress('[sync] Fetching academic schedule (2024~2026) via schoolinfo NEIS proxy...');
      const allEvents: ScheduleEvent[] = [];
      const ranges: Array<[string, string]> = [
        ['20240301', '20250228'],
        ['20250301', '20260228'],
        ['20260301', '20261231'],
        ['20270101', '20270228'],
      ];
      for (const [fromYmd, toYmd] of ranges) {
        try {
          const chunk = await client.fetchAcademicSchedule(
            fromYmd,
            toYmd,
            overviewPage.basicInfo.atptOfcdcScCode,
            overviewPage.basicInfo.sdSchulCode,
          );
          allEvents.push(...chunk);
        } catch (err) {
          onProgress(`[sync][warn] Schedule range ${fromYmd}~${toYmd} skipped: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      // Deduplicate by date + eventName
      const evMap = new Map<string, ScheduleEvent>();
      for (const ev of allEvents) {
        evMap.set(`${ev.date}::${ev.eventName}`, ev);
      }
      const dedupedEvents = [...evMap.values()].sort((a, b) => a.date.localeCompare(b.date));
      scheduleEventsCount = dedupedEvents.length;

      const scheduleFile: ScheduleDataFile = {
        syncedAt,
        fromYmd: '20240301',
        toYmd: '20270228',
        events: dedupedEvents,
      };
      await fs.writeFile(
        path.join(DATA_DIR, 'schedule.json'),
        JSON.stringify(scheduleFile, null, 2),
        'utf8',
      );
      onProgress(`[sync] Collected ${scheduleEventsCount} academic schedule events.`);
    } catch (err) {
      const msg = `Academic schedule sync failed: ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      onProgress(`[sync][warn] ${msg}`);
    }

    try {
      onProgress('[sync] Fetching meal plans via schoolinfo NEIS proxy...');
      const latestYear = Number(defaultYear) || new Date().getFullYear();
      const mealRanges: Array<[string, string]> = [
        [`${latestYear}0301`, `${latestYear}0531`],
        [`${latestYear}0601`, `${latestYear}0831`],
        [`${latestYear}0901`, `${latestYear}1231`],
        [`${latestYear + 1}0101`, `${latestYear + 1}0228`],
      ];
      const allMeals = [];
      for (const [f, t] of mealRanges) {
        try {
          const chunk = await client.fetchMeals(
            f,
            t,
            overviewPage.basicInfo.atptOfcdcScCode,
            overviewPage.basicInfo.sdSchulCode,
          );
          allMeals.push(...chunk);
        } catch (err) {
          onProgress(`[sync][warn] Meal range ${f}~${t} skipped: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      const mealMap = new Map(allMeals.map((m) => [`${m.date}::${m.mealType}`, m]));
      const meals = [...mealMap.values()].sort((a, b) => a.date.localeCompare(b.date));
      const fromYmd = mealRanges[0][0];
      const toYmd = mealRanges[mealRanges.length - 1][1];
      mealEntriesCount = meals.length;
      const mealFile: MealDataFile = {
        syncedAt,
        fromYmd,
        toYmd,
        meals,
      };
      await fs.writeFile(
        path.join(DATA_DIR, 'meals.json'),
        JSON.stringify(mealFile, null, 2),
        'utf8',
      );
      onProgress(`[sync] Collected ${mealEntriesCount} meal entries (${fromYmd}~${toYmd}).`);
    } catch (err) {
      const msg = `Meal sync failed: ${err instanceof Error ? err.message : String(err)}`;
      errors.push(msg);
      onProgress(`[sync][warn] ${msg}`);
    }
  }

  const extractedCount = fullAttachmentsIndex.filter(
    (a) => a.extractionStatus === 'extracted',
  ).length;
  const failedCount = fullAttachmentsIndex.filter((a) => a.extractionStatus === 'failed').length;

  const overviewPayload: SchoolOverviewData = {
    syncedAt,
    basicInfo: overviewPage.basicInfo,
    availableYears,
    keyInfoCards: overviewPage.keyInfoCards,
    nearbySchools: overviewPage.nearbySchools,
    catalog: overviewPage.catalog,
    stats: {
      totalCategories: new Set(overviewPage.catalog.map((c) => c.categoryName)).size,
      totalItems: overviewPage.catalog.length,
      totalRoundsCollected: totalRoundsOnDisk,
      totalAttachments: fullAttachmentsIndex.length,
      extractedAttachments: extractedCount,
    },
  };

  await fs.writeFile(
    path.join(DATA_DIR, 'overview.json'),
    JSON.stringify(overviewPayload, null, 2),
    'utf8',
  );

  const summary: SyncSummary = {
    syncedAt,
    itemsSynced: targetItems.length,
    roundsSynced: totalRoundsSynced,
    attachmentsFound: allAttachments.length,
    attachmentsExtracted: allAttachments.filter((a) => a.extractionStatus === 'extracted').length,
    attachmentsFailed: failedCount,
    scheduleEvents: scheduleEventsCount,
    mealEntries: mealEntriesCount,
    errors,
  };

  onProgress(
    `[sync] Done! items=${summary.itemsSynced}, rounds=${summary.roundsSynced}, attachments=${summary.attachmentsFound} (extracted=${summary.attachmentsExtracted}), schedule=${summary.scheduleEvents}, meals=${summary.mealEntries}, errors=${errors.length}`,
  );

  return summary;
}
