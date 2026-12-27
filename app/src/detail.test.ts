// Run with `pnpm --filter @orbit/app test`. Pins what the event and host screens draw.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barPrice, followersLine, liveCast, lovesLine } from './detail.ts';

test('followersLine hides small counts and groups the Indian way', () => {
  assert.equal(followersLine(9), null);
  assert.equal(followersLine(10), '10 followers');
  assert.equal(followersLine(1240), '1,240 followers');
  assert.equal(followersLine(100000), '1,00,000 followers');
  assert.equal(lovesLine(100000), '1,00,000\u00a0loved\u00a0it');
  assert.equal(lovesLine(null), null);
  assert.equal(lovesLine(undefined), null); // an API from before it
});

test('barPrice picks the cheapest open tier and says "from" only for several paid ones', () => {
  const t = (name: string, pricePaise: number, soldOut = false) => ({ name, pricePaise, soldOut });
  assert.deepEqual(barPrice({ pricePaise: 10000 }), { paise: 10000, from: false });
  assert.deepEqual(barPrice({ pricePaise: 10000, tiers: [t('Early bird', 100, true), t('Solo', 500)] }), { paise: 500, from: false });
  const paid = [t('Early bird', 29900, true), t('Solo', 49900), t('Team', 179900)];
  assert.deepEqual(barPrice({ pricePaise: 10000, tiers: paid }), { paise: 49900, from: true });
  assert.deepEqual(barPrice({ pricePaise: 10000, tiers: [t('Free', 0), t('Pro', 9900)] }), { paise: 0, from: false });
  assert.deepEqual(barPrice({ pricePaise: 10000, tiers: [t('A', 100, true), t('B', 200, true)] }), { paise: 10000, from: false });
});

test('liveCast groups by typed role in first-seen order, plural only for a group', () => {
  const g = liveCast([
    { id: 'a', role: 'Judge' },
    { id: 'b', role: 'Chief guest' },
    { id: 'c', role: 'judge' },
    { id: 'd', role: 'Mentors' },
    { id: 'e', role: 'Mentors' },
  ]);
  assert.deepEqual(g.map((x) => [x.title, x.people.map((p) => p.id)]), [['Judges', ['a', 'c']], ['Chief guest', ['b']], ['Mentors', ['d', 'e']]]);
  assert.deepEqual(liveCast(undefined), []);
});
