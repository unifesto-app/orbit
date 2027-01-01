import assert from "node:assert/strict";
import { test } from "node:test";
import type { MyTickets } from "@orbit/contract";
import { todayTicket } from "./app/(new)/_shell/mine.ts";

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
