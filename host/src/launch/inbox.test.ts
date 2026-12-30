import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { InboxRow } from '@orbit/contract';

import { pushHref } from '../notices.ts';
import { type Message, badge, dayHeading, inboxDays, kept, kindWord, pictureOf, readLocally, rowLook, settingsPill, timeLabel, toMessage, unreadCount } from './inbox.ts';

const now = Date.parse('2026-11-20T18:40:00+05:30');
const m = (id: string, at: string): Message => ({ id, at: `${at}+05:30`, from: 'Orbit', kind: 'Test', text: '', picture: null });

test('times read in India time', () => {
  assert.equal(timeLabel('2026-11-20T18:12:00+05:30'), '6:12 PM');
  assert.equal(timeLabel('2026-11-20T00:05:00+05:30'), '12:05 AM');
  assert.equal(timeLabel('2026-11-20T06:42:00Z'), '12:12 PM');
});

test('days read Today, Yesterday, then the date, by India calendar day', () => {
  assert.equal(dayHeading('2026-11-20T00:01:00+05:30', now), 'Today');
  assert.equal(dayHeading('2026-11-19T23:59:00+05:30', now), 'Yesterday');
  assert.equal(dayHeading('2026-11-14T10:00:00+05:30', now), 'Sat 14 Nov');
});

test('the inbox runs newest first under a heading per day, and keeps 180 days', () => {
  const days = inboxDays([m('old', '2026-05-23T10:00:00'), m('b', '2026-11-20T11:05:00'), m('c', '2026-11-14T10:00:00'), m('a', '2026-11-20T18:12:00')], now);
  assert.deepEqual(
    days.map((d) => [d.day, d.items.map((x) => x.id)]),
    [
      ['Today', ['a', 'b']],
      ['Sat 14 Nov', ['c']],
    ],
  );
});

test('the count never shows nothing or more than two characters', () => {
  assert.equal(badge(0), null);
  assert.equal(badge(-1), null);
  assert.equal(badge(3), '3');
  assert.equal(badge(9), '9');
  assert.equal(badge(10), '9+');
});

test('180 days are kept to the moment, and a time that doesn’t read is dropped', () => {
  const ids = (ms: Message[]) => kept(ms, now).map((x) => x.id);
  assert.deepEqual(ids([m('179d', '2026-05-25T18:41:00'), m('180d', '2026-05-24T18:40:00'), { ...m('bad', '2026-11-20T10:00:00'), at: 'nope' }]), ['179d']);
});

test('a message dated a little ahead still reads Today, and Yesterday groups', () => {
  assert.equal(dayHeading('2026-11-21T00:10:00+05:30', now), 'Today');
  const days = inboxDays([m('y1', '2026-11-19T09:00:00'), m('y2', '2026-11-19T21:00:00'), m('t', '2026-11-20T12:00:00')], now);
  assert.deepEqual(days.map((d) => [d.day, d.items.map((x) => x.id)]), [['Today', ['t']], ['Yesterday', ['y2', 'y1']]]);
  assert.equal(timeLabel('2026-11-20T12:00:00+05:30'), '12:00 PM');
});

test('the unread count counts only what the Inbox shows', () => {
  const all = [m('a', '2026-11-20T10:00:00'), m('b', '2026-11-19T10:00:00'), m('old', '2026-01-01T10:00:00')];
  assert.equal(unreadCount(all, new Set(), now), 2);
  assert.equal(unreadCount(all, new Set(['a']), now), 1);
});

test('marking read on the phone: the ids given, or all; the count drops by what was new', () => {
  const items = [{ ...m('a', '2026-11-20T10:00:00'), read: false }, { ...m('b', '2026-11-20T11:00:00'), read: true }, { ...m('c', '2026-11-20T12:00:00'), read: false }];
  const some = readLocally(items, 40, ['a', 'b']); // the count is the whole inbox's, past page one
  assert.deepEqual(
    some.items.map((x) => x.read),
    [true, true, false],
  );
  assert.equal(some.newly, 1);
  assert.equal(some.unread, 39);
  assert.equal(readLocally(items, 0, ['a']).unread, 0); // never below zero
  const all = readLocally(items, 40);
  assert.ok(all.items.every((x) => x.read));
  assert.equal(all.unread, 0);
});

const VENUE = '11111111-1111-4111-8111-111111111111';
const row = (id: string, kind: string, at: string, more: Partial<InboxRow> = {}): InboxRow =>
  ({ id, at: `${at}+05:30`, from: 'Respawn Zone', kind, type: 'account', text: `${kind} text`, picture: null, opens: null, read: false, ...more }) as InboxRow;

test('rows group by India day: 11:50 PM UTC on the 19th is the 20th in India', () => {
  const days = inboxDays([toMessage({ ...row('late', 'slotBooked', '2026-11-20T05:20:00'), at: '2026-11-19T23:50:00Z' }), toMessage(row('y', 'slotBooked', '2026-11-19T21:00:00'))], now);
  assert.deepEqual(days.map((d) => [d.day, d.items.map((x) => x.id)]), [['Today', ['late']], ['Yesterday', ['y']]]);
});

test('a row: the API’s words, who and what in the board’s words, the venue’s square, unread until read', () => {
  const m = toMessage(row('b1', 'slotBooked', '2026-11-20T18:31:00', { text: '4 × Gaming PCs, Sat 12 Dec, 7:00 PM', picture: { host: { id: VENUE, name: 'Respawn Zone', logo: null } }, opens: { to: 'today', host: VENUE } }));
  assert.equal(m.text, '4 × Gaming PCs, Sat 12 Dec, 7:00 PM');
  assert.equal(`${m.from} · ${m.kind}`, 'Respawn Zone · New booking');
  assert.ok(m.picture && 'host' in m.picture && m.picture.host.initials === 'RZ');
  assert.equal(m.read, false);
  assert.equal(pushHref('station', m.opens), `/today?host=${VENUE}`); // the row opens what it's about
  assert.equal(toMessage(row('o', 'payoutPaid', '2026-11-20T10:00:00')).picture, null); // from Orbit: the orb
  assert.deepEqual(toMessage(row('e', 'eventSummary', '2026-11-20T10:00:00', { picture: { event: { id: 'e1', title: 'T', poster: 'https://x/p.webp' } } })).picture, { poster: 'https://x/p.webp', title: 'T' }); // the event's poster
  assert.equal(toMessage(row('e', 'eventSummary', '2026-11-20T10:00:00', { picture: { event: { id: 'e1', title: 'T', poster: '' } } as unknown as InboxRow['picture'] })).picture, null); // no poster: the orb
  assert.equal(kindWord('teamInvite'), 'Team invite');
  assert.equal(kindWord('hostVerifyDeclined'), 'Not verified');
  assert.equal(kindWord('hostOwnerOffered'), 'Hand over');
  for (const k of ['hostOwnerAsked', 'hostOwnerClosed', 'ownerChange']) assert.equal(kindWord(k), 'Owner change');
});

test('Mark all read clears every dot and the count', () => {
  const items = [toMessage(row('a', 'slotBooked', '2026-11-20T10:00:00')), toMessage(row('b', 'slotCancelled', '2026-11-20T11:00:00'))];
  const all = readLocally(items, 2);
  assert.ok(all.items.every((x) => x.read));
  assert.equal(all.unread, 0);
  assert.equal(readLocally(items, 2, ['a']).items.filter((x) => !x.read).length, 1); // a tap clears its own dot only
});

// Desk's inbox is what the API sends Desk (money and the team go to Admins, by role); the Inbox draws it all, the
// role-started row included, and no row opens money.
test('Desk: the role-started row shows in the row look, and nothing opens money', () => {
  const desk = [row('r', 'teamRoleStarted', '2026-11-18T11:05:00', { from: 'Respawn Zone', text: 'You’re on the team as Desk.' }), row('b', 'slotBooked', '2026-11-20T18:31:00', { opens: { to: 'today', host: VENUE } })].map(toMessage);
  const days = inboxDays(desk, now);
  assert.deepEqual(days.map((d) => [d.day, d.items.map((x) => x.id)]), [['Today', ['b']], ['Wed 18 Nov', ['r']]]);
  const started = days[1]!.items[0]!;
  assert.equal(started.text, 'You’re on the team as Desk.');
  assert.equal(`${started.from} · ${started.kind}`, 'Respawn Zone · Team');
  for (const opens of [{ to: 'payout' }, { to: 'money' }, { to: 'statement' }, { to: 'bank' }, null]) assert.equal(pushHref('station', opens), '/inbox');
});

test('a picture the Inbox can’t draw falls back to the orb, and a nameless host to "?"', () => {
  assert.equal(pictureOf(null), null);
  assert.equal(pictureOf({ venue: { id: 'v' } } as unknown as InboxRow['picture']), null);
  assert.equal(pictureOf({ host: {} } as unknown as InboxRow['picture']), null); // a host with no id
  const p = pictureOf({ host: { id: VENUE } } as unknown as InboxRow['picture']);
  assert.ok(p && 'host' in p);
  assert.equal(p.host.initials, '?');
});

test('each app draws a row its own way: Event Partner per its Inbox board, Play Partner as before', () => {
  const host = { host: { id: VENUE, name: 'Punchline', logo: 'https://x/l.webp' } };
  const team = toMessage(row('t', 'teamAccepted', '2026-11-20T10:00:00', { from: 'Punchline', picture: host }));
  const l = rowLook('launch', team).picture;
  assert.ok('circle' in l && l.circle.initials === 'P' && l.logo === 'https://x/l.webp'); // circle, with its logo
  const p = rowLook('station', team).picture;
  assert.ok('square' in p && p.square.initials === 'P' && !('logo' in p)); // the square monogram, as PLAY13
  const ev = toMessage(row('e', 'eventSummary', '2026-11-20T10:00:00', { picture: { event: { id: 'e1', title: 'T', poster: 'https://x/p.webp' } } }));
  assert.deepEqual(rowLook('launch', ev).picture, { poster: 'https://x/p.webp', title: 'T' });
  assert.deepEqual(rowLook('station', ev).picture, { orb: true });
  // Money news shows Orbit's orb even when it opens on the host (API24's {to:'money', host} brings the host's picture).
  for (const kind of ['payoutPaid', 'payoutCancelled', 'bankChecked', 'bankChanged'])
    assert.deepEqual(rowLook('launch', toMessage(row('m', kind, '2026-11-20T10:00:00', { picture: host, opens: { to: 'money', host: VENUE } }))).picture, { orb: true });
  assert.deepEqual(rowLook('launch', toMessage(row('o', 'payoutPaid', '2026-11-20T10:00:00'))).picture, { orb: true });
  // Words: the board's on Event Partner, the catalog's elsewhere.
  const words = (kind: string, app: 'launch' | 'station') => rowLook(app, toMessage(row('w', kind, '2026-11-20T10:00:00'))).word;
  assert.equal(words('refundRequested', 'launch'), 'Refund request');
  assert.equal(words('eventSummary', 'launch'), 'After the event');
  assert.equal(words('bankChecked', 'launch'), 'Bank account');
  assert.equal(words('bankChanged', 'launch'), 'Bank account');
  assert.equal(words('showUpdate', 'launch'), 'Show');
  assert.equal(words('actLeft', 'launch'), 'Left');
  assert.equal(words('bankChecked', 'station'), 'Bank checked');
  assert.equal(words('bankChanged', 'station'), 'Bank changed');
  assert.equal(words('refundRequested', 'station'), 'Refund requested');
  assert.equal(words('eventSummary', 'station'), 'Event summary');
  assert.equal(words('slotBooked', 'station'), 'New booking');
  assert.equal(rowLook('launch', m('s', '2026-11-20T10:00:00')).word, 'Test'); // a sample with no kind keeps its word
});

test('the Settings pill: hidden only for Event Partner’s Admins, who have it in the Host tab', () => {
  assert.equal(settingsPill('launch', true), false);
  assert.equal(settingsPill('launch', false), true); // welcome: a request waiting, a seat ended
  assert.equal(settingsPill('station', true), true);
  assert.equal(settingsPill('station', false), true);
});
