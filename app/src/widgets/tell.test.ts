import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Running, teller } from './tell.ts';

const on = (token: string): Running[] => [{ token, on: 'ticket', id: 'b1' }];
const settle = () => new Promise((r) => setImmediate(r));

// A phone, and an API that answers when told to.
function phone() {
  const p = { who: 'me#1' as string | undefined, list: [] as Running[] | null, sent: [] as string[], answer: (_status: number) => {} };
  const tell = teller({
    who: () => p.who,
    list: async () => p.list,
    put: (running) =>
      new Promise((done) => {
        p.sent.push(`${p.who} ${running.map((r) => r.token).join() || 'none'}`);
        p.answer = (status) => done(status === 204 ? { ok: true } : { ok: false, status });
      }),
  });
  const say = async (list: Running[] | null, again?: boolean) => ((p.list = list), void tell(again), settle());
  const answer = async (status = 204) => (p.answer(status), settle());
  return Object.assign(p, { say, reply: answer });
}

test('each list once, and none from a phone without Live Activities', async () => {
  const p = phone();
  await p.say(null);
  assert.deepEqual(p.sent, []);
  await p.say(on('a'));
  await p.reply();
  await p.say(on('a'), true);
  assert.deepEqual(p.sent, ['me#1 a']);
  await p.say([]);
  await p.reply();
  assert.deepEqual(p.sent, ['me#1 a', 'me#1 none']);
});

test('one at a time, the newest last, those between passed over', async () => {
  const p = phone();
  await p.say(on('a'));
  await p.say(on('b'));
  await p.say(on('c'));
  assert.deepEqual(p.sent, ['me#1 a']);
  await p.reply();
  assert.deepEqual(p.sent, ['me#1 a', 'me#1 c']);
});

test('one not taken goes again at the front or once it changes, not at every draw; a 404 never this launch', async () => {
  const p = phone();
  await p.say(on('a'));
  await p.reply(0);
  await p.say(on('a'));
  assert.equal(p.sent.length, 1);
  await p.say(on('a'), true);
  await p.reply(500);
  await p.say(on('b'));
  await p.reply(404);
  await p.say(on('c'), true);
  assert.deepEqual(p.sent, ['me#1 a', 'me#1 a', 'me#1 b']);
});

test('signed out in between: never sent in the next account’s name, which gets its own', async () => {
  const p = phone();
  p.list = on('a');
  void p.say(on('a'));
  p.who = undefined; // while the list is read
  await settle();
  assert.deepEqual(p.sent, []);
  p.who = 'me#1';
  await p.say(on('a'));
  p.who = 'you#2'; // while it's going out
  await p.say(on('a'));
  await p.reply();
  assert.deepEqual(p.sent, ['me#1 a', 'you#2 a']);
});
