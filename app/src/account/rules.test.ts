// Run with `pnpm --filter @orbit/app test`. Pins the Account and ticket rules from the User and Booking flow docs.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { accountDepth, cabLink, calendarLink, canRemove, changeStart, columnWidth, deletesOn, foldersAcross, maskEmail, maskPhone, profileChanges, spacedCode, tilesAcross } from './rules.ts';

test('masks the phone and email', () => {
  assert.equal(maskPhone('+919876543210'), '+91 98••• ••210');
  assert.equal(maskEmail('keerthi@example.com'), 'k•••@example.com');
});

test('never removes the phone or the last way in', () => {
  assert.equal(canRemove('phone', ['phone', 'email', 'google']), false);
  assert.equal(canRemove('google', ['phone', 'google']), true);
  assert.equal(canRemove('passkey', ['passkey']), false);
});

test('deletion runs 30 days later, in India time', () => {
  // 1 AM on 16 Nov in India is still the 15th in UTC, so a UTC date would read a day early.
  assert.equal(deletesOn(Date.parse('2026-11-16T01:00:00+05:30')), '16 Dec');
});

test('the calendar link carries the event in UTC, to its end or two hours long', () => {
  const event = { title: 'Open Mic Night', startsAt: '2026-11-20T20:00:00+05:30', place: 'The Green Room, Hyderabad' };
  const link = calendarLink({ ...event, endsAt: '2026-11-20T23:15:00+05:30' });
  assert.match(link, /dates=20261120T143000Z\/20261120T174500Z/);
  for (const endsAt of [undefined, 'soon', event.startsAt]) assert.match(calendarLink({ ...event, endsAt }), /dates=20261120T143000Z\/20261120T163000Z/);
  assert.match(link, /text=Open%20Mic%20Night/);
  assert.equal(spacedCode('OM7Q2M9X'), 'OM7Q 2M9X');
});

test('the cab link goes to the venue, by its point only when it has both halves', () => {
  const to = { name: 'Café & Co', address: '12 Road #3, Hyderabad' };
  const read = (link: string) => Object.fromEntries(new URL(link).searchParams);
  const plain = { action: 'setPickup', pickup: 'my_location', 'dropoff[nickname]': 'Café & Co', 'dropoff[formatted_address]': 'Café & Co, 12 Road #3, Hyderabad' };
  assert.ok(cabLink(to).startsWith('https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff%5Bnickname%5D=Caf%C3%A9%20%26%20Co&'));
  assert.deepEqual(read(cabLink(to)), plain);
  assert.deepEqual(read(cabLink({ ...to, lat: 17.4, lng: null })), plain);
  assert.deepEqual(read(cabLink({ ...to, lat: 17.4, lng: 78.5 })), { ...plain, 'dropoff[latitude]': '17.4', 'dropoff[longitude]': '78.5' });
});

test('Save sends only what changed, and never an empty name', () => {
  const was = { name: 'Keerthi Rao', gender: null };
  assert.equal(profileChanges(was, { name: ' Keerthi Rao ', gender: null }), null);
  assert.deepEqual(profileChanges(was, { name: 'Keerthi R', gender: null }), { name: 'Keerthi R' });
  assert.deepEqual(profileChanges(was, { name: 'Keerthi Rao', gender: 'Woman' }), { gender: 'Woman' });
  assert.deepEqual(profileChanges({ ...was, gender: 'Woman' }, { name: 'Keerthi Rao', gender: null }), { gender: null });
  assert.equal(profileChanges(was, { name: '  ', gender: 'Woman' }), null);
  assert.deepEqual(profileChanges({ name: null, gender: null }, { name: 'Keerthi', gender: null }), { name: 'Keerthi' });
});

test('a number or email change confirms it’s you first, by email while the hold stands', () => {
  const s = { phone: '+919876543210', email: 'k@example.com', fresh: false, heldUntil: null };
  const held = { ...s, heldUntil: '2026-11-24T10:00:00.000Z' };
  assert.deepEqual(changeStart('phone', { ...s, fresh: true }, false), { next: 'new' });
  assert.deepEqual(changeStart('phone', s, false), { next: 'prove', via: 'phone', to: '+919876543210' });
  assert.deepEqual(changeStart('phone', { ...held, fresh: true }, false), { next: 'new' }); // the phone is never held
  assert.deepEqual(changeStart('email', { ...held, fresh: true }, false), { next: 'prove', via: 'email', to: 'k@example.com' });
  // An email added after "Is this you?" can't lift the hold: after its code, wait.
  assert.deepEqual(changeStart('email', { ...held, fresh: true }, true), { next: 'wait', until: '2026-11-24T10:00:00.000Z' });
  assert.deepEqual(changeStart('email', { ...s, phone: null }, false), { next: 'prove', via: 'email', to: 'k@example.com' });
  assert.equal(changeStart('email', { ...s, phone: null, email: null }, false), null);
  // Adding an email is never held, though a hold stands for the account's Google, Apple or passkeys.
  assert.deepEqual(changeStart('email', { ...held, email: null, fresh: true }, false), { next: 'new' });
});

test('Back from a tablet’s Account closes every Account screen on top, and nothing under them', () => {
  assert.equal(accountDepth(['(tabs)', 'account/index', 'account/tickets']), 2);
  assert.equal(accountDepth(['(tabs)', 'account/index', 'ticket/[id]', 'account/list/[id]']), 1);
  assert.equal(accountDepth(['account/help']), 1); // the whole stack: a link with nothing under it
  assert.equal(accountDepth(['(tabs)']), 0);
});

test('a page’s width: the phone’s less its margins, on a tablet what the menu leaves, to a line’s length', () => {
  assert.equal(columnWidth(390), 350);
  for (const w of [600, 699, 700, 999, 1000]) assert.ok(columnWidth(w) >= columnWidth(320), String(w));
  assert.equal(columnWidth(834), 470);
  assert.equal(columnWidth(1194), 576);
  assert.deepEqual([320, 390, 834, 1194].map((w) => foldersAcross(columnWidth(w))), [2, 2, 2, 3]);
});

test('Interests: two tiles across on any phone, three or more beside a tablet’s menu', () => {
  assert.deepEqual([320, 390, 599, 744, 834, 1194].map(tilesAcross), [2, 2, 2, 3, 3, 4]);
});
