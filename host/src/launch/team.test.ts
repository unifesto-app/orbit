import assert from 'node:assert/strict';
import { test } from 'node:test';

import { inTheWay, inviteLine, inviteSays, lapsesLine, mustWait, roleRows, spokenContact, startsWord, statusMoves, statusNote, statusSays, teamLine, twoTaps, venueMoves } from './team.ts';
import type { Sales } from './money.ts';

const at = (iso: string) => Date.parse(`${iso}+05:30`);

test('a waiting invite says how old it is and how long it has left of its 14 days', () => {
  const sent = '2026-11-18T18:40:00+05:30';
  assert.equal(inviteLine(sent, at('2026-11-20T18:40:00')), 'Invited 2 days ago · 12 days left');
  assert.equal(inviteLine(sent, at('2026-11-18T19:00:00')), 'Invited today · 14 days left');
  assert.equal(inviteLine(sent, at('2026-11-19T19:00:00')), 'Invited yesterday · 13 days left');
  assert.equal(inviteLine(sent, at('2026-12-01T19:00:00')), 'Invited 13 days ago · 1 day left');
  assert.equal(inviteLine(sent, at('2026-12-02T18:40:00')), 'Expired');
});

test('an event’s team in a line', () => {
  assert.equal(teamLine({ lead: 'Arjun Rao', crew: 1 }, 1), 'Arjun Rao leads · 1 Crew · 1 invited');
  assert.equal(teamLine({ crew: 2 }, 0), '2 Crew');
  assert.equal(teamLine(undefined, 0), 'No team yet');
  assert.equal(teamLine(undefined, 2), '2 invited');
});

test('invites count India calendar days, and a bad or early time never misleads', () => {
  assert.equal(inviteLine('2026-11-16T18:00:00+05:30', at('2026-11-17T17:00:00')), 'Invited yesterday · 14 days left');
  assert.equal(inviteLine('2026-11-16T23:50:00+05:30', at('2026-11-17T09:00:00')), 'Invited yesterday · 14 days left');
  assert.equal(inviteLine('2026-11-16T09:00:00+05:30', at('2026-11-18T08:00:00')), 'Invited 2 days ago · 13 days left');
  assert.equal(inviteLine('2026-11-20T18:45:00+05:30', at('2026-11-20T18:40:00')), 'Invited today · 14 days left'); // sent 5 minutes "ahead"
  assert.equal(inviteLine('', at('2026-11-20T18:40:00')), 'Invited');
});

test('a masked number is read as its last digits', () => {
  assert.equal(spokenContact('+91 ••••• ••417'), 'number ending 417');
  assert.equal(spokenContact('sana@example.com'), 'sana@example.com');
});

const sale = (over: Partial<Sales>): Sales => ({
  eventId: 'e', endsAt: '2026-11-13T23:00:00+05:30', booked: 0, seats: 40, checkedIn: 0, salesPaise: 0, commissionPaise: 0,
  feesPaise: 0, feeBy: 'buyers', refundedPaise: 0, paidOutPaise: 0, openRefundsPaise: 0, refundsWaiting: 0, ...over,
});

test('pausing waits for events with bookings to end and refunds to close', () => {
  const now = at('2026-11-20T18:40:00');
  assert.equal(mustWait([sale({ booked: 31, endsAt: '2026-11-20T23:00:00+05:30' })], now), true);
  assert.equal(mustWait([sale({ refundsWaiting: 1 })], now), true);
  assert.equal(mustWait([sale({ booked: 38 }), sale({ booked: 0, endsAt: '2026-11-27T23:00:00+05:30' })], now), false);
});

test('status moves: who gets which, and Not yet while they must wait', () => {
  const labels = (r: { label: string; value?: string; open: boolean }[]) => r.map((m) => `${m.label}${m.value ? `: ${m.value}` : ''}${m.open ? ' >' : ''}`);
  assert.deepEqual(labels(statusMoves('live', true, false)), ['Pause host >', 'Archive host >']);
  assert.deepEqual(labels(statusMoves('live', true, true)), ['Pause host: Not yet', 'Archive host: Not yet']);
  assert.deepEqual(labels(statusMoves('paused', true, true)), ['Resume host >', 'Archive host: Not yet']);
  assert.deepEqual(labels(statusMoves('archived', true, false)), ['Restore host >']);
  assert.deepEqual(statusMoves('suspended', true, false), []);
  assert.deepEqual(statusMoves('live', false, false), []);
  // Each move posts to its own route: POST /hosts/:id/<action>.
  const actions = (s: Parameters<typeof statusMoves>[0]) => statusMoves(s, true, false).map((m) => m.action);
  assert.deepEqual(actions('live'), ['pause', 'archive']);
  assert.deepEqual(actions('paused'), ['resume', 'archive']);
  assert.deepEqual(actions('archived'), ['restore']);
  assert.match(statusNote('live', false, false)!, /Only the owner/);
  assert.match(statusNote('live', true, true)!, /waits till/);
  assert.equal(statusNote('archived', true, false), undefined);
  assert.match(statusNote('suspended', true, false)!, /suspended/);
});

test('Play Partner: what each role can see, when it starts, when an invite lapses', () => {
  assert.deepEqual(roleRows('Desk'), [['Can', 'Walk-ins, blocks, no-shows'], ['Can’t see', 'Money, prices, settings']]);
  assert.deepEqual(roleRows('Admin'), [['Can', 'Everything, money too']]);
  assert.equal(startsWord('Desk'), 'When they accept');
  assert.equal(startsWord('Admin'), 'Once you confirm it’s them');
  assert.equal(lapsesLine(at('2026-12-08T18:40:00')), 'Tue 22 Dec, if not accepted');
});

test('an accepted Admin invite: only its sender confirms, naming who accepted', () => {
  assert.deepEqual(inviteSays({ contact: '+919876543210', accepted: true, acceptedBy: 'Rahul Verma', byYou: true }), {
    confirm: 'Confirm Rahul Verma', says: 'Check Rahul Verma is who you meant. Admins see everything, money too.',
  });
  assert.deepEqual(inviteSays({ contact: 'r@x.in', accepted: true, acceptedBy: 'Rahul Verma', byYou: false, adder: 'Priya Nair' }), { confirm: null, says: 'Priya Nair confirms it.' });
  assert.deepEqual(inviteSays({ contact: 'r@x.in', accepted: false, byYou: true }), { confirm: null, says: null });
  // No name on the accepter's account: the contact it went to, never "them".
  for (const acceptedBy of [null, undefined, ' '])
    assert.deepEqual(inviteSays({ contact: '+919876543210', accepted: true, acceptedBy, byYou: true }), {
      confirm: 'Confirm +919876543210', says: 'Check +919876543210 is who you meant. Admins see everything, money too.',
    });
});

test('venue status moves: the owner’s, none while suspended, Not yet while something is in the way', () => {
  const show = (r: ReturnType<typeof venueMoves>) => r.map((m) => `${m.label}${m.wait ? ': Not yet' : ''}`);
  assert.deepEqual(show(venueMoves('live', true, false)), ['Pause venue', 'Archive venue']);
  assert.deepEqual(show(venueMoves('live', true, true)), ['Pause venue: Not yet', 'Archive venue: Not yet']);
  assert.deepEqual(show(venueMoves('paused', true, true)), ['Resume venue', 'Archive venue: Not yet']);
  assert.deepEqual(show(venueMoves('archived', true, true)), ['Restore venue']);
  assert.deepEqual(venueMoves('suspended', true, false), []); // staff's to lift: the API refuses every owner move
  assert.deepEqual(venueMoves('live', false, false), []);
  assert.deepEqual(venueMoves('archived', false, false), []);
  assert.deepEqual((['pause', 'archive', 'resume', 'restore'] as const).map(twoTaps), [true, true, false, false]);
});

const quiet = { busy: false, bookings: [], more: 0, lastEndsAt: null, refunds: 0, payout: null };
const busy = {
  busy: true,
  bookings: [
    { kind: 'slot' as const, id: 'c1', name: 'Gaming PCs', startsAt: '2026-12-08T18:15:00+05:30', endsAt: '2026-12-08T20:15:00+05:30', booked: 2 },
    { kind: 'event' as const, id: 'e1', name: 'LAN night', startsAt: '2026-12-09T19:30:00+05:30', endsAt: '2026-12-09T23:00:00+05:30', booked: 31 },
  ],
  more: 11,
  lastEndsAt: '2026-12-19T23:00:00+05:30',
  refunds: 0,
  payout: { amountPaise: 1_824_000, count: 1 },
};

test('the status sheet says what a first tap does and what Pause and Archive wait for', () => {
  const now = at('2026-12-08T18:40:00');
  assert.equal(statusSays('live', true, 'Kickoff Arena', null, quiet), null);
  assert.equal(statusSays('live', true, 'Kickoff Arena', 'pause', quiet), 'Nobody can find or book Kickoff Arena till you resume.');
  assert.equal(statusSays('paused', true, 'Kickoff Arena', 'archive', quiet), 'Kickoff Arena goes off Orbit till you restore it.');
  assert.equal(statusSays('live', true, 'Respawn Zone', null, busy), 'Not yet. Pause and Archive open once these bookings have ended and the payout is paid.');
  assert.equal(statusSays('paused', true, 'Respawn Zone', null, { ...quiet, busy: true, refunds: 2 }), 'Not yet. Archive opens once the refunds are settled.');
  assert.match(statusSays('suspended', true, 'Respawn Zone', null, null)!, /suspended/);
  assert.match(statusSays('live', false, 'Respawn Zone', null, null)!, /Only the owner/);
  assert.equal(statusSays('archived', true, 'Respawn Zone', null, null), null);
  assert.deepEqual(inTheWay(busy, now), [
    { who: 'Gaming PCs', what: '2 booked · 6:15 to 8:15 PM', when: 'Today' },
    { who: 'LAN night', what: '31 tickets · 7:30 to 11:00 PM', when: 'Wed 9 Dec' },
    { who: '11 more bookings', what: 'The last ends Sat 19 Dec, 11:00 PM', when: '' },
    { who: 'Payout asked', what: 'On its way', when: '₹18,240' },
  ]);
  assert.deepEqual(inTheWay(quiet, now), []);
});
