import assert from "node:assert/strict";
import { test } from "node:test";
import { type DueBooking, doorNow, dueNow, LiveActivities, slotCard, ticketCard, ticketLeaves } from "./liveActivities.ts";

const MIN = 60_000, HOUR = 60 * MIN;
const at = (h: number, m = 0) => Date.UTC(2026, 11, 31) - 330 * MIN + h * HOUR + m * MIN; // India time

test("a ticket's card: to the start, moved, some and all in, started", () => {
  const t = { id: "b1", title: "Late Set", venue: "The Hall", start: at(20), end: at(23), quantity: 4, admitted: 0 };
  assert.deepEqual(ticketCard(t, at(19, 5)), {
    link: "heyorbit://ticket/b1", title: "Late Set", line: "The Hall", under: "The Hall, 8 PM", since: at(19), at: at(20), small: "to start",
    n: 4, foot: "tickets", button: "View ticket", thenLine: "The Hall", then: "Started", thenSmall: "8 PM",
  });
  const moved = ticketCard({ ...t, start: at(20, 30), was: at(20) }, at(19, 5));
  assert.deepEqual([moved.line, moved.big, moved.small, moved.n], ["was 8 PM", "8:30 PM", "new start", undefined]);
  assert.deepEqual([ticketCard({ ...t, admitted: 2 }, at(19, 5)).big, ticketCard({ ...t, admitted: 4 }, at(19, 5)).big, ticketCard({ ...t, quantity: 1, admitted: 1 }, at(19, 5)).big], ["2 of 4 in", "All 4 in", "You’re in"]);
  const on = ticketCard({ ...t, venue: null }, at(20, 1));
  assert.deepEqual([on.line, on.big, on.small, on.at], ["Online", "On now", "till 11 PM", at(23)]);
  assert.deepEqual([ticketLeaves(t), ticketLeaves({ ...t, end: at(20, 10) }), ticketLeaves({ ...t, admitted: 1 })], [at(20, 30), at(20, 10), at(20)]);
});

test("a slot's card and a door's", () => {
  const s = { id: "c1", venue: "Turf Town", station: { name: "5-a-side", unit: "pitch", whole: true }, count: 1, start: at(11), end: at(13) };
  const c = slotCard(s);
  assert.deepEqual([c.line, c.foot, c.thenLine, c.thenSmall, c.end], ["5-a-side, 11 AM to 1 PM", "1 pitch", "5-a-side, 1 pitch", "left, till 1 PM", at(13)]);
  assert.equal(slotCard({ ...s, station: { name: "Gaming PC", unit: "PC", whole: false }, count: 3, start: at(19), end: at(20) }).line, "3 × PC, 7 to 8 PM");
  assert.deepEqual(doorNow("Late Set", { in: 3, booked: 40 }, at(20)), { title: "Late Set", in: 3, of: 40, old: "8:00 PM" });
});

test("the next booking due: who hasn't come, then a group partly in, then the one it's on, then nobody", () => {
  const b = (o: Partial<DueBooking> = {}): DueBooking => ({ station: { name: "Gaming PC", unit: "PC" }, count: 2, start: at(19), end: at(20), in: 0, ...o });
  assert.equal(dueNow([b()], at(18, 44)), null); // check-in isn't open
  const open = dueNow([b()], at(18, 45))!;
  assert.deepEqual([open.now.title, open.now.line, open.now.small, open.stale], ["Gaming PC, 7 PM", "2 PCs, till 8 PM", "to start", at(19)]);
  assert.equal(dueNow([b()], at(19, 5))!.now.small, "late");
  assert.equal(dueNow([b()], at(19, 15))!.now.title, "Nobody’s here yet");
  assert.equal(dueNow([b(), b()], at(18, 50))!.now.title, "2 due at 7 PM");
  // One nobody came for or released never hides the next, once that one's check-in is open.
  const next = b({ station: { name: "5-a-side", unit: "pitch" }, count: 1, start: at(19, 30), end: at(21) });
  assert.equal(dueNow([b(), next], at(19, 14))!.now.title, "Gaming PC, 7 PM");
  assert.equal(dueNow([b(), next], at(19, 15))!.now.title, "5-a-side, 7:30 PM");
  assert.equal(dueNow([b(), next, { ...next }], at(19, 15))!.now.title, "2 due at 7:30 PM");
  assert.equal(dueNow([b(), next], at(19, 45))!.now.title, "Nobody’s here yet"); // both are: the first
  const some = dueNow([b({ in: 1, checkedIn: at(19) })], at(19, 5))!;
  assert.deepEqual([some.now.big, some.now.foot, some.now.share], ["1 of 2", "1 still to come", 0.5]);
  const all = b({ in: 2, checkedIn: at(19) });
  assert.equal(dueNow([all], at(19, 5), at(19))!.now.title, "Checked in 7:00 PM");
  assert.equal(dueNow([all], at(19, 5)), null); // not the one it was on
  assert.equal(dueNow([b()], at(20)), null); // over
});

test("what a phone may send: its own app's kinds, a start token from the Orbit app only, four at most, each token once", () => {
  const id = "6f1c2b1e-8a57-4a53-9f0e-1c9f7b1a2d3e";
  const ok = (b: object) => LiveActivities.safeParse({ app: "orbit", env: "production", running: [], ...b }).success;
  const run = (token: string, on = "ticket", more = {}) => ({ token, on, id, ...more });
  assert.ok(ok({}) && ok({ start: "ab" }) && ok({ start: "ab", running: [run("cd"), run("ef", "slot")] }));
  assert.ok(ok({ app: "launch", running: [run("ab", "door")] }) && ok({ app: "station", running: [run("ab", "due", { at: "2026-12-31T13:30:00.000Z" })] }));
  for (const bad of [
    { app: "hq" }, { app: "launch", start: "ab" }, { running: [run("ab", "door")] }, { app: "station", running: [run("ab", "due")] }, { running: [run("ab", "ticket", { at: "2026-12-31T13:30:00.000Z" })] },
    { running: [run("not-hex")] }, { running: [run("ab"), run("ab", "slot")] }, { start: "ab", running: [run("ab")] }, { running: ["a", "b", "c", "d", "e"].map((x) => run(x)) },
  ]) assert.ok(!ok(bad), JSON.stringify(bad));
});
