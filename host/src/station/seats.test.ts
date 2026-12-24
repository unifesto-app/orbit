import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barTabs, heldSeat, opens, seatWord, seats } from './seats.ts';

type Status = 'live' | 'paused' | 'archived';
const team = (hostId: string, name: string, kind: 'venue' | 'comedy-group', r: { owner?: boolean; admin?: boolean; desk?: boolean; status?: Status }) => ({
  hostId, name, kind, owner: false, admin: false, desk: false, events: {}, eventRoles: {}, status: 'live' as Status, ...r,
});

test('venues only, owner or Admin is admin, a counter seat is desk, by name', () => {
  const me = {
    teams: [
      team('z', 'Zone Turf', 'venue', { desk: true }),
      team('c', 'Punchline', 'comedy-group', { owner: true, admin: true }),
      team('p', 'Pixel Lounge', 'venue', { owner: true }),
      team('a', 'Arena', 'venue', { admin: true }),
      team('n', 'Nothing', 'venue', {}),
    ],
  };
  assert.deepEqual(seats(me), [
    { hostId: 'a', name: 'Arena', role: 'admin', status: 'live' },
    { hostId: 'p', name: 'Pixel Lounge', role: 'admin', status: 'live' },
    { hostId: 'z', name: 'Zone Turf', role: 'desk', status: 'live' },
  ]);
  assert.deepEqual(seats({ teams: [] }), []);
});

test('an archived venue shows to its owner only, after the rest; a paused one stays where it was', () => {
  const me = {
    teams: [
      team('b', 'Bowl', 'venue', { owner: true, status: 'archived' }),
      team('x', 'Xtra', 'venue', { admin: true, status: 'archived' }), // not theirs: never shown, whatever the API sends
      team('d', 'Den', 'venue', { desk: true, status: 'archived' }),
      team('k', 'Kickoff', 'venue', { owner: true, status: 'paused' }),
      team('z', 'Zone', 'venue', { desk: true }),
    ],
  };
  assert.deepEqual(seats(me).map((s) => `${s.name} ${s.status}`), ['Kickoff paused', 'Zone live', 'Bowl archived']);
});

test('tabs: ONE_0 on drops Money, Desk opens Today alone', () => {
  assert.deepEqual(barTabs(true), ['today', 'venue']);
  assert.deepEqual(barTabs(false), ['today', 'money', 'venue']);
  assert.deepEqual(opens('admin', true), ['today', 'venue']);
  assert.deepEqual(opens('admin', false), ['today', 'money', 'venue']);
  assert.deepEqual(opens('desk', true), ['today']);
  assert.deepEqual(opens('desk', false), ['today']);
});

test('the venue looked at holds across an Archive and a Restore; a seat gone falls back to the first', () => {
  const me = (bStatus: Status) => ({ teams: [team('a', 'Arena', 'venue', { owner: true, status: bStatus }), team('c', 'Court', 'venue', { owner: true })] });
  let held = heldSeat(seats(me('live')), null);
  assert.equal(held, 'a'); // nothing picked: the first, then held
  held = heldSeat(seats(me('archived')), held); // Arena goes last
  assert.equal(seats(me('archived'))[0]!.hostId, 'c');
  assert.equal(held, 'a');
  held = heldSeat(seats(me('live')), held);
  assert.equal(held, 'a');
  assert.equal(heldSeat(seats({ teams: [team('c', 'Court', 'venue', { owner: true })] }), 'a'), 'c');
  assert.equal(heldSeat([], 'a'), null);
});

test('You: a paused or archived seat says so; no status (an API before API22) reads live', () => {
  assert.equal(seatWord('archived'), 'Archived');
  assert.equal(seatWord('paused'), 'Paused');
  assert.equal(seatWord('live'), null);
  assert.equal(seatWord(undefined), null);
});
