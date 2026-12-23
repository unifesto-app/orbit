import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canSend, leftLine, reachOf, sendLabel, sentMeta } from './messages.ts';

test('the button counts whoever the audience reaches', () => {
  const c = { holders: 71, notIn: 12 };
  assert.equal(sendLabel(reachOf(c, 'everyone')), 'Send to 71 people');
  assert.equal(sendLabel(reachOf(c, 'notCheckedIn')), 'Send to 12 people');
  assert.equal(sendLabel(1), 'Send to 1 person');
});

test('Send is off with no text, none left today, or nobody to reach', () => {
  assert.equal(canSend('Doors at 9', 3, 71), true);
  assert.equal(canSend('  ', 3, 71), false);
  assert.equal(canSend('Doors at 9', 0, 71), false);
  assert.equal(canSend('Doors at 9', 3, 0), false);
});

test('the left today line', () => {
  assert.equal(leftLine(3), 'By push and inbox · 3 of 3 left today');
  assert.equal(leftLine(1), 'By push and inbox · 1 of 3 left today');
  assert.equal(leftLine(0), 'That’s all 3 for today. More tomorrow.');
});

test('a sent row says when, to whom and how many, in India time', () => {
  assert.equal(sentMeta({ createdAt: '2026-12-07T13:10:00Z', audience: 'everyone', reached: 63 }), 'Mon 7 Dec · 6:40 PM · Everyone · 63 reached');
  assert.equal(sentMeta({ createdAt: '2026-12-07T13:10:00Z', audience: 'notCheckedIn', reached: 4 }), 'Mon 7 Dec · 6:40 PM · Not in yet · 4 reached');
});
