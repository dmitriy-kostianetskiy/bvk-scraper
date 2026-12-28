import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parsePage } from '../parse-page.js';
import type { Snapshot } from './outages.js';
import {
  mergeOutages,
  outagesFromSnapshot,
  snapshotFromPage,
} from './outages.js';

function snapshot(capturedAt: string, title: string): Snapshot {
  return {
    id: capturedAt,
    provider: 'bvk',
    source: 'actor',
    capturedAt,
    items: [
      {
        date: '2025-11-13',
        title,
        text: '',
        html: null,
        addresses: [
          {
            municipality: 'Врачар',
            label: 'Врачар: Његошева 13, Нова 1',
            heading: title,
          },
        ],
      },
    ],
  };
}

void test('turns a saved BVK page into one outage per address', () => {
  const page = readFileSync(
    new URL('../../examples/13.11.2025.html', import.meta.url),
    'utf8',
  );
  const outages = outagesFromSnapshot(
    snapshotFromPage(parsePage(page), new Date('2025-11-13T10:00:00Z')),
  );

  assert.equal(outages.length, 18);
  assert.ok(outages.every(({ date }) => date === '2025-11-13'));
  assert.ok(outages.every(({ expectedEnd }) => expectedEnd === '22:00'));
  assert.deepEqual(
    outages.find(({ street }) => street === '1. маја 51')?.settlement,
    'Велика Моштаница',
  );
});

void test('merges repeated snapshots in any order', () => {
  const early = outagesFromSnapshot(
    snapshot('2025-11-13T08:00:00.000Z', 'До 14:00'),
  );
  const late = outagesFromSnapshot(
    snapshot('2025-11-13T12:00:00.000Z', 'До 22:00'),
  );
  const merged = mergeOutages([...early, ...late]);

  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.firstSeenAt, '2025-11-13T08:00:00.000Z');
  assert.equal(merged[0]?.lastSeenAt, '2025-11-13T12:00:00.000Z');
  assert.equal(merged[0]?.expectedEnd, '22:00');
  assert.deepEqual(mergeOutages([...late, ...early]), merged);
  assert.deepEqual(mergeOutages([...merged, ...early]), merged);
});

void test('uses the Belgrade day when the page gives no date', () => {
  const late = snapshot('2025-11-13T23:30:00.000Z', '');
  late.items[0]!.date = null;

  assert.equal(outagesFromSnapshot(late)[0]?.date, '2025-11-14');
});

void test('gives each address the time of its own list', () => {
  const page = `
<section itemtype="https://schema.org/Question">
  <div itemprop="name">13.11.2025.</div>
  <div itemprop="acceptedAnswer"><div itemprop="text">
    <h1>До 15:00</h1>
    <ul><li>Врачар: Нова 1</li></ul>
    <h1>ДО22:00</h1>
    <ul><li>Врачар: Нова 2</li><li>Земун: Нова 3</li></ul>
  </div></div>
</section>`;
  const outages = outagesFromSnapshot(
    snapshotFromPage(parsePage(page), new Date('2025-11-13T10:00:00Z')),
  );

  assert.deepEqual(
    outages.map(({ expectedEnd }) => expectedEnd),
    ['15:00', '22:00', '22:00'],
  );
});

void test('does not count an old date left on the page as a sighting', () => {
  const [outage] = outagesFromSnapshot(
    snapshot('2025-12-28T09:00:00.000Z', 'До 22:00'),
  );

  assert.equal(outage?.lastSeenAt, '2025-11-13T23:59:59.999Z');
});
