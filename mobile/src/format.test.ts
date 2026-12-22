import assert from 'node:assert/strict';
import { test } from 'node:test';

import { changeOf, clock, dayLabel, figureParts, plural, rupees, rupeesWhole, short, whole } from './format.ts';

test('no pill without a last week to compare', () => {
  assert.equal(changeOf(5, null), null);
  assert.equal(changeOf(5, undefined), null);
  assert.equal(changeOf(5, 0), null);
});

test('up, down and flat, rounded, with a real minus sign', () => {
  assert.deepEqual(changeOf(112, 100), { text: '+12%', dir: 'up' });
  assert.deepEqual(changeOf(96, 100), { text: '−4%', dir: 'down' });
  assert.equal(changeOf(96, 100)?.text.charCodeAt(0), 0x2212);
  assert.deepEqual(changeOf(1005, 1000), { text: '+1%', dir: 'up' }); // 0.5 rounds up
  assert.deepEqual(changeOf(100, 100), { text: '0%', dir: 'flat' });
  assert.deepEqual(changeOf(9999, 10000), { text: '0%', dir: 'flat' }); // -0.01% rounds to -0, shown as 0%
});

test('a huge rise is capped at +999%', () => {
  assert.deepEqual(changeOf(1000, 1), { text: '+999%', dir: 'up' });
  assert.deepEqual(changeOf(0, 100), { text: '−100%', dir: 'down' });
});

test('rupees from paise', () => {
  assert.equal(rupees(0), '₹0');
  assert.equal(rupees(95000), '₹950');
  assert.equal(rupees(18_400_000), '₹1.84L');
  assert.equal(rupees(2_300_000_000), '₹2.3Cr');
  assert.equal(rupees(-95000), '−₹950');
  assert.equal(rupees(95050.5), '₹951'); // non-integer paise
});

test('rupees roll up at the unit edges', () => {
  assert.equal(rupees(9_995_000), '₹1L'); // 99,950 rupees, not ₹100k
  assert.equal(rupees(99_900_000), '₹9.99L');
  assert.equal(rupees(999_500_000), '₹1Cr');
});

test('short counts', () => {
  assert.equal(short(0), '0');
  assert.equal(short(950), '950');
  assert.equal(short(12_400), '12.4k');
  assert.equal(short(184_000), '1.84L');
  assert.equal(short(23_000_000), '2.3Cr');
  assert.equal(short(-12_400), '−12.4k');
  assert.equal(short(-12_400).charCodeAt(0), 0x2212);
});

test('dayLabel has no timezone shift', () => {
  assert.equal(dayLabel('2026-11-07'), '7 Nov');
  assert.equal(dayLabel('2026-01-01'), '1 Jan');
  assert.equal(dayLabel('2026-12-31'), '31 Dec');
});

test('plural', () => {
  assert.equal(plural(0, 'refund'), 'refunds');
  assert.equal(plural(1, 'refund'), 'refund');
  assert.equal(plural(2, 'refund'), 'refunds');
  assert.equal(plural(2, 'person', 'people'), 'people');
  assert.equal(plural(1, 'person', 'people'), 'person');
});

test('whole counts with Indian grouping', () => {
  assert.equal(whole(0), '0');
  assert.equal(whole(950), '950');
  assert.equal(whole(4812), '4,812');
  assert.equal(whole(184_300), '1,84,300');
  assert.equal(whole(12_345_678), '1,23,45,678');
  assert.equal(whole(100_000_000), '10,00,00,000');
  assert.equal(whole(4811.6), '4,812');
  assert.equal(whole(-4812), '−4,812');
  assert.equal(whole(-4812).charCodeAt(0), 0x2212);
  assert.equal(whole(-0.2), '0'); // no minus on a rounded zero
  assert.equal(whole(NaN), '0');
});

test('whole rupees from paise', () => {
  assert.equal(rupeesWhole(0), '₹0');
  assert.equal(rupeesWhole(18_430_000), '₹1,84,300');
  assert.equal(rupeesWhole(921_500), '₹9,215');
  assert.equal(rupeesWhole(95_050), '₹951');
  assert.equal(rupeesWhole(-95_000), '−₹950');
});

test('a line cuts into words and numbers, numbers at the odd places, and joins back as it was', () => {
  const seen: string[] = [];
  const odd = (t: string) => (seen.push(t), figureParts(t).filter((_, i) => i % 2));
  assert.deepEqual(odd('Sun 6 Dec, 212 active.'), ['Sun 6 Dec', '212']);
  assert.deepEqual(odd('Paid this week · ₹1,84,300 in fees'), ['₹1,84,300']);
  assert.deepEqual(odd('3%+2% · 5%'), ['3%', '+2%', '5%']);
  assert.deepEqual(odd('On WhatsApp to +91 98765 43210'), ['+91 98765 43210']);
  assert.deepEqual(odd('On WhatsApp to +91 ••••• 43210'), ['+91', '43210']);
  assert.deepEqual(odd('Emailed to abhi.99@gmail.com'), []);
  assert.deepEqual(odd('Resend in 0:42'), ['0:42']);
  assert.deepEqual(odd('Sent this week · 98% delivered'), ['98%']);
  assert.deepEqual(odd('12.4k today'), ['12.4k']);
  assert.deepEqual(odd('<1%'), ['<1%']);
  assert.deepEqual(odd('7 December 2026'), ['7 December 2026']);
  assert.deepEqual(odd('Visitors in 7 days, 1,234 page views'), ['7', '1,234']);
  assert.deepEqual(odd('Staff'), []);
  assert.deepEqual(odd('Emailed to jane-2.doe@x.com'), []);
  assert.deepEqual(odd('Emailed to me@my-site-2.com'), []);
  assert.deepEqual(odd('5 Decks'), ['5']);
  assert.deepEqual(odd('25-26'), ['25', '26']);
  assert.deepEqual(odd('Version 1.0.3'), ['1.0.3']);
  assert.deepEqual(odd('Version 1.0.3.'), ['1.0.3']);
  for (const t of seen) assert.equal(figureParts(t).join(''), t);
});

test('a time of day is India time, whatever the phone says', () => {
  assert.equal(clock(new Date('2026-12-23T13:10:00Z')), '6:40 PM');
  assert.equal(clock(new Date('2026-12-23T18:30:00Z')), '12:00 AM');
  assert.equal(clock(new Date('2026-12-23T06:35:00Z')), '12:05 PM');
  assert.equal(clock(new Date('2026-12-23T03:31:00Z')), '9:01 AM');
});
