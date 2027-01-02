import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Finding, finder } from './looking.ts';

class Blocked extends Error {}
// A phone whose answers come when the test says.
function phone(o: { status?: 'ask' | 'on' | 'blocked'; yes?: boolean } = {}) {
  const said: Finding[] = [];
  const places: string[] = [];
  const looks: { come: (name: string) => void; fail: (e: Error) => void }[] = [];
  const at = { status: o.status ?? ('on' as const) } as { status: 'ask' | 'on' | 'blocked' };
  const f = finder<string>({
    status: async () => at.status,
    ask: async () => o.yes ?? true,
    locate: () => new Promise((come, fail) => looks.push({ come, fail })),
    isBlocked: (e) => e instanceof Blocked,
    found: (n) => places.push(n),
    say: (s) => said.push(s),
  });
  return { f, said, places, looks, at };
}
const soon = () => new Promise((r) => setTimeout(r));

test('allowed, it looks and finds', async () => {
  const p = phone();
  void p.f.find();
  await soon();
  assert.deepEqual(p.said, ['finding']);
  p.looks[0]!.come('Gachibowli');
  await soon();
  assert.deepEqual([p.said, p.places], [['finding', 'found'], ['Gachibowli']]);
});

test('an answer after Stop is let go, and so is a failure', async () => {
  const p = phone();
  void p.f.find();
  await soon();
  p.f.stop();
  p.looks[0]!.come('Gachibowli');
  await soon();
  assert.deepEqual([p.said, p.places], [['finding', 'idle'], []]);
  void p.f.find();
  await soon();
  p.f.stop();
  p.looks[1]!.fail(new Error('timed out'));
  await soon();
  assert.deepEqual(p.said, ['finding', 'idle', 'finding', 'idle']);
});

test('looking again, only the second answer counts', async () => {
  const p = phone();
  void p.f.find();
  await soon();
  p.f.stop();
  void p.f.find();
  await soon();
  p.looks[0]!.come('Kochi');
  p.looks[1]!.come('Gachibowli');
  await soon();
  assert.deepEqual(p.places, ['Gachibowli']);
});

test('never asked: Orbit says why first, and the phone asks on Continue', async () => {
  const p = phone({ status: 'ask' });
  await p.f.find();
  assert.deepEqual([p.said, p.looks.length], [['ask'], 0]);
  void p.f.go();
  await soon();
  assert.deepEqual([p.said, p.looks.length], [['ask', 'asking', 'finding'], 1]);
});

test('a no to the phone is off', async () => {
  const p = phone({ status: 'ask', yes: false });
  await p.f.go();
  assert.deepEqual(p.said, ['asking', 'off']);
});

test('closed while the phone asks, a yes looks for nothing', async () => {
  const p = phone({ status: 'ask' });
  const asked = p.f.go();
  p.f.stop();
  await asked;
  assert.deepEqual([p.said, p.looks.length], [['asking', 'idle'], 0]);
});

test('switched off, and turned off as it looked', async () => {
  const p = phone({ status: 'blocked' });
  await p.f.find();
  assert.deepEqual(p.said, ['off']);
  p.at.status = 'on';
  void p.f.find();
  await soon();
  p.looks[0]!.fail(new Blocked());
  await soon();
  assert.deepEqual(p.said, ['off', 'finding', 'off']);
});

test('no answer in time has failed', async () => {
  const p = phone();
  void p.f.find();
  await soon();
  p.looks[0]!.fail(new Error('timed out'));
  await soon();
  assert.deepEqual(p.said, ['finding', 'failed']);
});

test('back from Settings with it on, the button is there to tap; still off, nothing changes', async () => {
  const p = phone({ status: 'blocked' });
  await p.f.find();
  await p.f.back();
  assert.deepEqual(p.said, ['off']);
  p.at.status = 'on';
  await p.f.back();
  assert.deepEqual([p.said, p.looks.length], [['off', 'idle'], 0]);
});
