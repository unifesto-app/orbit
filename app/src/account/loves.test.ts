// Pins how Loved it syncs with the API (loves.ts, plan F48 W11), on fakes in place of the calls.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lovesSync } from './loves.ts';
import type { MyLoved } from './loves.ts';

const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
const E3 = '33333333-3333-4333-8333-333333333333';
const tick = () => new Promise((r) => setTimeout(r, 0));
const no = (status: number, error: string) => ({ ok: false as const, status, error: { error, message: error } });
const OFFLINE = no(0, 'offline');

// A phone with one account in, a queue like the session's, and calls that answer when the test says so.
function phone(start: Omit<MyLoved, 'who'> = {}) {
  let me: MyLoved | null = { who: 'u1', ...start };
  let queue: Promise<unknown> = Promise.resolve();
  const sent: string[] = [];
  const alerts: string[] = [];
  const later: (() => void)[] = [];
  let hold = false;
  let server: string[] = [];
  const refuse = new Map<string, ReturnType<typeof no>>(); // event (or '*' for every call) -> the answer
  const answer = (key: string, data: () => unknown) =>
    new Promise<any>((resolve) => {
      const go = () => resolve(refuse.get('*') ?? refuse.get(key) ?? { ok: true, data: data() });
      if (hold) later.push(go);
      else go();
    });
  const sync = lovesSync({
    mine: () => me,
    apply: (patch) => me && (me = { ...me, ...patch }),
    serial: (send) => {
      const run = queue.then(send);
      queue = run.catch(() => {});
      return run;
    },
    get: () => (sent.push('GET'), answer('GET', () => ({ events: [...server] }))),
    mark: (id, on) =>
      (sent.push(`${on ? 'PUT' : 'DELETE'} ${id}`),
      answer(id, () => ((server = [...server.filter((x) => x !== id), ...(on ? [id] : [])]), null))),
    alert: (title) => alerts.push(title),
  });
  return {
    sync,
    sent,
    alerts,
    me: () => me,
    signOut: () => ((me = null), sync.reset()),
    switchTo: (who: string) => ((me = { who }), sync.reset()),
    server: (s: string[]) => (server = s),
    refuse: (key: string, r: ReturnType<typeof no> | null) => (r ? refuse.set(key, r) : refuse.delete(key)),
    hold: (h: boolean) => (hold = h),
    flush: async () => {
      for (let i = 0; i < 3; i++) await tick();
      later.splice(0).forEach((go) => go());
      for (let i = 0; i < 3; i++) await tick();
    },
  };
}

test('a tap is sent and kept on a yes; an old mock event stays on the phone', async () => {
  const p = phone({ lovesSent: true });
  p.sync.set(E1, true);
  p.sync.set('mock-1', true);
  await p.flush();
  assert.deepEqual(p.sent, [`PUT ${E1}`]);
  assert.deepEqual(p.me()?.loved, [E1, 'mock-1']);
  p.sync.set(E1, false);
  await p.flush();
  assert.deepEqual(p.sent, [`PUT ${E1}`, `DELETE ${E1}`]);
  assert.deepEqual(p.me()?.loved, ['mock-1']);
});

test('not over or not checked in puts the heart back quietly; offline puts it back with a note', async () => {
  const p = phone({ lovesSent: true });
  p.refuse(E1, no(409, 'notEnded'));
  p.refuse(E2, no(403, 'notAttended'));
  p.sync.set(E1, true);
  p.sync.set(E2, true);
  await p.flush();
  assert.deepEqual(p.me()?.loved, []);
  assert.deepEqual(p.alerts, []);
  p.refuse('*', OFFLINE);
  p.sync.set(E3, true);
  await p.flush();
  assert.deepEqual(p.me()?.loved, []);
  assert.deepEqual(p.alerts, ['Couldn’t change that']);
});

test('a refused tap doesn’t undo a later tap on the same event', async () => {
  const p = phone({ lovesSent: true });
  p.hold(true);
  p.sync.set(E1, true);
  p.sync.set(E1, false);
  p.refuse('*', OFFLINE);
  await p.flush(); // the PUT is refused
  p.refuse('*', null);
  await p.flush();
  assert.deepEqual(p.me()?.loved, []);
  assert.deepEqual(p.alerts, []);
});

test('a write queued for an account that has left is never sent', async () => {
  const p = phone({ lovesSent: true });
  p.hold(true);
  p.sync.set(E1, true);
  p.sync.set(E2, true); // waits behind E1 on the queue
  p.signOut();
  await p.flush();
  await p.flush();
  assert.deepEqual(p.sent.filter((s) => s.includes(E2)), []);
});

test('a read keeps the mock loves, takes the server’s, and goes again after a tap mid-read', async () => {
  const p = phone({ loved: ['mock-1', E3], lovesSent: true });
  p.server([E2]);
  p.hold(true);
  const reading = p.sync.load();
  await tick(); // the first GET is out
  p.sync.set(E1, true);
  p.hold(false);
  await p.flush();
  await reading;
  assert.equal(p.sent.filter((s) => s === 'GET').length, 2);
  assert.deepEqual(p.me()?.loved, ['mock-1', E2, E1]); // E3 was unloved on another phone: not sent back up
  assert.deepEqual(p.sent.filter((s) => s.startsWith('PUT')), [`PUT ${E1}`]);
});

test('phone loves go up once, quietly: refused or offline ones dropped, and never sent again', async () => {
  const p = phone({ loved: [E1, E2, E3, 'mock-1'] });
  p.server([E1]);
  p.refuse(E2, no(403, 'notAttended'));
  p.refuse(E3, OFFLINE);
  await p.sync.load();
  assert.deepEqual(p.sent, ['GET', `PUT ${E2}`, `PUT ${E3}`]);
  assert.deepEqual(p.me()?.loved, ['mock-1', E1]);
  assert.equal(p.me()?.lovesSent, true); // set on the first good read, even with a PUT offline
  assert.deepEqual(p.alerts, []);
  p.refuse(E3, null);
  await p.sync.load(); // the next launch: the server's win, nothing goes up
  assert.equal(p.sent.filter((s) => s.startsWith('PUT')).length, 2);
});

test('a tap on a carried-up event while its PUT is out isn’t undone by that PUT’s refusal', async () => {
  const p = phone({ loved: [E1] });
  p.refuse(E1, no(403, 'notAttended'));
  p.hold(true);
  const reading = p.sync.load();
  await p.flush(); // the GET answers; the carry-up PUT goes out and is held
  p.sync.set(E1, false); // unloved and loved again while the PUT is out
  p.sync.set(E1, true);
  await p.flush(); // the carry-up PUT is refused
  p.refuse(E1, null);
  await p.flush(); // the DELETE answers yes
  await p.flush(); // and the tap's PUT
  await reading;
  assert.deepEqual(p.sent, ['GET', `PUT ${E1}`, `DELETE ${E1}`, `PUT ${E1}`]);
  assert.deepEqual(p.me()?.loved, [E1]);
  assert.deepEqual(p.alerts, []);
});

test('a read for an account that has left lands on nothing, signed out or with another account in', async () => {
  for (const leave of ['out', 'B'] as const) {
    const p = phone({ loved: ['mock-1', E2] });
    p.server([E1]);
    p.hold(true);
    const reading = p.sync.load();
    await tick();
    if (leave === 'out') p.signOut();
    else p.switchTo('u2');
    p.hold(false);
    await p.flush();
    await reading;
    assert.deepEqual(p.me(), leave === 'out' ? null : { who: 'u2' }); // no list, no lovesSent
    assert.deepEqual(p.sent.filter((s) => s.startsWith('PUT')), []); // u1's E2 isn't carried up
  }
});

test('nothing to carry up marks it sent at once; a failing read leaves the phone as it was', async () => {
  const p = phone({ loved: [E1] });
  p.refuse('GET', no(404, 'notFound')); // an API without W10 yet
  await p.sync.load();
  assert.deepEqual(p.me()?.loved, [E1]);
  assert.equal(p.me()?.lovesSent, undefined);
  p.refuse('GET', null);
  p.server([E1]);
  await p.sync.load();
  assert.equal(p.me()?.lovesSent, true);
  assert.deepEqual(p.sent, ['GET', 'GET']);
});
