import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { EventCard } from '@orbit/contract';
import { afterOf, keep, type Thanked } from './after.ts';

const at = (s: string) => Date.parse(`${s}+05:30`);
const MORNING = at('2026-12-31T09:00');
const ev = (id: string) => ({ id }) as EventCard;
const went = [ev('jokes'), ev('table')];

test('the newest is asked about, till it’s answered', () => {
  assert.equal(afterOf(went, {}, [], [], MORNING)?.id, 'jokes');
  const no = keep({}, 'jokes', MORNING, true); // Not now
  assert.equal(afterOf(went, no, [], [], MORNING)?.id, 'table');
  assert.equal(afterOf(went, {}, ['jokes'], [], MORNING)?.id, 'table'); // said on its ticket already
  assert.equal(afterOf([], {}, [], [], MORNING), undefined);
});

test('unanswered, it’s there for the rest of that day and never again', () => {
  const shown = keep({}, 'jokes', MORNING, false);
  assert.equal(afterOf(went, shown, [], [], at('2026-12-31T23:30'))?.id, 'jokes');
  assert.equal(afterOf(went, shown, [], [], at('2027-01-01T02:00'))?.id, 'jokes'); // the same night
  assert.equal(afterOf(went, shown, [], [], at('2027-01-01T09:00'))?.id, 'table');
});

test('a love said here stays up to be taken back, and the day it was first shown never moves', () => {
  const loved = keep(keep({}, 'jokes', MORNING, false), 'jokes', at('2027-01-02T09:00'), true);
  assert.equal(loved.jokes!.day, keep({}, 'jokes', MORNING, false).jokes!.day);
  assert.equal(afterOf(went, loved, ['jokes'], ['jokes'], MORNING)?.id, 'jokes');
  assert.equal(afterOf(went, loved, ['jokes'], [], MORNING)?.id, 'table'); // the next time the app opens
  let many: Thanked = {};
  for (let i = 0; i < 30; i++) many = keep(many, `e${i}`, MORNING, true);
  assert.equal(Object.keys(many).length, 20);
});
