// Pins For you this week's asks and hides (picks.ts, orbit-pm APP20), on fakes in place of the calls.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Picks } from '@orbit/contract';

import { picksApi, picksSync, rankedOf } from './picks.ts';

const HERE = { city: 'Hyderabad' };
const tick = () => new Promise((r) => setTimeout(r, 0));
const ok = (data: any) => ({ ok: true as const, data });
const no = (status: number) => ({ ok: false as const, status, error: { error: 'x', message: 'No' } });
const answer = (ids: string[], hidden: Partial<Picks['hidden']> = {}): Picks => ({
  on: true,
  ranked: ids.length > 0,
  picks: ids.map((id) => ({ event: { id } as any, why: `why ${id}`, fresh: false })),
  hidden: { events: [], hosts: [], ...hidden },
});

function phone(wait = 5, on = true) {
  let clock = 0;
  let who: string | undefined = 'u1#1';
  const sent: string[] = [];
  const failed: string[] = [];
  let picks: () => any = () => ok(answer(['a', 'b', 'c', 'd']));
  let write: () => any = () => ok(null);
  const sync = picksSync({
    who: () => who,
    api: picksApi({
      authed: (async (method: string, path: string, body?: unknown) => {
        sent.push([method, path, body && JSON.stringify(body)].filter(Boolean).join(' '));
        return method === 'POST' && path === '/me/picks' ? picks() : write();
      }) as any,
    }),
    changed: () => {},
    failed: (t) => failed.push(t),
    wasOn: () => on,
    heard: (x) => (on = x),
    wait,
    now: () => clock,
  });
  const ids = async (w = HERE) => {
    const r = await sync.ask(w);
    return r.ok ? rankedOf(r.data, who, sync.keyOf(w), false, sync.latest()).map((p) => p.event.id) : null;
  };
  return { sync, on: () => on, later: (ms: number) => (clock += ms), sent, failed, ids, as: (w?: string) => ((who = w), sync.reset()), answers: (f: () => any) => (picks = f), writes: (f: () => any) => (write = f) };
}

test('the place goes in the body, and the answer says whether it’s on', async () => {
  const p = phone();
  assert.deepEqual(await p.ids(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(p.sent, ['POST /me/picks {"city":"Hyderabad"}']);
  assert.equal(p.sync.mine().on, true);
});

test('off, an older API’s 404, or not ranked: nothing ranked', async () => {
  for (const off of [() => ok({ on: false, ranked: false, picks: [], hidden: { events: ['a'], hosts: [] } }), () => no(404)]) {
    const p = phone();
    p.answers(off);
    assert.deepEqual(await p.ids(), []);
    assert.deepEqual(p.sync.mine(), { on: false, hidden: { events: [], hosts: [] } });
  }
  const p = phone();
  p.answers(() => ok(answer([], { hosts: ['h'] })));
  assert.deepEqual(await p.ids(), []);
  assert.deepEqual(p.sync.mine(), { on: true, hidden: { events: [], hosts: ['h'] } });
});

test('a visit draws the answer already here; the new one waits for the next', async () => {
  const p = phone();
  await p.ids();
  p.answers(() => ok(answer(['d', 'c', 'b', 'a'])));
  assert.deepEqual(await p.ids(), ['a', 'b', 'c', 'd']);
  await tick();
  assert.deepEqual(await p.ids(), ['d', 'c', 'b', 'a']);
  p.answers(() => no(0)); // no signal: the last one stays
  assert.deepEqual(await p.ids(), ['d', 'c', 'b', 'a']);
});

test('a slow first answer leaves the visit as it is, and is drawn on the next', async () => {
  const p = phone(1);
  let done = (_: any) => {};
  p.answers(() => new Promise((r) => (done = r)));
  assert.equal(await p.ids(), null);
  done(ok(answer(['a', 'b', 'c', 'd'])));
  await tick();
  assert.deepEqual(await p.ids(), ['a', 'b', 'c', 'd']);
});

test('a hide shows at once and Undo takes it back, sent in that order', async () => {
  const p = phone();
  await p.ids();
  const hid = p.sync.hide('events', 'b', true);
  assert.deepEqual(p.sync.mine().hidden.events, ['b']);
  const undone = p.sync.hide('events', 'b', false);
  assert.deepEqual(p.sync.mine().hidden.events, []);
  assert.deepEqual([await hid, await undone], [true, true]);
  assert.deepEqual(p.sent.slice(1), ['PUT /me/picks/events/b', 'DELETE /me/picks/events/b', 'POST /me/picks {"city":"Hyderabad"}']);
});

test('a refused hide is put back and says so; not over a later tap', async () => {
  const p = phone();
  await p.ids();
  p.writes(() => no(500));
  assert.equal(await p.sync.hide('hosts', 'h', true), false);
  assert.deepEqual(p.sync.mine().hidden.hosts, []);
  assert.equal(p.failed.length, 1);
  const first = p.sync.hide('hosts', 'h', true);
  p.writes(() => ok(null));
  const again = p.sync.hide('hosts', 'h', true);
  await first;
  await again;
  assert.equal(p.failed.length, 1);
});

test('a read from before a hide never undoes it', async () => {
  const p = phone();
  await p.ids();
  let done = (_: any) => {};
  p.answers(() => new Promise((r) => (done = r)));
  await p.ids(); // its own read is still out
  const late = done;
  let write = (_: any) => {};
  p.writes(() => new Promise((r) => (write = r)));
  const hid = p.sync.hide('events', 'b', true);
  late(ok(answer(['a', 'b', 'c', 'd'])));
  await tick();
  assert.deepEqual(p.sync.mine().hidden.events, ['b']);
  p.answers(() => ok(answer(['a', 'c', 'd', 'e'], { events: ['b', 'b2'] })));
  write(ok(null));
  await hid;
  await tick();
  assert.deepEqual(p.sync.mine().hidden.events, ['b', 'b2']); // the series, as the API names it
});

test('nothing passes to the next account, a hide on its way included', async () => {
  const p = phone();
  const r = await p.sync.ask(HERE);
  const key = p.sync.keyOf(HERE);
  assert.ok(r.ok);
  const hid = p.sync.hide('hosts', 'h', true);
  p.as('u2#2');
  assert.equal(await hid, false);
  assert.ok(!p.sent.includes('PUT /me/picks/hosts/h'));
  assert.deepEqual(p.sync.mine(), { on: false, hidden: { events: [], hosts: [] } });
  assert.deepEqual(rankedOf(r.data, 'u2#2', p.sync.keyOf(HERE), true), []);
  assert.deepEqual(rankedOf(r.data, undefined, null, false), []);
  assert.equal(rankedOf(r.data, 'u1#1', key, false).length, 4);
});

test('the last place’s picks stay up only while the new place’s are awaited', async () => {
  const p = phone();
  const r = await p.sync.ask(HERE);
  assert.ok(r.ok);
  const key = p.sync.keyOf({ city: 'Pune' });
  assert.equal(rankedOf(r.data, 'u1#1', key, true).length, 4);
  assert.deepEqual(rankedOf(r.data, 'u1#1', key, false), []);
});

test('Don’t personalise or a reset drops what was ranked, and Home’s key moves so it asks again', async () => {
  const p = phone();
  await p.ids();
  const key = p.sync.keyOf(HERE);
  p.writes(() => no(500));
  assert.equal(await p.sync.personalise(false), false);
  assert.equal(p.sync.keyOf(HERE), key);
  p.writes(() => ok({ personalise: false, hosts: [] }));
  assert.equal(await p.sync.personalise(false), true);
  assert.notEqual(p.sync.keyOf(HERE), key);
  p.answers(() => ok(answer([])));
  assert.deepEqual(await p.ids(), []);
});

test('the order drawn stays, but what’s gone goes and a reason is put right at once', async () => {
  const p = phone();
  const r = await p.sync.ask(HERE);
  assert.ok(r.ok);
  const fresh = answer(['d', 'c', 'a', 'e']);
  fresh.picks[2]!.why = null;
  p.answers(() => ok(fresh));
  await p.ids();
  await tick();
  const drawn = rankedOf(r.data, 'u1#1', p.sync.keyOf(HERE), false, p.sync.latest());
  assert.deepEqual(drawn.map((x) => [x.event.id, x.why]), [['a', null], ['c', 'why c'], ['d', 'why d']]);
  p.answers(() => ok(answer([]))); // too few left to rank: this visit's list stays whole
  await p.ids();
  await tick();
  assert.equal(rankedOf(r.data, 'u1#1', p.sync.keyOf(HERE), false, p.sync.latest()).length, 4);
});

test('an answer over an hour old isn’t drawn before a new one is asked for', async () => {
  const p = phone();
  await p.ids();
  p.later(3_600_000);
  p.answers(() => ok(answer(['d', 'c', 'b', 'a'])));
  assert.deepEqual(await p.ids(), ['d', 'c', 'b', 'a']);
});

test('a phone that hasn’t heard it’s on never waits; one that hears it’s off stops asking', async () => {
  const p = phone(10_000, false);
  p.answers(() => new Promise(() => {}));
  assert.equal(await p.ids(), null);
  await p.sync.asked(); // or this would hang
  const q = phone();
  q.answers(() => no(404));
  assert.deepEqual([await q.ids(), q.on()], [[], false]);
  assert.deepEqual(await q.ids(), []);
  assert.equal(q.sent.length, 1);
  const z = phone(5, false);
  await z.ids();
  await tick();
  assert.equal(z.on(), true);
  assert.deepEqual(await z.ids(), ['a', 'b', 'c', 'd']);
});

test('an answer it can’t read, or a call that throws, never holds Home up', async () => {
  for (const bad of [() => ok({}), () => ok(null), () => { throw new Error('x'); }]) {
    const p = phone();
    p.answers(bad);
    assert.equal(await p.ids(), null);
    await p.sync.asked();
  }
});
