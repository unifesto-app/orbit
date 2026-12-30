import assert from 'node:assert/strict';
import { test } from 'node:test';

import { liveTeller, type Running } from './liveTell.ts';

const run = (token: string): Running[] => [{ token, on: 'door', id: 'e1' }];
type Answer = { ok: true; data: null } | { ok: false; status: number; error: { error: string; message: string } };
const yes: Answer = { ok: true, data: null };
const no = (status: number): Answer => ({ ok: false, status, error: { error: 'x', message: 'x' } });
function phone() {
  const sent: string[] = [];
  const out: ((a: Answer) => void)[] = [];
  const p = { who: 'me' as string | undefined, sent };
  const t = liveTeller(() => p.who, (list) => (sent.push(list.map((r) => r.token).join() || '-'), new Promise<Answer>((done) => out.push(done))));
  const answer = async (a: Answer) => {
    out.shift()!(a);
    for (let i = 0; i < 9; i++) await null;
  };
  return { ...t, p, sent, answer };
}

test('one at a time, the newest last, and never the one already taken', async () => {
  const a = phone();
  for (const x of ['a', 'b', 'c']) a.tell(run(x));
  assert.deepEqual(a.sent, ['a']);
  await a.answer(yes);
  assert.deepEqual(a.sent, ['a', 'c']);
  await a.answer(yes);
  a.tell(run('c'));
  a.again();
  assert.deepEqual(a.sent, ['a', 'c']);
  a.tell([]);
  assert.deepEqual(a.sent, ['a', 'c', '-']);
});

test('a failure waits for the next change or the front; one that came meanwhile goes at once', async () => {
  const a = phone();
  a.tell(run('a'));
  await a.answer(no(0));
  assert.deepEqual(a.sent, ['a']);
  a.again();
  a.tell(run('b'));
  await a.answer(no(500));
  assert.deepEqual(a.sent, ['a', 'a', 'b']);
  await a.answer(yes);
  a.tell(run('c'));
  await a.answer(no(0)); // it may have landed, so going back to b is sent too
  a.tell(run('b'));
  assert.deepEqual(a.sent, ['a', 'a', 'b', 'c', 'b']);
});

test('an API without the route is left alone till the next launch', async () => {
  const a = phone();
  a.tell(run('a'));
  await a.answer(no(404));
  a.again();
  a.tell(run('b'));
  assert.deepEqual(a.sent, ['a']);
});

test('signed out: nothing goes, and a list still on its way or waiting never reaches the next sign-in', async () => {
  for (const next of ['me', 'you']) {
    const a = phone();
    a.tell(run('a'));
    a.tell(run('b'));
    a.p.who = undefined;
    a.signedOut();
    a.tell([]);
    a.p.who = next;
    await a.answer(yes);
    a.again();
    assert.deepEqual(a.sent, ['a'], next);
    a.tell(run('a')); // the new session hasn't heard of it
    assert.deepEqual(a.sent, ['a', 'a'], next);
  }
});
