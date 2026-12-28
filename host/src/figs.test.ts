import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FEE_PLANS } from '@orbit/contract';

import { figParts } from './figs.ts';
import { type Claim, HOUR, MIN, heldLine, hourWord, timeLabel } from './station/day.ts';
import { venues } from './station/fixtures.ts';
import { hourMath, kindRow, span } from './station/venue.ts';

const numbers = (line: string) => figParts(line).filter((_, i) => i % 2);
const pc = venues[0].types[0];
const day = Date.UTC(2026, 10, 22) - 330 * MIN; // Sun 22 Nov 2026, midnight in India
const at = (h: number, m = 0) => day + h * HOUR + m * MIN;

test('figParts finds each number shape and puts the line back together', () => {
  assert.deepEqual(numbers('₹1,23,456.50 at 7:30 PM, 10 PM, 3%, 3:4, up to 10,00,000.'), ['₹1,23,456.50', '7:30 PM', '10 PM', '3%', '3:4', '10,00,000']);
  assert.deepEqual(figParts('up to 10,00,000.').at(-1), '.'); // the full stop stays out
  assert.deepEqual(numbers('Request ₹1,23,456.50'), ['₹1,23,456.50']);
  assert.deepEqual(numbers('Less ₹1,200 asked for'), ['₹1,200']);
  assert.deepEqual(numbers('Asked for ₹1,200, waiting'), ['₹1,200']); // the comma after it stays a word's
  assert.deepEqual(numbers('₹••,••• in cash'), ['₹••,•••']); // masked by Hide amounts
  assert.deepEqual(numbers('12 AMD'), ['12']); // AM only as a word
  assert.deepEqual(numbers('PS5'), []);
  assert.deepEqual(numbers('3 PS5s free now'), ['3']); // never a digit from inside a word
  assert.deepEqual(numbers('6:00 to 7:00 PM'), ['6:00', '7:00 PM']);
  assert.deepEqual(numbers('opens at 11 AM'), ['11 AM']);
  assert.deepEqual(numbers('closed at midnight'), []);
  assert.deepEqual(numbers('2 booked · 1 walk-in · 3 free'), ['2', '1', '3']);
  assert.deepEqual(numbers('1 of 2 in · since 7:30 PM'), ['1', '2', '7:30 PM']);
  assert.deepEqual(numbers('Paying… · 7 min left'), ['7']);
  // The words between come back as they were.
  for (const line of ['On ₹1,200: buyers pay ₹1,236, you keep ₹1,176', 'PS5 and 12 AMD', 'Opens 3 days after it ends', '6:00 to 7:00 PM']) assert.equal(figParts(line).join(''), line);
});

test('figParts on the lines the builders print', () => {
  // Station's (station/day.ts)
  assert.deepEqual(numbers(timeLabel(at(19, 30))), ['7:30 PM']);
  assert.deepEqual(numbers(`opens at ${hourWord(26)}`), ['2 AM']);
  const held: Claim = { id: 'h', type: pc.id, kind: 'booking', count: 1, start: at(20), end: at(21), held: true, paying: true, holdEnds: at(19, 7) };
  assert.deepEqual(numbers(heldLine(held, at(19))!), ['7']);
  // Prices and opening hours (station/venue.ts), and the fee plans
  assert.deepEqual(numbers(kindRow({ ...pc, count: 12, price: 16200 })), ['12', '₹162']);
  const m = hourMath(16200, '3+2', false);
  assert.deepEqual([numbers(m.payMath), numbers(m.getMath)], [['₹162', '₹4.86'], ['₹162', '₹3.24']]);
  assert.deepEqual(numbers(span([10, 23])), ['10 AM', '11 PM']);
  assert.deepEqual(numbers(span([10, 24])), ['10 AM']); // midnight is a word
  assert.deepEqual(numbers(FEE_PLANS['3+2']), ['3%', '2%']);
});
