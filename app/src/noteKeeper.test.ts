import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

import { noteKeeper } from './noteKeeper.ts';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout'] });
});
const keeper = () => {
  const said: string[] = [];
  return { k: noteKeeper((w) => said.push(w)), said };
};
const undo = (run = () => {}) => ({ text: 'Removed from saved', action: { label: 'Undo', run } });

test('4 seconds to read, 10 with something to tap', () => {
  const { k } = keeper();
  k.show({ text: 'Link copied' });
  mock.timers.tick(3999);
  assert.ok(k.now());
  mock.timers.tick(1);
  assert.equal(k.now(), null);
  k.show(undo());
  mock.timers.tick(9999);
  assert.ok(k.now());
  mock.timers.tick(1);
  assert.equal(k.now(), null);
});

test('a new one takes its place, with its own time', () => {
  const { k } = keeper();
  k.show({ text: 'Link copied' });
  mock.timers.tick(3000);
  k.show({ text: 'Asked' });
  mock.timers.tick(3000);
  assert.equal(k.now()?.text, 'Asked');
  mock.timers.tick(1000);
  assert.equal(k.now(), null);
});

test('with a screen reader on it stays, and one that was up already does too', () => {
  const { k } = keeper();
  k.show(undo());
  k.stay(true);
  mock.timers.tick(60_000);
  assert.ok(k.now());
  k.hide();
  k.show({ text: 'Link copied' });
  mock.timers.tick(60_000);
  assert.ok(k.now());
  k.stay(false); // switched off, and with it the Close: it goes by itself again
  mock.timers.tick(4000);
  assert.equal(k.now(), null);
});

test('its button works once, and not for a note that has gone', () => {
  let times = 0;
  const { k } = keeper();
  k.show(undo(() => times++));
  const note = k.now()!;
  k.tapped(note);
  k.tapped(note);
  assert.deepEqual([times, k.now()], [1, null]);
  k.show({ text: 'Link copied' });
  k.tapped(note);
  assert.deepEqual([times, k.now()?.text], [1, 'Link copied']);
});

test('a button that shows another note leaves that one up', () => {
  const { k } = keeper();
  k.show(undo(() => k.show({ text: 'That didn’t save' })));
  k.tapped(k.now()!);
  assert.equal(k.now()?.text, 'That didn’t save');
});

test('only a change is told, and the whole note is said', () => {
  let told = 0;
  const { k, said } = keeper();
  k.subscribe(() => told++);
  k.hide();
  k.stay(true);
  k.stay(false);
  assert.equal(told, 0);
  k.show({ text: 'You have 1,000 saved', small: 'Remove some first', action: { label: 'See them', run: () => {} } });
  assert.deepEqual([told, said], [1, ['You have 1,000 saved. Remove some first. See them']]);
});
