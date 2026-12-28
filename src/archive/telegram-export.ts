import { load } from 'cheerio';

import { extractMunicipality } from '../parse-page.js';
import type { Snapshot, SnapshotAddress, SnapshotItem } from './outages.js';
import { isHeading } from './outages.js';

// The first day of the bot used English labels.
const DATE_LINE = /^(?:Datum|Date):\s*(.*)$/;
const TITLE_LINE = /^(?:Naslov|Title):\s*(.*)$/;
const NO_TITLE = new Set(['Nepoznato', 'N/A']);
const IGNORED_LINES = new Set([
  'Detalji:',
  'Nema dodatnih detalja.',
  'No additional details.',
]);
// BVK always lists municipalities in this order; Лазаревац has no fixed place.
const LIST_ORDER = [
  'Стари град',
  'Савски венац',
  'Врачар',
  'Палилула',
  'Звездара',
  'Вождовац',
  'Чукарица',
  'Раковица',
  'Нови Београд',
  'Земун',
  'Гроцка',
  'Барајево',
  'Сурчин',
];
const FOOTER = 'Više detalja ovde:';

export type TelegramExport = {
  snapshots: Snapshot[];
  /** Ids of messages that are not outage posts, to be checked by eye. */
  skipped: number[];
};

/** Reads messages.html of a Telegram Desktop chat export. */
export function parseTelegramExport(html: string): TelegramExport {
  const $ = load(html);
  const result: TelegramExport = { snapshots: [], skipped: [] };

  $('.message.default').each((_i, element) => {
    const $message = $(element);
    const id = Number($message.attr('id')?.replace(/^message/, ''));
    const $text = $message.find('.text').first();
    $text.find('br').replaceWith('\n');
    const items = parseMessage($text.text());

    if (items.length === 0) {
      result.skipped.push(id);
      return;
    }

    result.snapshots.push({
      id: `telegram-${id}`,
      provider: 'bvk',
      source: 'telegram',
      capturedAt: parseSentAt($message.find('.date').first().attr('title')),
      items,
    });
  });

  return result;
}

/**
 * «13 November 2025, 23:26:41» to ISO. The export has the local time of the
 * computer it was made on, taken here to be Belgrade.
 */
function parseSentAt(title = ''): string {
  const asUtc = Date.parse(`${title.replace(',', '')} UTC`);
  if (Number.isNaN(asUtc)) {
    throw new Error(`Cannot read the message time "${title}"`);
  }

  const inBelgrade = new Date(asUtc).toLocaleString('en-US', {
    timeZone: 'Europe/Belgrade',
  });
  const offset = Date.parse(`${inBelgrade} UTC`) - asUtc;
  return new Date(asUtc - offset).toISOString();
}

function parseMessage(text: string): SnapshotItem[] {
  const sections: string[][] = [];

  for (const line of text.split('\n').map((value) => value.trim())) {
    if (DATE_LINE.test(line)) {
      sections.push([line]);
    } else if (line && !line.startsWith(FOOTER)) {
      sections.at(-1)?.push(line);
    }
  }

  return sections.map(parseSection);
}

function parseSection([dateLine, ...lines]: string[]): SnapshotItem {
  const title = lines[0]?.match(TITLE_LINE)?.[1] ?? '';
  const body = lines.filter(
    (line) => !TITLE_LINE.test(line) && !IGNORED_LINES.has(line),
  );
  const marker = body.indexOf('Adrese:');
  const details = marker === -1 ? body : body.slice(0, marker);
  const listed = marker === -1 ? [] : joinBullets(body.slice(marker + 1));
  // Messages from before the address list existed have addresses in the details.
  const labels = listed.length
    ? listed
    : details.filter((line) => extractMunicipality(line).municipality);

  const headings = [title, ...details].filter(isHeading);

  return {
    date: parseDate(dateLine),
    title: NO_TITLE.has(title) ? '' : title,
    text: [...details, ...listed].join('\n'),
    html: null,
    addresses: withHeadings(
      labels.map((label) => ({
        municipality: extractMunicipality(label).municipality,
        label,
      })),
      headings,
    ),
  };
}

/**
 * A message keeps the headings but not which addresses were under each. A new
 * list shows as a step back in the order of municipalities; if the number of
 * lists found this way differs from the number of headings, nothing is guessed.
 */
function withHeadings(
  addresses: Omit<SnapshotAddress, 'heading'>[],
  headings: string[],
): SnapshotAddress[] {
  let list = 0;
  let previous = -1;
  const lists = addresses.map(({ municipality }) => {
    const place = LIST_ORDER.indexOf(municipality ?? '');
    if (place !== -1) {
      list += place <= previous ? 1 : 0;
      previous = place;
    }
    return list;
  });
  const isClear = headings.length === 1 || headings.length === list + 1;

  return addresses.map((address, index) => ({
    ...address,
    heading: isClear ? (headings[lists[index]] ?? headings[0]) : null,
  }));
}

/** A label can span several lines; only its first line starts with a bullet. */
function joinBullets(lines: string[]): string[] {
  const labels: string[] = [];

  for (const line of lines) {
    if (line.startsWith('•') || labels.length === 0) {
      labels.push(line.replace(/^•\s*/, ''));
    } else {
      labels[labels.length - 1] += `\n${line}`;
    }
  }

  return labels;
}

function parseDate(line: string): string | null {
  const match = line.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null;
}
