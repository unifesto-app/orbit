import assert from "node:assert/strict";
import { test } from "node:test";
import type { Me, MyTickets } from "@orbit/contract";
import { heard, type Mine, mineOf, todayTicket } from "./app/(new)/_shell/mine.ts";

const ist = (s: string) => new Date(`${s}:00+05:30`).toISOString();
type T = MyTickets["upcoming"][number];
const ticket = (link: string | null, start: string, end: string, x: { status?: T["status"]; event?: Partial<T["event"]> } = {}) =>
  ({ status: x.status ?? "confirmed", link, event: { title: link, startsAt: ist(start), endsAt: ist(end), status: "published", place: { venue: "The Courtyard" }, ...x.event } }) as T;
const of = (...upcoming: T[]) => todayTicket({ upcoming }, Date.parse(ist("2027-01-01T18:00")));

test("todayTicket: the first confirmed ticket for today in India, with a link", () => {
  assert.deepEqual(of(ticket("a", "2027-01-01T21:00", "2027-01-01T23:00"), ticket("b", "2027-01-01T22:00", "2027-01-01T23:00")), { title: "a", venue: "The Courtyard", startsAt: ist("2027-01-01T21:00"), link: "a" });
  assert.equal(of(ticket("late", "2027-01-01T23:59", "2027-01-02T02:00"))?.link, "late");
  assert.equal(of(ticket("online", "2027-01-01T21:00", "2027-01-01T23:00", { event: { place: null } }))?.venue, null);
});

test("todayTicket: one on now counts, also from yesterday; one that's over doesn't", () => {
  assert.equal(of(ticket("fest", "2026-12-31T10:00", "2027-01-03T22:00"))?.link, "fest");
  assert.equal(of(ticket("over", "2027-01-01T10:00", "2027-01-01T12:00")), null);
});

test("todayTicket: not tomorrow's, a cancelled one, or one with no link", () => {
  assert.equal(of(ticket("midnight", "2027-01-02T00:00", "2027-01-02T02:00")), null);
  assert.equal(of(ticket("off", "2027-01-01T21:00", "2027-01-01T23:00", { status: "cancelled" })), null);
  assert.equal(of(ticket("event-off", "2027-01-01T21:00", "2027-01-01T23:00", { event: { status: "cancelled" } })), null);
  assert.equal(of(ticket(null, "2027-01-01T21:00", "2027-01-01T23:00")), null);
  assert.equal(of(), null);
});

const now = Date.parse(ist("2027-01-01T18:00"));
const who = (x: Partial<Me> = {}) => ({ id: "u", name: " Aarav  Mehta ", dob: "1998-04-02", phone: "+91", email: "a@b.c", ...x }) as Me;

test("mineOf sends the browser these four things and nothing else of the account", () => {
  assert.deepEqual(mineOf(who(), { upcoming: [] }, now), { initials: "AM", first: "Aarav", young: false, ticket: null });
  assert.equal(mineOf(who({ dob: "2008-04-02" }), null, now).young, true);
  assert.deepEqual(mineOf(who({ name: null }), null, now), { initials: null, first: null, young: false, ticket: undefined });
  assert.deepEqual(mineOf(null, null, now), { initials: null, first: null, young: null, ticket: undefined });
});

test("heard: an account that couldn't be read changes nothing it knew, and is asked again", () => {
  const known: Mine = { initials: "AM", first: "Aarav", young: true, ticket: null };
  const unread = mineOf(null, null, now);
  assert.deepEqual(heard(known, unread), { mine: known, young: null, done: false }); // and the under-21 mark stays
  const left: Mine = { initials: null, first: null, young: true, ticket: undefined };
  const fresh: Mine = { ...unread, ticket: { title: "a", venue: null, startsAt: ist("2027-01-01T21:00"), link: "a" } };
  assert.deepEqual(heard(left, fresh).mine, fresh); // back on the page, only the tickets could be read
  assert.deepEqual(heard(null, unread), { mine: unread, young: null, done: false }); // signed in, if not by name
  assert.deepEqual(heard(known, null), { mine: null, young: false, done: true });
  assert.deepEqual(heard(null, known), { mine: known, young: true, done: true });
  assert.equal(heard(null, { ...known, ticket: undefined }).done, false); // only the tickets failed
});
