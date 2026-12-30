import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { InboxRow } from '@orbit/contract';

import { dayLabel, fromLine, inboxDays, markedRead, type Marks, mergePage, timeLabel } from './inbox.ts';

const NOW = Date.parse('2026-12-07T06:00:00Z'); // Mon 7 Dec, 11:30 in India

test('an India day starts at 18:30 UTC', () => {
  assert.equal(dayLabel('2026-12-06T18:29:00Z', NOW), 'Yesterday'); // 23:59 on the 6th in India
  assert.equal(dayLabel('2026-12-06T18:31:00Z', NOW), 'Today'); // 00:01 on the 7th
  assert.equal(dayLabel('2026-12-05T18:29:00Z', NOW), 'Sat 5 Dec');
  assert.equal(dayLabel('2026-12-07T06:05:00Z', NOW), 'Today'); // the phone's clock behind the API's
  assert.equal(dayLabel('2026-12-08T01:00:00Z', NOW), 'Today');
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
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffNewRequest' }), 'Orbit · Event request');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffVerifyAsked' }), 'Orbit · Verify request');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffOwnerAsked' }), 'Orbit · Owner request');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffNewSupport' }), 'Orbit · Support');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffNewReport' }), 'Orbit · Report');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffPayoutAsked' }), 'Orbit · Payouts');
  assert.equal(fromLine({ from: 'Orbit', kind: 'staffRefundFailed' }), 'Orbit · Refund');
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

const row = (id: string, at: string, read = false) => ({ id, at, read, from: 'Orbit', kind: 'staffRiskyAction', type: 'account', text: id, picture: null, opens: null }) as InboxRow;
const none = (): Marks => ({ ids: new Set(), allAt: null });

test('a first page replaces, a next page appends without repeats', () => {
  const first = mergePage(null, { items: [row('a', '2026-12-07T05:00:00Z'), row('b', '2026-12-07T04:00:00Z', true)], unread: 3, next: 'c1' }, none());
  assert.deepEqual(first.items.map((x) => x.id), ['a', 'b']);
  assert.equal(first.unread, 3);
  const next = mergePage(first, { items: [row('b', '2026-12-07T04:00:00Z', true), row('c', '2026-12-06T04:00:00Z')], unread: 3, next: null }, none());
  assert.deepEqual(next.items.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(next.next, null);
  assert.equal(next.unread, 3);
});

test('marks made here hold over a page read before they landed', () => {
  const marks: Marks = { ids: new Set(['a']), allAt: null };
  const page = mergePage(null, { items: [row('a', '2026-12-07T05:00:00Z'), row('b', '2026-12-07T04:00:00Z')], unread: 4, next: 'c1' }, marks);
  assert.deepEqual(page.items.map((x) => x.read), [true, false]);
  assert.equal(page.unread, 3);
  // A next page never raises the count, even with an older count from the API.
  assert.equal(mergePage(page, { items: [row('c', '2026-12-06T04:00:00Z')], unread: 4, next: null }, marks).unread, 3);
});

test('after Mark all read, only rows newer than it count', () => {
  const marks: Marks = { ids: new Set(), allAt: '2026-12-07T05:30:00Z' };
  const first = mergePage(null, { items: [row('n', '2026-12-07T05:40:00Z'), row('a', '2026-12-07T05:00:00Z')], unread: 9, next: 'c1' }, marks);
  assert.deepEqual(first.items.map((x) => x.read), [false, true]);
  assert.equal(first.unread, 1);
  const next = mergePage(first, { items: [row('c', '2026-12-06T04:00:00Z')], unread: 9, next: null }, marks);
  assert.equal(next.items.at(-1)!.read, true);
  assert.equal(next.unread, 1);
  assert.equal(mergePage(null, { items: [row('a', '2026-12-07T05:00:00Z')], unread: 9, next: null }, marks).unread, 0);
});
