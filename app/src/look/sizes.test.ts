import assert from 'node:assert/strict';
import { test } from 'node:test';

import { channels, contrast, palette } from '@orbit/tokens';

import { curve, fade, fill, grownBy, hourOf, lyingCorner, text, tone } from './sizes.ts';

const at = (hm: string) => hourOf(Date.parse(`2027-01-02T${hm}:00+05:30`));

test('a pass takes its colour from the hour it starts in India, as the Home drawings have them', () => {
  // home-tomorrow, home-every-status, home-morning, home-sunday, home-first, home-late-night
  const drawn = { '06:00': 'pearl', '10:00': 'pearl', '11:00': 'lilac', '13:00': 'lilac', '17:00': 'iris', '18:00': 'iris', '19:00': 'iris', '20:00': 'indigo', '21:00': 'indigo', '22:00': 'ink' };
  for (const [hm, hour] of Object.entries(drawn)) assert.equal(at(hm), hour, hm);
  assert.equal(at('10:59'), 'pearl');
  assert.equal(at('16:59'), 'lilac');
  assert.equal(at('19:59'), 'iris');
  assert.equal(at('21:59'), 'indigo');
  assert.equal(at('00:30'), 'ink'); // past midnight is still the night
  assert.equal(at('04:59'), 'ink');
  assert.equal(at('05:00'), 'pearl');
});

test('words grow with the phone and never shrink', () => {
  assert.deepEqual([0.85, 1, 24 / 17, 3].map(grownBy), [0, 0, 1, 1]);
  for (const [name, { size, large }] of Object.entries(text)) assert.ok(large >= size, name);
});

// A colour with an alpha, laid over its ground.
const over = (c: string, ground: string) => {
  const m = /rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/.exec(c);
  if (!m) return c;
  const g = channels(ground);
  return `#${[1, 2, 3].map((i) => Math.round(+m[i]! * +m[4]! + g[i - 1]! * (1 - +m[4]!)).toString(16).padStart(2, '0')).join('')}`;
};

test("words read on every ticket's colour, and a button's label on its button", () => {
  for (const [name, t] of Object.entries(tone)) {
    assert.ok(contrast(over(t.text, t.fill), t.fill) >= 4.5, `${name}: words`);
    assert.ok(contrast(over(t.soft, t.fill), t.fill) >= 4.5, `${name}: quieter words`);
    assert.ok(contrast(over(t.onMain, t.fill), over(t.main, t.fill)) >= 4.5, `${name}: the bright button`);
    assert.ok(contrast(over(t.onOther, t.fill), over(t.other, t.fill)) >= 4.5, `${name}: the other buttons`);
  }
});

test('corners: the drawn squircles as the iPhone’s curve', () => {
  assert.equal(curve(52), 33);
  assert.equal(lyingCorner(84), 24);
  assert.equal(lyingCorner(200), lyingCorner(92)); // never rounder than the tallest lying one
});

test('a fade starts and ends at its two strengths', () => {
  const stops = fade(palette.charcoal, 0, 1, (t) => `${t * 100}%`).split('%, ');
  assert.equal(stops[0], 'rgba(18, 18, 21, 0) 0');
  assert.equal(stops.at(-1), 'rgba(18, 18, 21, 1) 100%');
});

test('a photo fills its box from its own shape, never stretched', () => {
  // tix-first: a 4:3 photo in a 362 by 200 ticket top, 30% down.
  const wide = fill(362, 200, 4 / 3, 0.3);
  assert.equal(wide.width, 362);
  assert.equal(wide.height, 271.5);
  assert.ok(Math.abs(wide.top + 21.45) < 0.001);
  // A tablet's tall ticket: the photo is wider than it, and centred.
  const tall = fill(340, 560, 4 / 3);
  assert.equal(tall.height, 560);
  assert.ok(Math.abs(tall.width / tall.height - 4 / 3) < 1e-9);
  assert.equal(tall.left, (340 - tall.width) / 2);
  assert.equal(tall.top, 0);
  assert.equal(fill(300, 225, 4 / 3).top, 0); // an exact fit
});
