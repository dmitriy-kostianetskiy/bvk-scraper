import { createHash } from 'node:crypto';

import type { ParsePageResultItem } from '../parse-page.js';
import { extractMunicipality } from '../parse-page.js';
import type { SplitAddress } from './addresses.js';
import { splitAddresses } from './addresses.js';

export type SnapshotItem = {
  /** Calendar date, YYYY-MM-DD. */
  date: string | null;
  title: string;
  text: string;
  /** Original HTML; not available for snapshots restored from Telegram. */
  html: string | null;
  addresses: SnapshotAddress[];
};

export type SnapshotAddress = {
  municipality: string | null;
  label: string;
  /** The heading this address is listed under; null when it is unclear. */
  heading: string | null;
};

/** What the BVK page said at one moment. The raw layer: never edited. */
export type Snapshot = {
  id: string;
  provider: 'bvk';
  source: 'actor' | 'telegram';
  /** ISO time, UTC. */
  capturedAt: string;
  items: SnapshotItem[];
};

/** One address on one date. Derived from snapshots, can always be rebuilt. */
export type Outage = {
  id: string;
  provider: 'bvk';
  utility: 'water';
  date: string;
  municipality: string | null;
  settlement: string | null;
  street: string;
  /** Announced end of the repair, HH:MM Belgrade time. */
  expectedEnd: string | null;
  /** Both are ISO times and never later than the end of `date`. */
  firstSeenAt: string;
  lastSeenAt: string;
};

/** «До 22:00», also seen as «ДО15:00» and «15:00». */
const HEADING = /^(?:до)?\s*(\d{1,2})[:.](\d{2})\.?$/i;

export function isHeading(line: string): boolean {
  return HEADING.test(line.trim());
}

export function snapshotFromPage(
  results: ParsePageResultItem[],
  capturedAt: Date,
): Snapshot {
  const iso = capturedAt.toISOString();

  return {
    id: `actor-${iso}`,
    provider: 'bvk',
    source: 'actor',
    capturedAt: iso,
    items: results.map(({ date, title, text, html, addresses }) => ({
      date: date ? date.toISOString().slice(0, 10) : null,
      title,
      text,
      html,
      addresses: withHeadings(title, text, addresses),
    })),
  };
}

/** One date can have several lists, each under its own heading. */
function withHeadings(
  title: string,
  text: string,
  addresses: ParsePageResultItem['addresses'],
): SnapshotAddress[] {
  const lines = text.split('\n');
  let heading = title || null;
  let position = 0;

  return addresses.map(({ municipality, label }) => {
    // Not equality: list items can share a line when the markup is minified.
    const start = label.split('\n')[0];
    const found = lines.findIndex(
      (line, index) => index >= position && line.includes(start),
    );
    if (found !== -1) {
      heading =
        lines.slice(position, found).reverse().find(isHeading) ?? heading;
      position = found;
    }
    return { municipality, label, heading };
  });
}

export function outagesFromSnapshot(snapshot: Snapshot): Outage[] {
  const outages = snapshot.items.flatMap((item) =>
    item.addresses.flatMap((listed) =>
      splitAddresses(extractMunicipality(listed.label).remainder).map(
        (address) => toOutage(snapshot, item, listed, address),
      ),
    ),
  );

  return mergeOutages(outages);
}

/** Merges by id. The order of the input does not change the result. */
export function mergeOutages(outages: Outage[]): Outage[] {
  const byId = new Map<string, Outage>();

  for (const outage of outages) {
    const existing = byId.get(outage.id);
    byId.set(outage.id, existing ? mergeOutage(existing, outage) : outage);
  }

  return [...byId.values()];
}

function mergeOutage(a: Outage, b: Outage): Outage {
  const latest = isLater(b, a) ? b : a;

  return {
    ...latest,
    firstSeenAt: a.firstSeenAt < b.firstSeenAt ? a.firstSeenAt : b.firstSeenAt,
  };
}

function isLater(a: Outage, b: Outage): boolean {
  return a.lastSeenAt === b.lastSeenAt
    ? (a.expectedEnd ?? '') > (b.expectedEnd ?? '')
    : a.lastSeenAt > b.lastSeenAt;
}

function toOutage(
  snapshot: Snapshot,
  item: SnapshotItem,
  { municipality, heading }: SnapshotAddress,
  { street, settlement }: SplitAddress,
): Outage {
  const date = item.date ?? belgradeDate(snapshot.capturedAt);
  const key = [snapshot.provider, date, municipality, settlement, street]
    .map((part) => (part ?? '').toLowerCase().replace(/\s+/g, ' ').trim())
    .join('|');

  // BVK can leave an old date on the page for months: that is not a sighting.
  const endOfDate = `${date}T23:59:59.999Z`;
  const seenAt =
    snapshot.capturedAt < endOfDate ? snapshot.capturedAt : endOfDate;

  return {
    id: createHash('sha256').update(key).digest('hex').slice(0, 20),
    provider: snapshot.provider,
    utility: 'water',
    date,
    municipality,
    settlement,
    street,
    expectedEnd: parseExpectedEnd(heading),
    firstSeenAt: seenAt,
    lastSeenAt: seenAt,
  };
}

function parseExpectedEnd(heading: string | null): string | null {
  const match = heading?.trim().match(HEADING);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
}

function belgradeDate(iso: string): string {
  // The Swedish locale formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Belgrade',
  }).format(new Date(iso));
}
