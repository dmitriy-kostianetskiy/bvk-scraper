import assert from 'node:assert/strict';
import test from 'node:test';

import { splitAddresses } from './addresses.js';

void test('splits a list item into streets with settlements', () => {
  assert.deepEqual(
    splitAddresses(
      'Липа 14, 1. маја 51 – Велика Моштаница, Карађорђева 95 – Умка',
    ),
    [
      { street: 'Липа 14', settlement: null },
      { street: '1. маја 51', settlement: 'Велика Моштаница' },
      { street: 'Карађорђева 95', settlement: 'Умка' },
    ],
  );
});

void test('keeps extra house numbers with their street', () => {
  assert.deepEqual(splitAddresses('Нова 5, 7а и 9 – Борча, Гагарина бб'), [
    { street: 'Нова 5, 7а и 9', settlement: 'Борча' },
    { street: 'Гагарина бб', settlement: null },
  ]);
});

void test('does not take a house number range for a settlement', () => {
  assert.deepEqual(splitAddresses('Нова 12 – 18'), [
    { street: 'Нова 12 – 18', settlement: null },
  ]);
});

void test('accepts a dash with only one space', () => {
  assert.deepEqual(splitAddresses('Нова 5 -Борча, Стара 41-43'), [
    { street: 'Нова 5', settlement: 'Борча' },
    { street: 'Стара 41-43', settlement: null },
  ]);
});
