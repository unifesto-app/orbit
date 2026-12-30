import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Result } from './api.ts';
import { pack, ticketStore, unpack } from './ticketStore.ts';

type T = { id: string; n?: number };
// A store over a plain Map, whose reads are answered by hand.
function make(kept: Record<string, string> = {}, me: string | undefined = 'me') {
  const m = new Map(Object.entries(kept));
  const out: ((r: Result<T[]>) => void)[] = [];
  const on = { who: me, emits: 0 };
  const one = (raw: string | null, owner: string) => unpack<T>(raw, owner, () => true);
  const store = ticketStore<T, T[]>({
    kv: { getAllKeysSync: () => [...m.keys()], getItemSync: (k) => m.get(k) ?? null, setItemSync: (k, v) => void m.set(k, v), removeItemSync: (k) => void m.delete(k) },
    prefix: 'x.', who: () => on.who, emit: () => void on.emits++, one, read: () => new Promise((ok) => out.push(ok)),
    toCome: (l) => l, asList: (l) => l, kept: (raws, owner) => raws.flatMap((r) => one(r, owner) ?? []), over: (t) => t.n === 0,
  });
  return { m, out, on, store };
}
const ok = (data: T[]): Result<T[]> => ({ ok: true, data });
const no: Result<T[]> = { ok: false, status: 404, error: { error: 'notFound', message: 'x' } };

test('at launch: this account’s copies only, until the API answers; then only what it says is kept', async () => {
  const { m, out, store } = make({ 'x.a': pack('me', { id: 'a' }), 'x.b': pack('other', { id: 'b' }), 'x.c': 'junk', 'y.a': 'theirs' });
  assert.deepEqual([store.now().data, store.now().fresh], [[{ id: 'a' }], false]);
  assert.deepEqual(store.kept('a'), { id: 'a' });
  assert.equal(store.kept('b'), null);
  const l = store.load();
  out[0]!(ok([{ id: 'd' }]));
  await l;
  assert.deepEqual([store.now().data, store.now().fresh], [[{ id: 'd' }], true]);
  assert.deepEqual([...m.keys()], ['y.a', 'x.d']); // another store's stay
});

test('a read that fails keeps what there was, and says so', async () => {
  const { m, out, store } = make({ 'x.a': pack('me', { id: 'a' }) });
  const l = store.load();
  out[0]!(no);
  await l;
  assert.deepEqual([store.now().data, store.now().error?.error, m.size], [[{ id: 'a' }], 'notFound', 1]);
});

test('a read from before a change here is dropped, and one that’s over is never kept', async () => {
  const { m, out, store } = make({ 'x.a': pack('me', { id: 'a', n: 1 }) });
  const slow = store.load();
  store.change({ id: 'a', n: 0 }); // cancelled: reads the list again
  assert.equal(m.has('x.a'), false);
  assert.deepEqual(store.changed('a'), { id: 'a', n: 0 });
  assert.deepEqual(store.now().data, []); // before any answer
  out[0]!(ok([{ id: 'a', n: 1 }])); // from before the cancel
  await slow;
  assert.equal(m.has('x.a'), false);
  assert.equal(store.now().fresh, false);
  out[1]!(ok([]));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([store.now().data, store.now().fresh], [[], true]);
});

test('one its page read is told at once, over the list, until a list asked for after it', async () => {
  const { out, on, store } = make({ 'x.a': pack('me', { id: 'a', n: 1 }) });
  const slow = store.load();
  store.keep({ id: 'a', n: 2 });
  assert.deepEqual([on.emits, store.seen('a')], [1, { id: 'a', n: 2 }]);
  out[0]!(ok([{ id: 'a', n: 1 }])); // asked for before the page's
  await slow;
  assert.deepEqual(store.seen('a'), { id: 'a', n: 2 });
  const l = store.load();
  out[1]!(ok([{ id: 'a', n: 3 }]));
  await l;
  assert.equal(store.seen('a'), undefined);
});

test('signed out: nothing stays, and an answer still on its way isn’t the next account’s', async () => {
  const { m, out, on, store } = make({ 'x.a': pack('me', { id: 'a' }) });
  const l = store.load();
  on.who = undefined;
  store.reset();
  assert.deepEqual([m.size, store.now().data], [0, null]);
  store.keep({ id: 'a' });
  store.change({ id: 'a' });
  assert.equal(m.size, 0);
  on.who = 'you';
  out[0]!(ok([{ id: 'a' }]));
  await l;
  assert.deepEqual([m.size, store.now().data], [0, null]);
});
