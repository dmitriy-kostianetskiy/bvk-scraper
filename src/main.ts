import { Actor } from 'apify';

import { snapshotFromPage } from './archive/outages.js';
import { openArchive, saveSnapshots } from './archive/store.js';
import { fetchPage } from './fetch-page.js';
import type { ParsePageResultItem } from './parse-page.js';
import { parsePage } from './parse-page.js';
import { sendResultsToTelegram } from './telegram.js';

await Actor.init();
// Fetch the HTML content of the page.
const html = await fetchPage();

// Extract all headings from the page (tag name and text).
const results = parsePage(html);

// Archive first, so that a rejected Telegram message does not lose the data.
const archiveError = await archive(results);

await sendResultsToTelegram(results);

await Actor.pushData(results);

if (archiveError) {
  // Subscribers have their message; fail the run so that the owner sees it.
  await Actor.fail('Outages were sent but not archived, see the log.');
} else {
  await Actor.exit();
}

async function archive(items: ParsePageResultItem[]): Promise<boolean> {
  try {
    const db = openArchive();
    if (!db) {
      console.info('[archive] FIREBASE_SERVICE_ACCOUNT is not set, skipping');
      return false;
    }
    if (items.length > 0) {
      await saveSnapshots(db, [snapshotFromPage(items, new Date())]);
    }
    return false;
  } catch (error) {
    console.error('[archive] failed', error);
    return true;
  }
}
