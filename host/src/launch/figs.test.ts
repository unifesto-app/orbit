import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEE_PLANS } from '@orbit/contract';

import { priceLine, span } from '../station/venue.ts';
import { figParts } from './figs.ts';

const numbers = (line: string) => figParts(line).filter((_, i) => i % 2);

test('figParts finds each number shape and puts the line back together', () => {
  assert.deepEqual(numbers('₹1,23,456.50 at 7:30 PM, 10 PM, 3%, 3:4, up to 10,00,000.'), ['₹1,23,456.50', '7:30 PM', '10 PM', '3%', '3:4', '10,00,000']);
  assert.deepEqual(figParts('up to 10,00,000.').at(-1), '.'); // the full stop stays out
  assert.deepEqual(numbers('12 AMD'), ['12']);
  assert.deepEqual(numbers('PS5'), []);
  for (const line of ['On ₹1,200: buyers pay ₹1,236, you keep ₹1,176', 'PS5 and 12 AMD', 'Opens 3 days after it ends']) assert.equal(figParts(line).join(''), line);
});

test('figParts on the lines the builders print', () => {
  const kind = { price: 16200, offPeak: { price: 12000, from: 11, to: 16, weekdays: true }, coop: 35000 } as unknown as Parameters<typeof priceLine>[0];
  assert.deepEqual(numbers(priceLine(kind)), ['₹162', '₹120', '11 AM', '4 PM', '₹350']);
  assert.deepEqual(numbers(span([10, 23])), ['10 AM', '11 PM']);
  assert.deepEqual(numbers(span([10, 24])), ['10 AM']); // midnight is a word
  assert.deepEqual(numbers(FEE_PLANS['3+2']), ['3%', '2%']);
});
