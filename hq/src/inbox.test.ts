import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayLabel, fromLine, inboxDays, markedRead, timeLabel } from './inbox.ts';

const NOW = Date.parse('2026-12-07T06:00:00Z'); // Mon 7 Dec, 11:30 in India

test('an India day starts at 18:30 UTC', () => {
  assert.equal(dayLabel('2026-12-06T18:29:00Z', NOW), 'Yesterday'); // 23:59 on the 6th in India
  assert.equal(dayLabel('2026-12-06T18:31:00Z', NOW), 'Today'); // 00:01 on the 7th
  assert.equal(dayLabel('2026-12-05T18:29:00Z', NOW), 'Sat 5 Dec');
  // Just after midnight in India, a row from 23:59 the evening before is already Yesterday.
  assert.equal(dayLabel('2026-12-07T18:29:00Z', Date.parse('2026-12-07T18:31:00Z')), 'Yesterday');
});

test('older days by weekday and date, the year only when it differs', () => {
  assert.equal(dayLabel('2026-12-04T04:00:00Z', NOW), 'Fri 4 Dec');
  const newYear = Date.parse('2026-01-01T03:00:00Z'); // Thu 1 Jan 2026 in India
  assert.equal(dayLabel('2025-12-31T18:29:00Z', newYear), 'Yesterday');
  assert.equal(dayLabel('2025-12-30T10:00:00Z', newYear), 'Tue 30 Dec 2025');
  assert.equal(dayLabel('2025-12-31T18:31:00Z', newYear), 'Today');
});

test('times are 24-hour India time', () => {
  assert.equal(timeLabel('2026-12-07T05:12:00Z'), '10:42');
  assert.equal(timeLabel('2026-12-07T03:35:00Z'), '9:05');
  assert.equal(timeLabel('2026-12-06T18:30:00Z'), '0:00');
  assert.equal(timeLabel('2026-12-06T13:00:00Z'), '18:30');
});

test('the from line names the kind', () => {
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffRiskyAction' }), 'Orbit · Risky action');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffGrantEnded' }), 'Orbit · Access');
  assert.equal(fromLine({ from: 'Orbit', kind: 'providerFailing' }), 'Orbit · Delivery');
  assert.equal(fromLine({ from: 'Orbit', kind: 'eventRequestAnswered' }), 'Orbit');
});

test('grouped newest first under each day', () => {
  const rows = [
    { id: 'a', at: '2026-12-04T04:00:00Z' },
    { id: 'b', at: '2026-12-07T05:00:00Z' },
    { id: 'c', at: '2026-12-06T18:31:00Z' },
    { id: 'd', at: '2026-12-06T18:29:00Z' },
  ];
  assert.deepEqual(
    inboxDays(rows, NOW).map((d) => [d.day, d.items.map((x) => x.id)]),
    [
      ['Today', ['b', 'c']],
      ['Yesterday', ['d']],
      ['Fri 4 Dec', ['a']],
    ],
  );
  assert.deepEqual(inboxDays([], NOW), []);
});

test('the unread count after marking', () => {
  const rows = [
    { id: 'a', read: false },
    { id: 'b', read: true },
    { id: 'c', read: false },
  ];
  const one = markedRead(rows, 5, ['a']); // 5: three more unread on pages not read in
  assert.equal(one.unread, 4);
  assert.deepEqual(one.items.map((x) => x.read), [true, true, false]);
  assert.equal(markedRead(rows, 5, ['b']).unread, 5); // already read
  assert.equal(markedRead(rows, 0, ['a']).unread, 0);
  const all = markedRead(rows, 5);
  assert.equal(all.unread, 0);
  assert.ok(all.items.every((x) => x.read));
});
