import assert from 'node:assert/strict';
import { test } from 'node:test';

import { adminHosts, chosen, eventSeats, landing, toEditor } from './hosts.ts';

const team = (hostId: string, name: string, admin: boolean, eventRoles: Record<string, 'lead' | 'crew'> = {}) => ({
  hostId,
  name,
  kind: 'other',
  owner: false,
  admin,
  desk: false,
  events: {},
  eventRoles,
  status: 'live' as const,
});

test('only Admin seats are hosts Event Partner opens, each with its monogram', () => {
  const hosts = adminHosts({ teams: [team('a', 'Punchline Collective', true), team('b', 'Jam Night', false)] });
  assert.deepEqual(
    hosts.map((h) => [h.id, h.name, h.initials]),
    [['a', 'Punchline Collective', 'PC']],
  );
  assert.ok(hosts[0]!.bg && hosts[0]!.fg);
});

test('the picked host, the only one, or none (welcome, or the picker with several)', () => {
  const [a, b] = adminHosts({ teams: [team('a', 'A', true), team('b', 'B', true)] });
  assert.equal(chosen([a!, b!], 'b'), b);
  assert.equal(chosen([a!, b!], null), null); // several and no pick: ask, never silently the first
  assert.equal(chosen([a!, b!], 'gone'), null); // a pick no longer theirs
  assert.equal(chosen([a!], null), a);
  assert.equal(chosen([a!], 'gone'), a);
  assert.equal(chosen([], 'a'), null);
});

test('an Event lead lands on their event; Crew on its Scan, in Event Partner and the Crew app', () => {
  const lead = { teams: [team('h', 'Punchline', false, { e1: 'lead' })] };
  assert.deepEqual(landing(lead, 'launch', null), { pathname: '/event/[id]', params: { id: 'e1' } });
  const crew = { teams: [team('h', 'Punchline', false, { e2: 'crew' })] };
  const door = { pathname: '/scan', params: { hostId: 'h', eventId: 'e2' } };
  assert.deepEqual(landing(crew, 'launch', null), door);
  assert.deepEqual(landing(crew, 'crew', null), door);
  assert.equal(landing(lead, 'crew', null), null); // the Crew app's own screen
  // A lead seat beats a crew one, whichever host lists first.
  const both = { teams: [team('x', 'X', false, { c: 'crew' }), team('y', 'Y', false, { l: 'lead' })] };
  assert.deepEqual(landing(both, 'launch', null), { pathname: '/event/[id]', params: { id: 'l' } });
});

test('an Admin lands as before, event seats or not; an ended seat (gone from /me) lands on welcome', () => {
  const admin = { teams: [team('a', 'A', true, { e1: 'lead' })] };
  assert.deepEqual(landing(admin, 'launch', null), { pathname: '/events' });
  assert.deepEqual(eventSeats(admin), []); // an Admin sees every event of the host
  const two = { teams: [team('a', 'A', true), team('b', 'B', true), team('c', 'C', false, { e: 'lead' })] };
  assert.deepEqual(landing(two, 'launch', null), { pathname: '/pick' });
  assert.deepEqual(landing(two, 'launch', 'b'), { pathname: '/events' });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false)] }, 'launch', null), { pathname: '/welcome' });
  assert.deepEqual(landing({ teams: [] }, 'launch', null), { pathname: '/welcome' });
});

test('welcome moves on once a seat starts: a new lead to the event, new Crew to the door; no seat stays', () => {
  const before = { teams: [] };
  assert.deepEqual(landing(before, 'launch', null), { pathname: '/welcome' });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false, { e: 'lead' })] }, 'launch', null), { pathname: '/event/[id]', params: { id: 'e' } });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false, { e: 'crew' })] }, 'launch', null), {
    pathname: '/scan',
    params: { hostId: 'h', eventId: 'e' },
  });
});

test('two seats of the same role: the first in /me (the API lists the soonest first) wins', () => {
  const leads = { teams: [team('h', 'H', false, { soon: 'lead', later: 'lead' })] };
  assert.deepEqual(landing(leads, 'launch', null), { pathname: '/event/[id]', params: { id: 'soon' } });
  const crews = { teams: [team('a', 'A', false, { soon: 'crew' }), team('b', 'B', false, { later: 'crew' })] };
  assert.deepEqual(landing(crews, 'crew', null), { pathname: '/scan', params: { hostId: 'a', eventId: 'soon' } });
});

test("the Crew app opens a Crew seat's door, never an Admin's or a lead's; no Crew seat is its own screen (null)", () => {
  const adminAndCrew = { teams: [team('a', 'A', true), team('b', 'B', false, { e: 'crew' })] };
  assert.deepEqual(landing(adminAndCrew, 'crew', null), { pathname: '/scan', params: { hostId: 'b', eventId: 'e' } });
  assert.deepEqual(landing(adminAndCrew, 'launch', null), { pathname: '/events' });
  assert.equal(landing({ teams: [team('a', 'A', true, { e: 'crew' })] }, 'crew', null), null); // an Admin's seat doesn't count
  const leadThenCrew = { teams: [team('h', 'H', false, { soon: 'lead', later: 'crew' })] };
  assert.deepEqual(landing(leadThenCrew, 'crew', null), { pathname: '/scan', params: { hostId: 'h', eventId: 'later' } });
  assert.deepEqual(landing(leadThenCrew, 'launch', null), { pathname: '/event/[id]', params: { id: 'soon' } });
  assert.equal(landing({ teams: [] }, 'crew', null), null);
  assert.equal(landing({ teams: [team('h', 'H', false)] }, 'crew', null), null); // the seat ended: gone from /me
});

test('a draft opens its editor for its own host’s Admin only', () => {
  const draft = { status: 'draft' as const, hostId: 'a' };
  assert.equal(toEditor({ teams: [team('a', 'A', true)] }, draft), true);
  assert.equal(toEditor({ teams: [team('a', 'A', false, { e1: 'lead' })] }, draft), false);
  assert.equal(toEditor({ teams: [team('b', 'B', true)] }, draft), false); // an Admin elsewhere
  assert.equal(toEditor({ teams: [] }, draft), false);
  assert.equal(toEditor({ teams: [team('a', 'A', true)] }, { ...draft, status: 'published' }), false);
});
