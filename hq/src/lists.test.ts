import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boxMoment, hasNext, listKey, mergePage, momentBox, move, nextPage, queryOf, reasonOk, restore, slotOf, unsearched } from './lists.ts';

const rows = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (p: { items: { id: string }[] }) => p.items.map((x) => x.id).join('');

test('pages add up, drop repeats and know their end', () => {
  const k = listKey(undefined, '');
  const one = mergePage(null, k, { items: rows('a', 'b'), total: 3, page: 1, pageSize: 2 });
  assert.equal(ids(one), 'ab');
  assert.equal(one.next, true);
  assert.equal(nextPage(one), 2);
  // A row landed on top between reads, so page 2 starts with b again.
  const two = mergePage(one, k, { items: rows('b', 'c'), total: 4, page: 2, pageSize: 2 });
  assert.equal(ids(two), 'abc');
  assert.equal(two.next, false);
  assert.equal(nextPage(two), null);
  // A page out of turn is dropped; page 1 again (a pull) starts over.
  assert.equal(mergePage(two, k, { items: rows('z'), total: 9, page: 5, pageSize: 2 }), two);
  assert.equal(ids(mergePage(two, k, { items: rows('c'), total: 1, page: 1, pageSize: 2 })), 'c');
  // A whole list has no next page; repeats inside one page go too.
  const whole = mergePage(null, k, { items: rows('a', 'a', 'b') });
  assert.equal(ids(whole), 'ab');
  assert.equal(whole.next, false);
  assert.equal(hasNext({ items: [], total: 100 }), false);
});

test('a new chip or query starts the list again', () => {
  const open = mergePage(null, listKey('open', ''), { items: rows('a', 'b'), total: 4, page: 1, pageSize: 2 });
  const closed = mergePage(open, listKey('closed', ''), { items: rows('c'), page: 2, total: 4, pageSize: 2 });
  assert.equal(ids(closed), 'c');
  assert.equal(closed.key, listKey('closed', ''));
  assert.notEqual(listKey('open', 'riya'), listKey('open', ''));
  assert.equal(nextPage(null), null);
});

test('the search box reads at 3 characters', () => {
  assert.equal(queryOf('  '), '');
  assert.equal(queryOf(' ri '), null);
  assert.equal(queryOf(' riy '), 'riy');
  assert.equal(queryOf(' ri ', 2), 'ri'); // host searches
  assert.equal(queryOf('r', 2), null);
});

test('a reason is 3 to 500 characters, trimmed', () => {
  assert.equal(reasonOk('ab'), false);
  assert.equal(reasonOk('abc'), true);
  assert.equal(reasonOk('  ab  '), false);
  assert.equal(reasonOk('x'.repeat(500)), true);
  assert.equal(reasonOk(` ${'x'.repeat(500)} `), true);
  assert.equal(reasonOk('x'.repeat(501)), false);
  assert.equal(reasonOk('   \n\t  '), false);
  assert.equal(reasonOk('', true), true);
  assert.equal(reasonOk('x'.repeat(1000), true), true);
  assert.equal(reasonOk('x'.repeat(1001), true), false);
});

test('a held row moves inside the list', () => {
  const xs = ['a', 'b', 'c', 'd'];
  assert.deepEqual(move(xs, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(move(xs, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(move(xs, 1, 1), xs);
  assert.deepEqual(move(xs, 1, 99), ['a', 'c', 'd', 'b']);
  assert.deepEqual(move(xs, -5, 1), ['b', 'a', 'c', 'd']);
  assert.deepEqual(move([], 0, 1), []);
  assert.deepEqual(xs, ['a', 'b', 'c', 'd']); // left as it was
  assert.equal(slotOf(1, 70, 64, 4), 2);
  assert.equal(slotOf(1, 20, 64, 4), 1);
  assert.equal(slotOf(1, -500, 64, 4), 0);
  assert.equal(slotOf(1, 500, 64, 4), 3);
});

test('date fields keep India time whatever the phone zone', () => {
  const was = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.equal(boxMoment('2026-12-09T23:30').toISOString(), '2026-12-09T18:00:00.000Z');
    assert.equal(boxMoment('2026-12-09').toISOString(), '2026-12-08T18:30:00.000Z');
    assert.equal(momentBox(new Date('2026-12-09T18:00:00Z'), false), '2026-12-09T23:30');
    assert.equal(momentBox(new Date('2026-12-09T19:00:00Z'), true), '2026-12-10');
    assert.equal(boxMoment('', 5).getTime(), 5);
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test('clearing a search shows the list it covered again, unread, only for the same chip', () => {
  const all = listKey('open', '');
  const list = mergePage(null, all, { items: rows('a', 'b'), total: 9, page: 1, pageSize: 2 });
  assert.ok(unsearched(all) && !unsearched(listKey('open', 'riya')));
  const search = listKey('open', 'riya');
  assert.equal(restore(list, all, search), list); // page and next kept as they were
  assert.equal(restore(list, listKey('closed', ''), listKey('closed', 'riya')), null); // another chip: read
  assert.equal(restore(list, search, all), null); // a search: read
  assert.equal(restore(list, all, listKey('closed', '')), null); // a chip there and back: read
  assert.equal(restore(list, all, null), null);
  assert.equal(restore(null, all, search), null);
});
