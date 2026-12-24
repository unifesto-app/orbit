import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  atIst,
  bodyOf,
  canSkip,
  dayName,
  dayOpen,
  editDraft,
  emptyDraft,
  errorText,
  fromRequest,
  hourLabel,
  monthDays,
  monthLabel,
  newDraft,
  partsOf,
  readDraft,
  requestCard,
  sentLabel,
  setupOk,
  setupWhy,
  shiftMonth,
  slots,
  stepOk,
  stepWhy,
  welcomeState,
  whenLabel,
} from './request.ts';

const NOW = Date.parse('2026-11-26T11:40:00+05:30'); // a Thursday, 11:40 AM in India
const host = { ...emptyDraft('u1', 'Hyderabad'), name: 'Punchline Comedy', kind: 'comedy-group' };
const full = { ...host, title: 'Open Mic Friday', category: 'comedy', startsAt: '2026-12-12T19:30:00+05:30', paid: true, size: '80' };

test('welcome follows the latest request', () => {
  assert.equal(welcomeState(null), 'start');
  assert.equal(welcomeState({ status: 'withdrawn' }), 'start');
  assert.equal(welcomeState({ status: 'open' }), 'waiting');
  assert.equal(welcomeState({ status: 'changes' }), 'changes');
  assert.equal(welcomeState({ status: 'declined' }), 'declined');
  assert.equal(welcomeState({ status: 'approved' }), 'approved');
  // Play Partner: only a Venue's request counts.
  assert.equal(welcomeState({ status: 'open', host: { kind: 'comedy-group' } }, true), 'start');
  assert.equal(welcomeState({ status: 'approved', host: { kind: 'comedy-group' } }, true), 'start');
  assert.equal(welcomeState({ status: 'changes', host: { kind: 'venue' } }, true), 'changes');
  assert.equal(welcomeState({ status: 'open', host: { kind: 'comedy-group' } }), 'waiting');
  assert.equal(sentLabel('2026-11-26T06:10:00Z', NOW), 'Sent today, 11:40 AM');
  assert.equal(sentLabel('2026-11-23T17:30:00Z', NOW), 'Sent Mon 23 Nov, 11 PM');
});

test('each step goes on once the contract accepts it', () => {
  assert.equal(stepOk(emptyDraft('u1', 'Hyderabad'), 1, NOW), false);
  assert.equal(stepOk({ ...host, city: 'Atlantis' }, 1, NOW), false); // not on the list
  assert.equal(stepOk({ ...host, name: '   ' }, 1, NOW), false);
  assert.equal(stepOk(host, 1, NOW), true);
  assert.equal(stepOk(host, 2, NOW), false);
  assert.equal(stepOk(full, 2, NOW), true);
  assert.equal(stepOk({ ...full, size: '' }, 2, NOW), true); // optional
  assert.equal(stepOk({ ...full, size: '8.5' }, 2, NOW), false);
  assert.equal(stepOk({ ...full, size: '0' }, 2, NOW), false);
  assert.equal(stepOk({ ...full, startsAt: '2026-11-26T11:30:00+05:30' }, 2, NOW), false); // already past
  assert.equal(stepOk(full, 3, NOW), true);
  assert.equal(stepOk({ ...host, skip: true }, 3, NOW), false); // a comedy group needs its event
});

test('only a Venue or Performer can skip the event', () => {
  assert.equal(canSkip(host), false);
  assert.equal(canSkip({ ...host, kind: 'venue' }), true);
  assert.equal(canSkip({ ...host, kind: 'performer' }), true);
  const venue = { ...host, kind: 'venue', skip: true };
  assert.equal(stepOk(venue, 3, NOW), true);
  assert.equal(bodyOf(venue).event, null);
});

test('the body sent, and a sent request back in the steps', () => {
  const body = bodyOf({ ...full, about: '  ', venue: ' Hitech City ' });
  assert.deepEqual(body, {
    host: { name: 'Punchline Comedy', kind: 'comedy-group', city: 'Hyderabad', about: null },
    event: { title: 'Open Mic Friday', category: 'comedy', startsAt: '2026-12-12T19:30:00+05:30', venue: 'Hitech City', paid: true, expectedSize: 80 },
  });
  const back = fromRequest({ ...(body as Parameters<typeof fromRequest>[0]), id: 'r1', updatedAt: 'x' }, true, 'u1');
  assert.equal(back.edit, true);
  assert.equal(back.size, '80');
  assert.deepEqual(bodyOf(back), body);
});

test('a kept draft is read only for its account, its shape, and its round of changes', () => {
  assert.equal(readDraft(JSON.stringify(full), 'u1')?.title, 'Open Mic Friday');
  assert.equal(readDraft(JSON.stringify(full), 'u2'), null); // someone else signed in on this phone
  assert.equal(readDraft('{bad', 'u1'), null);
  assert.equal(readDraft('{"x":1}', 'u1'), null);
  assert.equal(readDraft(JSON.stringify({ ...full, startsAt: 5 }), 'u1'), null);
  assert.equal(readDraft(JSON.stringify({ ...full, startsAt: 'soon' }), 'u1'), null);
  assert.equal(readDraft(JSON.stringify({ ...full, paid: 'yes' }), 'u1'), null);

  assert.equal(newDraft(full, 'u1', null), full);
  assert.equal(newDraft({ ...full, edit: true }, 'u1', 'Pune').city, 'Pune'); // an edit draft never starts a new one
  const r = { id: 'r1', updatedAt: '2026-11-26T08:00:00Z', host: { name: 'Sent name', kind: 'comedy-group' as const, city: 'Hyderabad', about: null }, event: null };
  const editing = { ...full, edit: true, requestId: 'r1', requestAt: '2026-11-26T08:00:00Z' };
  assert.equal(editDraft(editing, r, 'u1'), editing);
  assert.equal(editDraft({ ...editing, requestAt: '2026-11-25T08:00:00Z' }, r, 'u1').name, 'Sent name'); // an older round
  assert.equal(editDraft({ ...editing, requestId: 'r0' }, r, 'u1').name, 'Sent name');
  assert.equal(editDraft(null, r, 'u1').requestId, 'r1');
});

test('step 2 says why Continue is off', () => {
  assert.equal(stepWhy(full, NOW), null);
  assert.equal(stepWhy({ ...full, size: '' }, NOW), null);
  assert.equal(stepWhy({ ...full, size: '0' }, NOW), 'People expected is a number, like 150.');
  assert.equal(stepWhy({ ...full, size: '8.5' }, NOW), 'People expected is a number, like 150.');
  assert.equal(stepWhy({ ...full, size: 'lots' }, NOW), 'People expected is a number, like 150.');
  assert.equal(stepWhy({ ...full, size: '0' }, NOW, true), 'How many people is a whole number, 1 or more.'); // Play Partner's words
  assert.match(stepWhy({ ...full, startsAt: '2026-11-26T11:30:00+05:30' }, NOW)!, /still ahead/);
  assert.equal(stepWhy({ ...full, title: '' }, NOW), null); // missing, not wrong: nothing to say
});

test('API refusals in plain words', () => {
  assert.match(errorText({ error: 'requestOpen', message: '' }), /One at a time/);
  assert.match(errorText({ error: 'tooMany', message: '' }), /five requests a day/);
  assert.match(errorText({ error: 'past', message: '' }), /still ahead/);
  assert.match(errorText({ error: 'notChanges', message: '' }), /can’t be edited now/);
  assert.equal(errorText({ error: 'offline', message: 'Can’t reach Orbit.' }), 'Can’t reach Orbit.');
});

test('the When sheet: a Monday-first month, past days and times left out, India time', () => {
  const dec = monthDays('2026-12');
  assert.equal(dec[0], null); // 1 Dec 2026 is a Tuesday
  assert.equal(dec[1], '2026-12-01');
  assert.equal(dec.length, 1 + 31);
  assert.equal(monthLabel('2026-12'), 'December 2026');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(dayOpen('2026-11-25', NOW), false);
  assert.equal(dayOpen('2026-11-26', NOW), true);
  assert.equal(slots('2026-11-26', NOW)[0], 12 * 60); // 11:40 now, so noon first
  assert.equal(slots('2026-11-27', NOW).length, 36); // 6 AM to 11:30 PM
  assert.equal(dayOpen('2026-11-26', Date.parse('2026-11-26T23:45:00+05:30')), false); // nothing left tonight
  assert.equal(atIst('2026-12-12', 19 * 60 + 30), '2026-12-12T19:30:00+05:30');
  assert.equal(whenLabel('2026-12-12T14:00:00Z'), 'Sat 12 Dec · 7:30 PM');
  // 23:30 in India is 18:00 UTC the same day; 00:30 in India is still the day before in UTC.
  assert.deepEqual(partsOf('2026-12-12T18:00:00Z'), { day: '2026-12-12', min: 23 * 60 + 30 });
  assert.deepEqual(partsOf('2026-12-12T19:00:00Z'), { day: '2026-12-13', min: 30 });
  assert.equal(dayName('2026-12-12'), '12 December');
});

test('each request status picks its card on welcome', () => {
  assert.equal(requestCard(welcomeState(null)), null); // List your venue
  assert.equal(requestCard(welcomeState({ status: 'withdrawn' })), null);
  assert.equal(requestCard(welcomeState({ status: 'approved' })), null); // opening the venue
  const waiting = requestCard(welcomeState({ status: 'open' }))!;
  assert.deepEqual([waiting.title, waiting.word, waiting.dot, waiting.note, waiting.open.label, waiting.withdraw], ['Your request', 'Checking', 'lilac', false, 'See request', true]);
  const changes = requestCard(welcomeState({ status: 'changes' }))!;
  assert.deepEqual([changes.word, changes.dot, changes.note, changes.open.href, changes.withdraw], ['Changes asked', 'amber', true, '/request?mode=edit', true]);
  const declined = requestCard(welcomeState({ status: 'declined' }))!;
  assert.deepEqual([declined.title, declined.word, declined.dot, declined.note, declined.open.label, declined.withdraw], ['Your last request', 'Not approved', 'grey', true, 'Start a new request', false]);
  // Play Partner: another kind's request is none here, whatever its state.
  assert.equal(requestCard(welcomeState({ status: 'open', host: { kind: 'comedy-group' } }, true)), null);
  assert.equal(requestCard(welcomeState({ status: 'declined', host: { kind: 'comedy-group' } }, true)), null);
  assert.equal(requestCard(welcomeState({ status: 'changes', host: { kind: 'venue' } }, true))?.word, 'Changes asked');
});

test('the first setup: Save goes once nothing is missing, and the bubble says what is', () => {
  const f = { address: 'Lane 3, off Kothaguda Road', area: 'Kondapur', pin: '17.4483, 78.3915', phone: '+91 98490 22416' };
  assert.equal(setupOk(f), true);
  assert.equal(setupWhy(f), null);
  // An empty pin is said, not left as a dead Save.
  assert.equal(setupOk({ ...f, pin: '' }), false);
  assert.equal(setupWhy({ ...f, pin: '  ' }), 'Add the map pin from Google Maps.');
  // The pin reads as the Place sheet's (pinFrom): fewer decimals, whole numbers, the globe's edges, a link.
  for (const pin of ['17.4483, 78.39', '90, 180', '-90, -180', '-0.123, 0.456', ' -33.8688 , 151.2093 ', 'https://www.google.com/maps/@17.4401,78.3489,17z', 'https://www.google.com/maps/place/X/@17.40,78.30,17z/data=!3m1!4b1!4m6!3m5!8m2!3d17.4401!4d78.3489']) {
    assert.equal(setupOk({ ...f, pin }), true, pin);
  }
  for (const pin of ['17.4483', '90.1, 0', '0, 180.1', '97.4483, 78.3915', '17.4483, 78.3915 near gate', '17.4483, 78.3915x', 'near the metro', '17.4483 78.3915']) {
    assert.equal(setupOk({ ...f, pin }), false, pin);
    assert.match(setupWhy({ ...f, pin })!, /Paste the map pin/, pin);
  }
  assert.equal(setupWhy({ ...f, address: ' ' }), 'Where is it?');
  assert.equal(setupWhy({ ...f, area: '' }), 'Which area is it in?');
  assert.equal(setupWhy({ ...f, phone: '12345' }), 'A desk phone number, please.');
  assert.equal(setupWhy({ ...f, phone: 'desk@kickoff.in' }), 'A desk phone number, please.'); // a phone, not an email
  assert.equal(setupOk({ ...f, phone: '' }), false);
  assert.deepEqual([0, 6, 12, 22, 24, 26].map(hourLabel), ['12 AM', '6 AM', '12 PM', '10 PM', '12 AM', '2 AM']);
});

// Event Partner's boards (HostRequest, FirstEvent, Send): Kind is needed on Your host; Where and People expected may stay
// empty; Send carries both steps as typed, trimmed, with no size when none was typed.
test('Event Partner: the three steps and what Send carries', () => {
  const club = { ...emptyDraft('u1', 'Hyderabad'), name: 'Footlights', kind: 'college-club', about: ' Student theatre and comedy club. ' };
  assert.equal(stepOk({ ...club, kind: null }, 1, NOW), false); // Kind picked from the list first
  assert.equal(stepOk(club, 1, NOW), true);
  const first = { ...club, title: 'Freshers Open Mic', category: 'comedy', startsAt: '2027-01-16T18:00:00+05:30', paid: false };
  assert.equal(stepOk({ ...first, category: null }, 2, NOW), false);
  assert.equal(stepOk(first, 2, NOW), true); // Where and People expected left empty
  assert.equal(stepWhy(first, NOW), null);
  assert.equal(canSkip(first), false); // a club brings its first event
  assert.deepEqual(bodyOf({ ...first, venue: ' Main auditorium ', size: '150' }), {
    host: { name: 'Footlights', kind: 'college-club', city: 'Hyderabad', about: 'Student theatre and comedy club.' },
    event: { title: 'Freshers Open Mic', category: 'comedy', startsAt: '2027-01-16T18:00:00+05:30', venue: 'Main auditorium', paid: false, expectedSize: 150 },
  });
  assert.equal(bodyOf(first).event?.expectedSize, null);
  assert.equal(bodyOf(first).event?.venue, null);
  assert.equal(stepOk(first, 3, NOW), true);
});
