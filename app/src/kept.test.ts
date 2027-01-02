// Pins what the phone keeps of the pages it last loaded (keptRules.ts), and the line over them.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Answer, drawnOf, fromWords, keeper, keptWords, LONGEST, MOST, offlineLine } from './keptRules.ts';

function phone() {
  const m = new Map<string, string>();
  return { m, getItemSync: (k: string) => m.get(k) ?? null, setItemSync: (k: string, v: string) => void m.set(k, v), removeItemSync: (k: string) => m.delete(k), getAllKeysSync: () => [...m.keys()] };
}

test('an answer comes back with when it came; another build’s, a broken one and a dropped one don’t', () => {
  const store = phone();
  const kept = keeper(store, '7');
  kept.put('event|jam', { title: 'Jam' }, 1000);
  assert.deepEqual(kept.get('event|jam'), { at: new Date(1000), data: { title: 'Jam' } });
  assert.equal(keeper(store, '8').get('event|jam'), null);
  store.m.set('orbit.kept.event|jam', '{');
  assert.equal(kept.get('event|jam'), null);
  kept.put('event|jam', { title: 'Jam' });
  kept.drop('event|jam');
  assert.equal(kept.get('event|jam'), null);
});

test('the newest 40 stay, one read again counting as new', () => {
  const store = phone();
  const kept = keeper(store, '7');
  for (let i = 0; i < MOST; i++) kept.put(`e${i}`, i + 1);
  kept.put('e0', 'again');
  kept.put('one more', 'x');
  assert.equal(kept.get('e1'), null);
  assert.equal(kept.get('e0')?.data, 'again');
  assert.equal(store.m.size, MOST + 1); // and the list of them
});

test('one too long isn’t kept, nor the older one it replaces', () => {
  const kept = keeper(phone(), '7');
  kept.put('a', 'short');
  kept.put('a', 'x'.repeat(LONGEST));
  assert.equal(kept.get('a'), null);
});

test('no distance is written, only whether it’s near', () => {
  const store = phone();
  const kept = keeper(store, '7');
  kept.put('places', { places: [{ name: 'C', distanceKm: 3.4 }, { name: 'A', distanceKm: 31.2 }, { name: 'B', distanceKm: null }] });
  assert.deepEqual(kept.get('places')?.data, { places: [{ name: 'A', distanceKm: 26 }, { name: 'B', distanceKm: null }, { name: 'C', distanceKm: 25 }] });
  assert.ok(![...store.m.values()].some((v) => /3\.4|31\.2/.test(v)));
});

test('clearing takes every one and nothing else, and a store that fails never throws', () => {
  const store = phone();
  const kept = keeper(store, '7');
  store.m.set('orbit.ticket.1', 'mine');
  kept.put('a', 1);
  kept.clear();
  assert.deepEqual([...store.m.keys()], ['orbit.ticket.1']);
  const no = () => {
    throw new Error('full');
  };
  const broken = keeper({ getItemSync: no, setItemSync: no, removeItemSync: no, getAllKeysSync: no }, '7');
  broken.put('a', 1);
  broken.drop('a');
  broken.clear();
  assert.equal(broken.get('a'), null);
});

test('the copy is drawn with no answer or a slow one, never after a refusal; the line only once there was no answer', () => {
  const at = new Date(1000);
  const copy = () => ({ as: 'a', at, data: 'copy' });
  const got = (x: Partial<{ data: Answer<string> | null; error: unknown; status: number; loading: boolean }>) => ({ data: null, error: null, status: 0, loading: false, ...x });
  const none = { data: null, offline: null };
  const failed = { error: { error: 'offline' } };
  assert.deepEqual(drawnOf('a', got({ loading: true }), false, copy), none);
  assert.deepEqual(drawnOf('a', got({ loading: true }), true, copy), { data: 'copy', offline: null });
  assert.deepEqual(drawnOf('a', got(failed), false, copy), { data: 'copy', offline: at });
  assert.deepEqual(drawnOf('a', got(failed), false, () => null), none);
  assert.deepEqual(drawnOf('a', got({ ...failed, status: 500 }), true, copy), none);
  // Its own newer answer wins, and goes once the API says it's gone.
  const own = { as: 'a', at: new Date(2000), data: 'own' };
  assert.deepEqual(drawnOf('a', got({ ...failed, data: own }), false, copy), { data: 'own', offline: own.at });
  assert.deepEqual(drawnOf('a', got({ ...failed, status: 404, data: own }), false, copy), none);
  // Another search's or place's answer still up is never said to be this one's.
  const before = { ...own, as: 'b' };
  assert.deepEqual(drawnOf('a', got({ ...failed, data: before }), false, copy), { data: 'copy', offline: at });
  assert.deepEqual(drawnOf('a', got({ ...failed, data: before }), false, () => null), { data: 'own', offline: null });
});

test('the line says when, in India, with the day when it isn’t today', () => {
  const now = Date.parse('2026-12-26T21:00:00+05:30');
  const line = (at: string) => offlineLine(new Date(at), now);
  const words = (at: string) => keptWords(new Date(at), now);
  assert.equal(line('2026-12-26T18:40:00+05:30'), 'No signal · As of 6:40 PM');
  assert.equal(line('2026-12-25T18:40:00+05:30'), 'No signal · As of yesterday, 6:40 PM');
  assert.equal(line('2026-12-23T09:05:00+05:30'), 'No signal · As of Wed 23 Dec, 9:05 AM');
  assert.equal(words('2026-12-26T18:40:00+05:30'), 'at 6:40 PM');
  assert.equal(words('2026-12-25T18:40:00+05:30'), 'yesterday at 6:40 PM');
  assert.equal(words('2026-12-23T09:05:00+05:30'), 'on Wed 23 Dec');
  const from = ['2026-12-26T18:40:00+05:30', '2026-12-25T18:40:00+05:30', '2026-12-23T09:05:00+05:30'].map((at) => fromWords(new Date(at), now));
  assert.deepEqual(from, ['6:40 PM', 'yesterday at 6:40 PM', 'Wed 23 Dec']);
});
