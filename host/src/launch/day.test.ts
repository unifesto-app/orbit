import assert from 'node:assert/strict';
import { test } from 'node:test';

import { anySales, asks, checkInOpen, dayWord, doorLine, doorOf, draftLine, pastLine, sections, soldLine, split, startsToday } from './day.ts';

const at = (iso: string) => Date.parse(`${iso}+05:30`);
const now = at('2026-11-20T09:00:00');

test('an evening start today is Tonight, a daytime one Today', () => {
  assert.equal(dayWord('2026-11-20T20:00:00+05:30', now), 'Tonight');
  assert.equal(dayWord('2026-11-20T11:00:00+05:30', now), 'Today');
});

test('a start on the next India day is Tomorrow, even before midnight UTC', () => {
  assert.equal(dayWord('2026-11-21T09:00:00+05:30', now), 'Tomorrow');
  assert.equal(dayWord('2026-11-21T01:00:00+05:30', at('2026-11-20T23:00:00')), 'Tomorrow');
});

test('an event still running from an earlier day takes its word from now', () => {
  assert.equal(dayWord('2026-11-19T21:00:00+05:30', at('2026-11-20T00:30:00')), 'Tonight');
  assert.equal(dayWord('2026-11-19T21:00:00+05:30', at('2026-11-20T14:00:00')), 'Today');
});

test('check-in opens 24 hours before the start and closes 3 hours after the end', () => {
  const start = '2026-11-20T20:00:00+05:30';
  const end = '2026-11-20T23:00:00+05:30';
  assert.equal(checkInOpen(start, end, at('2026-11-19T19:59:00')), false);
  assert.equal(checkInOpen(start, end, at('2026-11-19T20:00:00')), true);
  assert.equal(checkInOpen(start, end, at('2026-11-21T02:00:00')), true);
  assert.equal(checkInOpen(start, end, at('2026-11-21T02:01:00')), false);
});

const ev = (id: string, start: string, end: string) => ({ id, startsAt: `${start}+05:30`, endsAt: `${end}+05:30` });
const ends = (e: { endsAt: string }) => e.endsAt;
const ids = (es: { id: string }[]) => es.map((e) => e.id);

test('open events group under their word, the group starting soonest first', () => {
  const fri = ev('fri-show', '2026-11-20T21:00:00', '2026-11-20T23:00:00'); // ended, door still open
  const morning = ev('sat-morning', '2026-11-21T11:00:00', '2026-11-21T13:00:00');
  const evening = ev('sat-show', '2026-11-21T20:00:00', '2026-11-21T22:00:00');
  const { groups } = split([morning, evening, fri], ends, at('2026-11-21T00:30:00'));
  assert.deepEqual(
    groups.map((g) => [g.word, ids(g.events)]),
    [
      ['Tonight', ['fri-show', 'sat-show']],
      ['Today', ['sat-morning']],
    ],
  );
});

test('more than 24 hours ahead is coming, ended over 3 hours ago is past, newest first', () => {
  const now = at('2026-11-20T18:40:00');
  const soon = ev('next-week', '2026-11-27T20:00:00', '2026-11-27T23:00:00');
  const old = ev('old', '2026-11-06T20:00:00', '2026-11-06T23:00:00');
  const last = ev('last', '2026-11-13T20:00:00', '2026-11-13T23:00:00');
  const { groups, next, past } = split([soon, old, last], ends, now);
  assert.deepEqual(groups, []);
  assert.deepEqual(ids(next), ['next-week']);
  assert.deepEqual(ids(past), ['last', 'old']);
});

test('a card shows its date unless it starts on today\'s India day', () => {
  assert.equal(startsToday('2026-11-21T20:00:00+05:30', at('2026-11-21T00:30:00')), true);
  assert.equal(startsToday('2026-11-20T21:00:00+05:30', at('2026-11-21T00:30:00')), false);
});

const row = (id: string, start: string, end: string, more: { status?: 'published' | 'cancelled'; sold?: number; capacity?: number | null } = {}): { id: string; status: 'published' | 'cancelled'; sold: number; capacity: number | null; startsAt: string; endsAt: string | null } => ({
  id,
  status: more.status ?? ('published' as const),
  sold: more.sold ?? 0,
  capacity: more.capacity === undefined ? 120 : more.capacity,
  startsAt: `${start}+05:30`,
  endsAt: `${end}+05:30`,
});

test('Tonight holds open events; a cancelled one stays in Coming up, first', () => {
  const now = at('2026-12-12T19:00:00');
  const show = row('show', '2026-12-12T20:00:00', '2026-12-12T23:00:00');
  const off = row('off', '2026-12-12T21:00:00', '2026-12-12T23:00:00', { status: 'cancelled' });
  const later = row('later', '2026-12-18T20:00:00', '2026-12-18T23:00:00');
  const old = row('old', '2026-12-04T20:00:00', '2026-12-04T23:00:00');
  const s = sections([later, old, off, show], now);
  assert.deepEqual(s.tonight.map((g) => [g.word, ids(g.events)]), [['Tonight', ['show']]]);
  assert.deepEqual(ids(s.coming), ['off', 'later']);
  assert.deepEqual(ids(s.past), ['old']);
});

test('the door line has the date only when it starts on another day', () => {
  assert.equal(doorLine('2026-12-12T20:00:00+05:30', at('2026-12-12T19:00:00')), '8:00 PM · Check-in open');
  assert.equal(doorLine('2026-12-13T11:00:00+05:30', at('2026-12-12T19:00:00')), 'Sun 13 Dec · 11:00 AM · Check-in open');
});

test('the door counts in of the tickets sold, whatever the capacity', () => {
  assert.equal(doorOf({ sold: 33 }), 33);
  assert.equal(doorOf({ sold: 0 }), 0); // no bar then
});

test('sections: no end means it ends at its start; a show running since yesterday is Tonight; a cancelled one past is Past', () => {
  const now = at('2026-12-13T00:30:00');
  const noEnd = { ...row('no-end', '2026-12-20T20:00:00', '2026-12-20T20:00:00'), endsAt: null };
  const oldNoEnd = { ...row('old-no-end', '2026-12-01T20:00:00', '2026-12-01T20:00:00'), endsAt: null };
  const running = row('running', '2026-12-12T21:00:00', '2026-12-13T02:00:00');
  const gone = row('gone', '2026-12-05T20:00:00', '2026-12-05T23:00:00', { status: 'cancelled' });
  const s = sections([noEnd, oldNoEnd, running, gone], now);
  assert.deepEqual(s.tonight.map((g) => [g.word, ids(g.events)]), [['Tonight', ['running']]]);
  assert.deepEqual(ids(s.coming), ['no-end']);
  assert.deepEqual(ids(s.past), ['gone', 'old-no-end']);
});

test('row lines: sold of capacity, sold alone with no limit, cancelled; a draft\'s date or none', () => {
  assert.equal(soldLine(row('a', '2026-12-12T20:00:00', '2026-12-12T23:00:00', { sold: 86 })), 'Sat 12 Dec · 86 of 120 sold');
  assert.equal(soldLine(row('a', '2026-12-12T20:00:00', '2026-12-12T23:00:00', { sold: 86, capacity: null })), 'Sat 12 Dec · 86 sold');
  assert.equal(soldLine(row('a', '2026-12-12T20:00:00', '2026-12-12T23:00:00', { status: 'cancelled' })), 'Sat 12 Dec · Cancelled');
  assert.equal(draftLine('2027-01-10T19:00:00+05:30'), 'Sun 10 Jan · 7:00 PM');
  assert.equal(draftLine(null), 'No date yet');
});

test('Past folds into one line, from the newest', () => {
  assert.equal(pastLine([{ startsAt: '2026-12-04T20:00:00+05:30' }, ...Array(5).fill({ startsAt: '2026-11-01T20:00:00+05:30' })]), '6 events · last on Fri 4 Dec');
  assert.equal(pastLine([{ startsAt: '2026-12-04T20:00:00+05:30' }]), '1 event · last on Fri 4 Dec');
  assert.equal(pastLine([]), '');
  assert.equal(pastLine(Array(50).fill({ startsAt: '2026-12-04T20:00:00+05:30' })), '50+ events · last on Fri 4 Dec'); // the API's cut
});

test('Needs you lists only what waits: a payout, accepted invites this Admin sent', () => {
  const got = asks({
    readyPaise: 650_000,
    invites: [
      { accepted: true, addedBy: 'me' },
      { accepted: false, addedBy: 'me' },
      { accepted: true, addedBy: 'other' },
    ],
    me: 'me',
  });
  assert.deepEqual(got.map((a) => `${a.n} ${a.what}`), ['1 payout ready', '1 invite waiting']);
  assert.deepEqual(asks({ readyPaise: 0, invites: [], me: 'me' }), []);
  assert.deepEqual(asks({ readyPaise: null, invites: [], me: 'me' }), []); // a new host
  assert.deepEqual(asks({ readyPaise: 5000, held: true, invites: [], me: 'me' }), []); // on hold for a change of owner
});

test('charts show once anything sold or earned', () => {
  assert.equal(anySales([{ tickets: 0, earningsPaise: 0 }]), false);
  assert.equal(anySales([{ tickets: 0, earningsPaise: 0 }, { tickets: 2, earningsPaise: 96_000 }]), true);
  assert.equal(anySales([{ tickets: 0, earningsPaise: -48_000 }]), true); // a refund of an earlier sale still draws
});
