import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parsePage } from '../parse-page.js';
import { formatResultsMessage } from '../telegram-message.js';
import { outagesFromSnapshot, snapshotFromPage } from './outages.js';
import { parseTelegramExport } from './telegram-export.js';

const capturedAt = new Date('2025-11-13T10:00:00Z');

/** The markup Telegram Desktop writes around the messages. */
function exported(...messages: string[]): string {
  const blocks = messages.map(
    (html, index) => `
<div class="message default clearfix" id="message${index + 1}">
<div class="body">
<div class="pull_right date details" title="13 November 2025, 11:00:00">11:00</div>
<div class="from_name">
Channel
</div>
<div class="text">
${html.replace(/\n/g, '<br>')}
</div>
</div>
</div>`,
  );

  return `<div class="message service" id="message0"><div class="body details">Channel created</div></div>${blocks.join('')}`;
}

void test('a sent message gives the same outages as the page', () => {
  const page = parsePage(
    readFileSync(
      new URL('../../examples/13.11.2025.html', import.meta.url),
      'utf8',
    ),
  );
  const { snapshots } = parseTelegramExport(
    exported(formatResultsMessage([...page, ...page])),
  );

  assert.equal(snapshots[0]?.items.length, 2);
  assert.deepEqual(
    outagesFromSnapshot(snapshots[0]!),
    outagesFromSnapshot(snapshotFromPage(page, capturedAt)),
  );
});

void test('reads messages from before the address list existed', () => {
  const { snapshots } = parseTelegramExport(
    exported(
      'Datum: 13.11.2025\nNaslov: До 22:00\nDetalji:\nАдресе:\nВрачар: Његошева 13\n\nViše detalja ovde: ovde',
      'Date: 13.11.2025\nTitle: N/A\nВрачар: Његошева 13',
    ),
  );

  for (const [index, { items }] of snapshots.entries()) {
    assert.equal(items[0]?.date, '2025-11-13');
    assert.deepEqual(items[0]?.addresses, [
      {
        municipality: 'Врачар',
        label: 'Врачар: Његошева 13',
        heading: index === 0 ? 'До 22:00' : null,
      },
    ]);
  }
  assert.equal(snapshots[0]?.items[0]?.title, 'До 22:00');
  assert.equal(snapshots[1]?.items[0]?.title, '');
});

void test('reports messages that are not outage posts', () => {
  const { snapshots, skipped } = parseTelegramExport(exported('привет', ''));

  assert.deepEqual(snapshots, []);
  assert.deepEqual(skipped, [1, 2]);
});

void test('reads the message time as Belgrade time, summer time included', () => {
  const summer = exported('Datum: 01.07.2026').replace(
    '13 November 2025',
    '1 July 2026',
  );

  assert.equal(
    parseTelegramExport(summer).snapshots[0]?.capturedAt,
    '2026-07-01T09:00:00.000Z',
  );
});

void test('tells the lists of one message apart by municipality order', () => {
  const headings = (...municipalities: string[]) =>
    parseTelegramExport(
      exported(
        `Datum: 13.11.2025\nNaslov: До 15:00\nDetalji:\nДО 22:00\nAdrese:\n${municipalities.map((name) => `• ${name}: Нова 1`).join('\n')}`,
      ),
    ).snapshots[0]?.items[0]?.addresses.map(({ heading }) => heading);

  assert.deepEqual(headings('Врачар', 'Земун', 'Врачар'), [
    'До 15:00',
    'До 15:00',
    'ДО 22:00',
  ]);
  assert.deepEqual(headings('Врачар', 'Земун'), [null, null]);
});
