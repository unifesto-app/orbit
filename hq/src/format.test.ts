import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inr, paise, when } from './format.ts';

test('typed rupees become whole paise by the text', () => {
  assert.equal(paise('610.00'), 61000);
  assert.equal(paise('610'), 61000);
  assert.equal(paise(' 610.5 '), 61050);
  assert.equal(paise('0.1'), 10);
  assert.equal(paise('0.29'), 29); // 0.29 * 100 is 28.999… as a float
  assert.equal(paise('1,234.5'), 123450);
  assert.equal(paise('12,34,567'), 123456700);
  assert.equal(paise('0'), 0);
  assert.equal(paise('1,234,567'), 123456700);
  // A comma decimal ("610,50" from a phone set to one) or a stray comma is refused, never read as grouping.
  for (const bad of ['610,50', '0,5', '1,2,3', '1.2,3', '1.,5', ',500', '1,234,', '1,,234']) assert.equal(paise(bad), null, bad);
  for (const bad of ['', '  ', '-5', '1.234', '12a', 'abc', '.5', '1e3', '₹610', '1.2.3', '99999999999999999'])
    assert.equal(paise(bad), null, bad);
  assert.equal(paise('610.00', 61000), 61000);
  assert.equal(paise('610.01', 61000), null);
});

test('paise show as rupees with Indian grouping', () => {
  assert.equal(inr(123450), '₹1,234.50');
  assert.equal(inr(123456700), '₹12,34,567');
  assert.equal(inr(5), '₹0.05');
  assert.equal(inr(0), '₹0');
  assert.equal(inr(-95000), '−₹950');
});

test("a moment shows in India's time whatever the phone's zone", () => {
  const was = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.notEqual(new Date('2026-11-21T12:30:00Z').getTimezoneOffset(), 0); // the zone took
    assert.equal(when('2026-11-21T12:30:00Z'), 'Sat 21 Nov · 6:00 PM');
    assert.equal(when('2026-11-21T20:00:00Z'), 'Sun 22 Nov · 1:30 AM'); // still Saturday in Los Angeles
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});
