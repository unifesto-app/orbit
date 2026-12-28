import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { MyWaitlist } from '@orbit/contract';

import { leastWanted, mostWanted, movedOn, spotAfter, spotIn, spotOf, waitlistApi } from './waitlist.ts';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const error = { error: 'offline', message: 'Can’t reach Orbit.' };
const mine: MyWaitlist = { waitlist: [{ eventId: 'e1', quantity: 3 }], reach: 'push' };

test('until it’s read, never "not on it"', () => {
  assert.equal(spotOf('me', undefined, { data: null, error: null }, 'e1'), 'loading');
  assert.equal(spotOf('me', undefined, { data: null, error }, 'e1'), 'failed');
  assert.deepEqual(spotOf('me', undefined, { data: mine, error: null }, 'e1'), { n: 3, reach: 'push' });
  assert.deepEqual(spotOf('me', undefined, { data: mine, error }, 'e2'), { n: 0, reach: 'push' }); // a failed reload keeps the good read
  assert.equal((spotOf(undefined, undefined, { data: null, error: null }, 'e1') as { n: number }).n, 0); // signed out: join asks to sign in
});

test('what was sent from here wins over an older read, for the account that sent it', () => {
  const kept = { who: 'me', ...spotAfter({ quantity: 2, reach: null }) };
  assert.equal((spotOf('me', kept, { data: mine, error: null }, 'e1') as { n: number }).n, 2);
  assert.deepEqual(spotOf('other', kept, { data: null, error: null }, 'e1'), 'loading');
  assert.equal(spotAfter(null).n, 0);
  assert.deepEqual(spotIn(mine, 'e2'), { n: 0, reach: 'push' });
});

test('the most: 1 with an age, else the largest limit still selling', () => {
  const t = (perPersonLimit: number, salesEndAt: string | null = null) => ({ perPersonLimit, salesEndAt });
  assert.equal(mostWanted([t(4), t(6)], NOW), 6);
  assert.equal(mostWanted([t(4), t(10, '2026-12-10T00:00:00Z')], NOW), 4);
  assert.equal(mostWanted([], NOW), 1);
  // A hackathon's team ticket (APP23): from the smallest team, unless something else sells too.
  const team = { ...t(4), team: { min: 2, max: 4 } };
  assert.deepEqual([leastWanted([team], NOW), mostWanted([team], NOW)], [2, 4]);
  assert.deepEqual([leastWanted([team, t(1)], NOW), leastWanted([t(6)], NOW), leastWanted([], NOW)], [1, 1, 1]);
});

test('how many joins or changes it, 0 leaves; some refusals read the event again', async () => {
  const calls: unknown[] = [];
  const authed = (async (...a: unknown[]) => (calls.push(a), { ok: true, data: null })) as never;
  await waitlistApi({ authed }).set('e1', 2);
  await waitlistApi({ authed }).set('e1', 0);
  assert.deepEqual(calls, [['PUT', '/me/waitlist/e1', { quantity: 2 }], ['DELETE', '/me/waitlist/e1']]);
  assert.deepEqual(['notFull', 'closed', 'ended', 'cancelled', 'booked', 'tooOften', 'full', 'badCount'].map(movedOn), [true, true, true, true, false, false, false, false]);
});
