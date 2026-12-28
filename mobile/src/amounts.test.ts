import assert from 'node:assert/strict';
import { test } from 'node:test';

import { amountsHidden, hideAmounts, keepAmounts, maskAmounts, paiseOf, sayAmounts } from './amounts.ts';
import { figureParts, rupees, rupeesWhole } from './format.ts';

const M = '₹••,•••';

test('every amount in a line is masked the same, whatever its size', () => {
  const lines: [string, string, string][] = [
    ['₹0', M, 'hidden amount'],
    ['₹1,23,456.50', M, 'hidden amount'],
    ['− ₹3,200', `− ${M}`, '− hidden amount'],
    ['−₹950', `−${M}`, '−hidden amount'],
    ['₹26.3k', M, 'hidden amount'],
    ['₹1.84L', M, 'hidden amount'],
    ['₹2.3Cr', M, 'hidden amount'],
    ['12 PCs · ₹162/hr', `12 PCs · ${M}/hr`, '12 PCs · hidden amount/hr'],
    ['Less ₹1,200, held for 2 events.', `Less ${M}, held for 2 events.`, 'Less hidden amount, held for 2 events.'],
    ['It was ₹499.', `It was ${M}.`, 'It was hidden amount.'],
    ['₹523.95 paid − ₹24.95 buyer fee − ₹100 refunded before', `${M} paid − ${M} buyer fee − ${M} refunded before`, 'hidden amount paid − hidden amount buyer fee − hidden amount refunded before'],
    // As people type them, in a message to ticket holders.
    ['Entry ₹ 500/- at 9 PM', `Entry ${M}/- at 9 PM`, 'Entry hidden amount/- at 9 PM'],
    ['₹2 lakh, or ₹5k', `${M}, or ${M}`, 'hidden amount, or hidden amount'],
    ['Entry ₹500-9 PM onwards', `Entry ${M}-9 PM onwards`, 'Entry hidden amount-9 PM onwards'], // never a time or a size
    ['Tee ₹499 L size', `Tee ${M} L size`, 'Tee hidden amount L size'],
  ];
  for (const [line, seen, said] of lines) {
    assert.equal(maskAmounts(line), seen);
    assert.equal(sayAmounts(line), said);
  }
});

test('no digit of an amount survives, in either form', () => {
  for (const paise of [0, 1, 4950, 95000, 1106300, 2_630_000, 18_400_000, 2_300_000_000, -95000])
    for (const a of [rupees(paise), rupeesWhole(paise)]) for (const f of [maskAmounts, sayAmounts]) assert.doesNotMatch(f(`Up to ${a}`), /\d|k$|L$|Cr$/, a);
});

test('a line with no amount stays as it is', () => {
  for (const line of ['Sat 12 Dec · 9:30 PM', '31 of 40 sold', '3% from buyers, 2% from you', 'HDFC ••5678', 'Free', '₹', '1,84,300', ''])
    assert.deepEqual([maskAmounts(line), sayAmounts(line)], [line, line]);
});

test('a head figure splits at its paise, and nowhere else', () => {
  assert.deepEqual(paiseOf('₹1,23,456.50'), ['₹1,23,456', '.50']);
  assert.deepEqual(paiseOf('− ₹1,234.05'), ['− ₹1,234', '.05']);
  assert.deepEqual(paiseOf('−₹0.50'), ['−₹0', '.50']);
  for (const x of ['₹0', '₹1,234', '₹26.3k', M]) assert.equal(paiseOf(x), null);
});

test('a masked amount is a figure, its sign with it', () => {
  assert.deepEqual(figureParts(maskAmounts('Asked ₹1,200 on 7 Dec')), ['Asked ', M, ' on ', '7 Dec', '']);
  assert.deepEqual(figureParts(maskAmounts('−₹950')), ['', `−${M}`, '']);
});

test('shown until an app plugs in; then kept, and a read that fails shows', () => {
  assert.equal(amountsHidden(), false);
  let on = true;
  keepAmounts({ get: () => on, set: (x) => void (on = x) });
  assert.equal(amountsHidden(), true);
  hideAmounts(false);
  assert.deepEqual([amountsHidden(), on], [false, false]);
  keepAmounts({ get: () => { throw new Error('locked'); }, set: () => {} });
  assert.equal(amountsHidden(), false);
});
