import assert from 'node:assert/strict';
import { test } from 'node:test';

import { adminHosts, chosen, crewDoors, crewOnly, eventSeats, landing, ledEvents, toEditor } from './hosts.ts';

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

test('an Event lead lands on their event; Crew on its Scan', () => {
  const lead = { teams: [team('h', 'Punchline', false, { e1: 'lead' })] };
  assert.deepEqual(landing(lead, null), { pathname: '/event/[id]', params: { id: 'e1' } });
  const crew = { teams: [team('h', 'Punchline', false, { e2: 'crew' })] };
  const door = { pathname: '/scan', params: { hostId: 'h', eventId: 'e2' } };
  assert.deepEqual(landing(crew, null), door);
  // A lead seat beats a crew one, whichever host lists first.
  const both = { teams: [team('x', 'X', false, { c: 'crew' }), team('y', 'Y', false, { l: 'lead' })] };
  assert.deepEqual(landing(both, null), { pathname: '/event/[id]', params: { id: 'l' } });
});

test('an Admin lands as before, event seats or not; an ended seat (gone from /me) lands on welcome', () => {
  const admin = { teams: [team('a', 'A', true, { e1: 'lead' })] };
  assert.deepEqual(landing(admin, null), { pathname: '/events' });
  assert.deepEqual(eventSeats(admin), []); // an Admin sees every event of the host
  const two = { teams: [team('a', 'A', true), team('b', 'B', true), team('c', 'C', false, { e: 'lead' })] };
  assert.deepEqual(landing(two, null), { pathname: '/pick' });
  assert.deepEqual(landing(two, 'b'), { pathname: '/events' });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false)] }, null), { pathname: '/welcome' });
  assert.deepEqual(landing({ teams: [] }, null), { pathname: '/welcome' });
});

test('welcome moves on once a seat starts: a new lead to the event, new Crew to the door; no seat stays', () => {
  const before = { teams: [] };
  assert.deepEqual(landing(before, null), { pathname: '/welcome' });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false, { e: 'lead' })] }, null), { pathname: '/event/[id]', params: { id: 'e' } });
  assert.deepEqual(landing({ teams: [team('h', 'Punchline', false, { e: 'crew' })] }, null), {
    pathname: '/scan',
    params: { hostId: 'h', eventId: 'e' },
  });
});

test('ledEvents: the events they lead, not those they are Crew on or run as an Admin', () => {
  assert.deepEqual(ledEvents({ teams: [team('a', 'A', false, { e1: 'lead', e2: 'crew' }), team('b', 'B', true, { e3: 'lead' })] }), ['e1']);
});

test('two seats of the same role: the first in /me (the API lists the soonest first) wins', () => {
  const leads = { teams: [team('h', 'H', false, { soon: 'lead', later: 'lead' })] };
  assert.deepEqual(landing(leads, null), { pathname: '/event/[id]', params: { id: 'soon' } });
  const crews = { teams: [team('a', 'A', false, { soon: 'crew' }), team('b', 'B', false, { later: 'crew' })] };
  assert.deepEqual(landing(crews, null), { pathname: '/scan', params: { hostId: 'a', eventId: 'soon' } });
});

test('crewOnly: Crew with no Admin or lead seat anywhere', () => {
  const crew = team('b', 'B', false, { e: 'crew' });
  assert.equal(crewOnly({ teams: [crew] }), true);
  assert.equal(crewOnly({ teams: [team('a', 'A', true), crew] }), false);
  assert.equal(crewOnly({ teams: [crew, team('c', 'C', false, { l: 'lead' })] }), false);
  assert.equal(crewOnly({ teams: [team('a', 'A', false)] }), false); // the seat ended
  assert.equal(crewOnly({ teams: [] }), false);
});

test('Account’s doors: one per host someone who is more than Crew is Crew on, its soonest event', () => {
  const b = team('b', 'B', false, { soon: 'crew', later: 'crew' });
  const door = { hostId: 'b', eventId: 'soon', role: 'crew', name: 'B' };
  assert.deepEqual(crewDoors({ teams: [team('a', 'A', true), b] }), [door]);
  assert.deepEqual(crewDoors({ teams: [b, team('c', 'C', false, { l: 'lead' })] }), [door]);
  assert.deepEqual(crewDoors({ teams: [team('c', 'C', false, { l: 'lead', x: 'crew' })] }), [{ hostId: 'c', eventId: 'x', role: 'crew', name: 'C' }]); // both on one host
  assert.deepEqual(crewDoors({ teams: [b] }), []); // Crew alone land on theirs
  assert.deepEqual(crewDoors({ teams: [team('a', 'A', true, { e: 'crew' })] }), []); // an Admin has the host's events
  assert.deepEqual(crewDoors({ teams: [] }), []);
});

test('a draft opens its editor for its own host’s Admin only', () => {
  const draft = { status: 'draft' as const, hostId: 'a' };
  assert.equal(toEditor({ teams: [team('a', 'A', true)] }, draft), true);
  assert.equal(toEditor({ teams: [team('a', 'A', false, { e1: 'lead' })] }, draft), false);
  assert.equal(toEditor({ teams: [team('b', 'B', true)] }, draft), false); // an Admin elsewhere
  assert.equal(toEditor({ teams: [] }, draft), false);
  assert.equal(toEditor({ teams: [team('a', 'A', true)] }, { ...draft, status: 'published' }), false);
});
