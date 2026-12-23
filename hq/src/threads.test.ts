import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { StaffSupportThread } from '@orbit/contract';

import { statusAction, statusOf, STATUS_CHIPS, threadHead, threadRow } from './threads.ts';

const now = Date.parse('2026-12-06T06:00:00Z'); // 11:30 in India
const t: StaffSupportThread = {
  id: 't',
  app: 'orbit',
  status: 'open',
  updatedAt: '2026-12-06T04:28:00Z', // 9:58 India
  createdAt: '2026-12-06T04:10:00Z', // 9:40 India
  preview: 'The ticket QR won’t open',
  person: { id: 'p', name: null, phone: '+91 ••••••3210', email: 'r•••@gmail.com' },
  messages: [],
};

test('chips, rows and the head', () => {
  assert.deepEqual(STATUS_CHIPS.map((c) => c.label), ['Open', 'Answered', 'Closed']);
  assert.equal(statusOf('answered'), 'answered');
  assert.equal(statusOf('nope'), 'open');
  assert.deepEqual(threadRow(t, now), { face: '?', title: '+91 ••••••3210', sub: 'Orbit · The ticket QR won’t open', side: '9:58' });
  assert.equal(threadRow({ ...t, updatedAt: '2026-12-05T04:00:00Z' }, now).side, 'Yesterday');
  assert.deepEqual(threadHead(t, now), {
    title: '+91 ••••••3210',
    tags: [{ text: 'Open', tone: 'act' }, { text: 'Orbit', tone: 'plain' }],
    contact: '+91 ••••••3210 · r•••@gmail.com · since 9:40',
  });
});

test('Close an open or answered thread, Reopen a closed one', () => {
  assert.deepEqual(statusAction({ status: 'open' }), { label: 'Close', status: 'closed' });
  assert.deepEqual(statusAction({ status: 'answered' }), { label: 'Close', status: 'closed' });
  assert.deepEqual(statusAction({ status: 'closed' }), { label: 'Reopen', status: 'open' });
});
