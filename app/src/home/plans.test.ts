import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SlotTicket, Ticket } from '@orbit/contract';
import { deckWhen, isAtDoor, isToday, plansOf, pocketOf, startsIn, ticketTone, under } from './plans.ts';

const at = (s: string) => new Date(Date.parse(`${s}+05:30`)).toISOString();
const NOW = Date.parse(at('2026-12-31T18:30'));
const ticket = (id: string, startsAt: string, endsAt: string, quantity = 2, more = {}) =>
  ({ id, qr: 'q', status: 'confirmed', quantity, admitted: 0, event: { id: `e-${id}`, title: id, startsAt: at(startsAt), endsAt: at(endsAt) }, ...more }) as unknown as Ticket;
const slot = (id: string, start: string, end: string, more = {}) =>
  ({ id, qr: 'q', status: 'paid', count: 1, venue: { name: 'Green Box Arena' }, station: { name: '5-a-side', unit: 'Pitch', whole: true }, start: at(start), end: at(end), ...more }) as unknown as SlotTicket;
const late = ticket('late', '2026-12-31T21:00', '2026-12-31T23:00');
const fri = ticket('fri', '2027-01-02T20:00', '2027-01-02T22:00');
const build = ticket('build', '2027-01-16T09:00', '2027-01-16T21:00');
const musi = ticket('musi', '2027-01-23T10:00', '2027-01-25T22:00', 3);

test('tickets and slots together, soonest first, and only what’s still to come', () => {
  const gone = ticket('gone', '2026-12-31T15:00', '2026-12-31T17:00');
  const off = ticket('off', '2026-12-31T20:00', '2026-12-31T21:00', 1, { status: 'cancelledByHost' });
  assert.deepEqual(plansOf([fri, gone, late, off], [slot('pitch', '2026-12-31T22:00', '2026-12-31T23:00'), slot('let go', '2026-12-31T20:00', '2026-12-31T21:00', { status: 'released' })], NOW).map((p) => p.id), ['late', 'pitch', 'fri']);
});

test('the pocket: Iris and what’s next, then Pearl and the way to the QR on the day', () => {
  const [l, f] = plansOf([late, fri], [], NOW);
  assert.deepEqual(pocketOf(f!, NOW, false), { on: 'iris', big: 'fri', small: '2 tickets, Sat 2 Jan, 8 PM', brief: { big: '2 tickets', small: 'Sat 2 Jan, 8 PM' } });
  const on = pocketOf(l!, NOW, false);
  assert.deepEqual([on.on, on.big, on.small, on.side], ['pearl', 'Your ticket', 'Tap to show the QR', 'Admits 2']);
  const alone = pocketOf(l!, NOW, true);
  assert.deepEqual([alone.big, alone.time], ['late', '9 PM']);
  const [one] = plansOf([ticket('one', '2027-01-01T20:00', '2027-01-01T22:00', 1)], [], NOW);
  assert.equal(pocketOf(one!, NOW, false).small, '1 ticket, tomorrow 8 PM');
});

test('a slot is the same: what it’s called, and its hours', () => {
  const [tonight, later] = plansOf([], [slot('a', '2026-12-31T22:00', '2026-12-31T23:00'), slot('b', '2027-01-02T19:00', '2027-01-02T20:00')], NOW);
  const p = pocketOf(tonight!, NOW, false);
  assert.deepEqual([p.big, p.side], ['Your pitch', '10 to 11 PM']);
  assert.equal(pocketOf(later!, NOW, false).small, '5-a-side, Sat 2 Jan, 7 to 8 PM');
  const [pc] = plansOf([], [slot('c', '2026-12-31T22:00', '2026-12-31T23:00', { count: 3, station: { name: 'PC', unit: 'PC', whole: false } })], NOW);
  assert.equal(pocketOf(pc!, NOW, false).big, 'Your slot');
});

test('once someone’s in, the pocket says how many, and never who', () => {
  const [p] = plansOf([{ ...late, admitted: 1 } as Ticket], [], NOW);
  assert.equal(pocketOf(p!, NOW, false).side, '1 of 2 in');
});

test('the deck: two lie under the front one, and from four on the second stands for the rest', () => {
  const all = (...t: Ticket[]) => under(plansOf(t, [], NOW), NOW).map((u) => ('more' in u ? `+${u.more} ${u.when}` : `${u.plan.id} ${u.end.big} ${u.end.small}`));
  assert.deepEqual(all(late), []);
  assert.deepEqual(all(late, fri, musi), ['fri 2 tickets', 'musi 3 tickets']);
  assert.deepEqual(all(late, fri, build, musi), ['fri 2 tickets', '+2 Next Sat 16 Jan, 9 AM']);
});

test('the front ticket says when, and how long till then', () => {
  const [l, f] = plansOf([late, fri], [], NOW);
  assert.deepEqual([deckWhen(l!, NOW), startsIn(l!, NOW), startsIn(f!, NOW), startsIn(l!, l!.start)], ['Tonight, 9 PM to 11 PM', 'Starts in 2 h 30 min', 'Starts in 2 days', 'On now']);
});

test('the day is from its midnight and the door an hour before, as the lock screen has them', () => {
  const [l] = plansOf([late], [], NOW);
  assert.deepEqual([isToday(l!, l!.start - 22 * 3_600_000), isToday(l!, l!.start - 20 * 3_600_000)], [false, true]);
  assert.deepEqual([isAtDoor(l!, l!.start - 61 * 60_000), isAtDoor(l!, l!.start - 60 * 60_000)], [false, true]);
  assert.deepEqual(plansOf([late, build], [], NOW).map(ticketTone), ['indigo', 'iris']); // a morning one isn't Pearl
});
