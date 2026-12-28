import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import { mergeOutages, outagesFromSnapshot } from './archive/outages.js';
import { openArchive, saveSnapshots } from './archive/store.js';
import { parseTelegramExport } from './archive/telegram-export.js';

// npm run import:telegram -- messages.html [--out outages.json] [--save]
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { out: { type: 'string' }, save: { type: 'boolean' } },
});

if (positionals.length !== 1) {
  throw new Error('Give the path to messages.html of a chat export.');
}

const { snapshots, skipped } = parseTelegramExport(
  readFileSync(positionals[0], 'utf8'),
);
const outages = mergeOutages(snapshots.flatMap(outagesFromSnapshot)).sort(
  (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
);

console.info(`Messages: ${snapshots.length} parsed, ${skipped.length} skipped`);
console.info(`Skipped message ids: ${skipped.join(', ') || 'none'}`);
console.info(
  `Outages: ${outages.length}, ${outages[0]?.date} to ${outages.at(-1)?.date}`,
);

if (values.out) {
  writeFileSync(values.out, `${JSON.stringify(outages, null, 2)}\n`);
}

if (values.save) {
  const db = openArchive();
  if (!db) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not set.');
  }
  await saveSnapshots(db, snapshots);
  console.info('Saved to the archive.');
}
