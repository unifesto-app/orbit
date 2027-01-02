import assert from 'node:assert/strict';
import { test } from 'node:test';

import { behind, frontAt, frontOf, homeStack, passHeight, stackOf } from './passes.ts';

const at = (s: string) => new Date(Date.parse(`${s}+05:30`)).toISOString();
const NOW = Date.parse(at('2026-12-31T18:30'));
const ev = (id: string, startsAt: string, endsAt?: string) => ({ id, startsAt: at(startsAt), ...(endsAt && { endsAt: at(endsAt) }) });
const ids = (items: ReturnType<typeof stackOf>) => items.map((i) => (i.kind === 'event' ? i.event.id : `+${i.rest.length}`));

test('soonest first: tonight, then tomorrow, and no further once there are enough', () => {
  const all = [ev('sun', '2027-01-03T17:00'), ev('run', '2027-01-01T06:00'), ev('jam', '2026-12-31T22:00'), ev('late', '2027-01-01T01:00'), ev('lake', '2026-12-31T20:00')];
  assert.deepEqual(ids(stackOf(all, NOW)), ['lake', 'jam', 'late', 'run']);
  assert.deepEqual(ids(stackOf(all.slice(0, 3), NOW)), ['jam', 'run', 'sun']); // short, so on to Sunday
  assert.deepEqual(stackOf([], NOW), []);
});

test('what’s over is gone, what’s on is there, and one that runs for days is with today’s', () => {
  const all = [ev('over', '2026-12-31T15:00', '2026-12-31T18:00'), ev('on', '2026-12-31T17:00', '2026-12-31T21:00'), ev('fest', '2026-12-29T10:00', '2027-01-02T22:00'), ev('next', '2026-12-31T20:00', '2026-12-31T22:00')];
  assert.deepEqual(ids(stackOf(all, NOW)), ['fest', 'on', 'next']);
  assert.deepEqual(ids(stackOf([ev('untimed', '2026-12-31T17:00')], NOW)), []); // nothing says when it ends
});

test('a full evening: six passes, then one for the rest, then tomorrow', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ev(`e${i}`, '2026-12-31T20:00'));
  assert.deepEqual(ids(stackOf([...many(41), ev('run', '2027-01-01T06:00')], NOW)), ['e0', 'e1', 'e2', 'e3', 'e4', 'e5', '+35', 'run']);
  assert.equal(stackOf(many(7), NOW).length, 7); // never a pass that says one more
});

test('a Promoted pass is second, whatever its hour', () => {
  const all = [ev('lake', '2026-12-31T20:00'), ev('jam', '2026-12-31T22:00'), ev('run', '2027-01-01T06:00'), ev('far', '2027-01-30T19:00'), ev('farther', '2027-02-06T19:00')];
  const with_ = (...paid: string[]) => ids(stackOf(all, NOW, (e) => paid.includes(e.id)));
  assert.deepEqual(with_('far'), ['lake', 'far', 'jam', 'run']);
  assert.deepEqual(with_('run'), ['lake', 'run', 'jam', 'far']); // it was in the stack already, and isn't there twice
  assert.deepEqual(with_('farther', 'far'), ['lake', 'far', 'jam', 'run']); // one at most
  assert.deepEqual(with_('lake'), ['lake', 'jam', 'run']); // the soonest is first already
  assert.deepEqual(ids(stackOf([all[3]!], NOW, () => true)), ['far']);
});

test('what they’re going to today leads, and a Promoted pass is still second', () => {
  const all = [ev('lake', '2026-12-31T20:00'), ev('run', '2027-01-01T06:00'), ev('far', '2027-01-30T19:00')];
  const says = (plans: string[], paid?: string) => homeStack(plans, all, NOW, (e) => e.id === paid).map((i) => (i.kind === 'lead' ? `*${i.lead}` : i.kind === 'event' ? i.event.id : '+'));
  assert.deepEqual(says([], 'far'), ['lake', 'far', 'run']);
  assert.deepEqual(says(['late'], 'far'), ['*late', 'far', 'lake', 'run']);
  assert.deepEqual(says(['late', 'pitch'], 'far'), ['*late', 'far', '*pitch', 'lake', 'run']);
  assert.deepEqual(says(['late', 'pitch']).slice(0, 3), ['*late', '*pitch', 'lake']);
});

test('at the first pass they see whatever is first: a ticket or a thank-you that comes late is in front', () => {
  assert.deepEqual(frontOf(['a', 'b'], { i: 0 }), { i: 0 });
  assert.deepEqual(frontOf(['after x', 'a', 'b'], { i: 0 }), { i: 0 });
  assert.deepEqual(frontOf(['after x', 'a', 'b'], frontAt(0, ['a', 'b'])), { i: 0 }); // gone on, and come back to it
});

test('once they’ve gone on, the pass they’re at stays in front, and the next takes its place when it ends', () => {
  const at = frontAt(1, ['a', 'b', 'c']);
  assert.deepEqual(frontOf(['after x', 'a', 'b', 'c'], at), { i: 2, key: 'b' });
  assert.deepEqual(frontOf(['b', 'c'], at), { i: 0, key: 'b' });
  assert.deepEqual(frontOf(['after x', 'b', 'c'], frontOf(['b', 'c'], at)), { i: 1, key: 'b' });
  assert.deepEqual(frontOf(['a', 'c'], at), { i: 1, key: 'c' });
  assert.deepEqual(frontOf(['a'], at), { i: 0 });
  // What was before it went first, and then it: the next one, from where it had come to be.
  assert.deepEqual(frontOf(['c', 'd'], frontOf(['b', 'c', 'd'], at)), { i: 0 });
  assert.deepEqual(frontOf([], at), { i: 0 });
});

test('a pass is as tall as drawn on every screen', () => {
  const h = (top: number, foot: number, pocket = false, grown = 0, beside = false) => passHeight({ top, foot, pocket, grown, beside });
  assert.equal(h(142, 800), 558); // home-next-pass
  assert.equal(h(142, 727, true), 490); // home-first
  assert.equal(h(108, 599, true), 451); // home-small-android
  assert.equal(h(132, 604), 448); // home-duo-shut
  assert.equal(h(132, 804, true), 577); // home-duo-open
  assert.equal(h(154, 800, false, 1), 622); // home-big-text
  assert.equal(h(112, 1196, true), 642); // home-tablet
  assert.equal(h(112, 716, true, 0, true), 564); // home-tablet-wide
  assert.equal(h(120, 400), 360); // a window too short for one: it scrolls
});

test('the passes behind stand up and in, and only two are seen', () => {
  assert.deepEqual(behind(0, 378), { up: -0, scale: 1, seen: 1 });
  assert.deepEqual([behind(1, 378).up, +behind(1, 378).scale.toFixed(3)], [-10, 0.947]);
  assert.deepEqual([behind(2, 378).up, +behind(2, 378).scale.toFixed(3)], [-20, 0.894]);
  assert.equal(behind(3, 378).seen, 0);
});
