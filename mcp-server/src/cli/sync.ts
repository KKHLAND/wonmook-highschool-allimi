import { syncAllSchoolinfoData } from '../scraper/sync.js';

function parseArgs(argv: string[]) {
  const items: string[] = [];
  const years: string[] = [];
  let downloadAttachments = true;
  let forceRedownload = false;
  let includeScheduleAndMeals = true;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--item' && argv[i + 1]) {
      items.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--year' && argv[i + 1]) {
      years.push(...argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--no-files') {
      downloadAttachments = false;
    } else if (arg === '--force') {
      forceRedownload = true;
    } else if (arg === '--no-neis') {
      includeScheduleAndMeals = false;
    }
  }

  return {
    itemFilter: items.length > 0 ? items : undefined,
    yearFilter: years.length > 0 ? years : undefined,
    downloadAttachments,
    forceRedownload,
    includeScheduleAndMeals,
  };
}

const opts = parseArgs(process.argv.slice(2));
const summary = await syncAllSchoolinfoData(opts);
console.log(JSON.stringify(summary, null, 2));
