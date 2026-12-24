import { test } from "node:test";
import assert from "node:assert/strict";
import { STAFF_PAGES } from "@orbit/contract";
import {
  acceptInviteRule,
  holds,
  acceptRule,
  addRule,
  confirmRule,
  confirmSeatRule,
  declineRule,
  doorClosed,
  endRule,
  endSeatRule,
  eventInviteRule,
  eventSeatOf,
  type EventRole,
  type Invite,
  inviteRule,
  inviteState,
  managesSeat,
  roleRule,
  suspendRule,
  withdrawRule,
  type Actor,
  type Grant,
  type Seat,
} from "./rules.ts";

// The Roles doc's staff and team rules, row by row.
const NOW = Date.parse("2026-11-16T12:00:00Z");
const DAY = 24 * 3600 * 1000;
const HOUR = 3600 * 1000;
const owner: Actor = { id: "owner", owner: true, pages: STAFF_PAGES };
const staffA: Actor = { id: "a", owner: false, pages: ["staff"] };
const staffB: Actor = { id: "b", owner: false, pages: ["staff", "users"] };
const peopleOnly: Actor = { id: "p", owner: false, pages: ["users"] };
const nobody: Actor = { id: "n", owner: false, pages: [] };

test("giving a feature", () => {
  assert.deepEqual(addRule(staffA, { id: "x", owner: false }, NOW), { ok: true, startsAt: null }); // waits for a confirm
  assert.deepEqual(addRule(owner, { id: "x", owner: false }, NOW), { ok: true, startsAt: new Date(NOW) }); // at once
  assert.deepEqual(addRule(peopleOnly, { id: "x", owner: false }, NOW), { ok: false, error: "forbidden" });
  assert.deepEqual(addRule(staffA, { id: "a", owner: false }, NOW), { ok: false, error: "self" });
  assert.deepEqual(addRule(staffA, { id: "owner", owner: true }, NOW), { ok: false, error: "owner" });
});

test("confirming a feature takes a third person", () => {
  const g: Grant = { userId: "x", addedBy: "a", startsAt: null, endedAt: null };
  assert.deepEqual(confirmRule(staffB, g), { ok: true });
  assert.deepEqual(confirmRule(staffA, g), { ok: false, error: "self" }); // the adder
  assert.deepEqual(confirmRule({ ...staffB, id: "x" }, g), { ok: false, error: "self" }); // the person
  assert.deepEqual(confirmRule(peopleOnly, g), { ok: false, error: "forbidden" });
  assert.deepEqual(confirmRule(staffB, { ...g, startsAt: new Date(NOW + DAY) }), { ok: false, error: "notWaiting" }); // owner's add
  assert.deepEqual(confirmRule(staffB, { ...g, endedAt: new Date(NOW) }), { ok: false, error: "notWaiting" });
});

test("taking a feature away is immediate, by anyone with Staff but the person", () => {
  const g: Grant = { userId: "x", addedBy: "a", startsAt: new Date(NOW), endedAt: null };
  assert.deepEqual(endRule(staffA, g), { ok: true }); // even the adder
  assert.deepEqual(endRule(staffB, { ...g, startsAt: new Date(NOW + DAY) }), { ok: true }); // cancelling the owner's add
  assert.deepEqual(endRule({ ...staffB, id: "x" }, g), { ok: false, error: "self" });
  assert.deepEqual(endRule(nobody, g), { ok: false, error: "forbidden" });
  assert.deepEqual(endRule(staffA, { ...g, endedAt: new Date(NOW) }), { ok: false, error: "notOpen" });
});

test("making, editing and retiring a role: the platform owner only; retiring once nobody holds it", () => {
  const open = { endedAt: null, openGrants: 0 };
  const held = { endedAt: null, openGrants: 2 };
  const retired = { endedAt: new Date(NOW), openGrants: 0 };
  const rows: [Actor, "create" | "edit" | "retire", { endedAt: Date | null; openGrants: number } | null, ReturnType<typeof roleRule>][] = [
    [owner, "create", null, { ok: true }],
    [owner, "edit", open, { ok: true }],
    [owner, "edit", held, { ok: true }], // reaches every holder at once
    [owner, "retire", open, { ok: true }],
    [owner, "retire", held, { ok: false, error: "inUse" }], // waiting or started
    [owner, "edit", retired, { ok: false, error: "notOpen" }],
    [owner, "retire", retired, { ok: false, error: "notOpen" }],
    [owner, "edit", null, { ok: false, error: "notOpen" }],
    [staffB, "create", null, { ok: false, error: "notOwner" }], // holding Staff isn't enough
    [staffA, "edit", open, { ok: false, error: "notOwner" }],
    [staffA, "retire", open, { ok: false, error: "notOwner" }],
    [{ ...staffA, pages: STAFF_PAGES }, "create", null, { ok: false, error: "notOwner" }], // nor is every permission
    [nobody, "retire", open, { ok: false, error: "notOwner" }],
  ];
  for (const [actor, op, role, want] of rows) assert.deepEqual(roleRule(actor, op, role), want, `${actor.id} ${op}`);
});

test("suspending an account", () => {
  const person = { id: "x", owner: false, staff: false };
  assert.deepEqual(suspendRule(peopleOnly, person), { ok: true });
  assert.deepEqual(suspendRule(staffA, person), { ok: false, error: "forbidden" });
  assert.deepEqual(suspendRule(peopleOnly, { ...person, id: "p" }), { ok: false, error: "self" });
  assert.deepEqual(suspendRule(owner, { ...person, id: "o2", owner: true }), { ok: false, error: "owner" });
  assert.deepEqual(suspendRule(peopleOnly, { ...person, staff: true }), { ok: false, error: "needsStaff" });
  assert.deepEqual(suspendRule(staffB, { ...person, staff: true }), { ok: true });
});

const seat = (o: Partial<Seat> = {}): Seat => ({ userId: null, addedBy: "admin", addedAt: new Date(NOW - DAY), acceptedAt: null, startedAt: null, endedAt: null, ...o });

test("accepting an invite", () => {
  assert.deepEqual(acceptRule(seat(), true, NOW), { ok: true });
  assert.deepEqual(acceptRule(seat(), false, NOW), { ok: false, error: "notFound" }); // someone else's
  assert.deepEqual(acceptRule(seat({ addedAt: new Date(NOW - 14 * DAY) }), true, NOW), { ok: false, error: "notWaiting" }); // 14 days
  assert.deepEqual(acceptRule(seat({ acceptedAt: new Date(NOW) }), true, NOW), { ok: false, error: "notWaiting" });
});

test("only the adder confirms an Admin, after Accept", () => {
  const accepted = seat({ userId: "x", acceptedAt: new Date(NOW) });
  assert.deepEqual(confirmSeatRule("admin", true, accepted, NOW), { ok: true });
  assert.deepEqual(confirmSeatRule("admin2", true, accepted, NOW), { ok: false, error: "forbidden" });
  assert.deepEqual(confirmSeatRule("admin", false, accepted, NOW), { ok: false, error: "forbidden" }); // no longer an Admin
  assert.deepEqual(confirmSeatRule("admin", true, seat(), NOW), { ok: false, error: "notAccepted" });
});

test("withdrawing and removing", () => {
  const started = { ...seat({ userId: "x", acceptedAt: new Date(NOW), startedAt: new Date(NOW) }), owner: false };
  assert.deepEqual(endSeatRule("admin", true, { ...seat(), owner: false }, NOW), { ok: true, reason: "withdrawn" });
  assert.deepEqual(endSeatRule("admin2", true, started, NOW), { ok: true, reason: "removed" });
  assert.deepEqual(endSeatRule("admin2", true, { ...started, owner: true }, NOW), { ok: false, error: "owner" });
  assert.deepEqual(endSeatRule("x", true, started, NOW), { ok: false, error: "self" });
  assert.deepEqual(endSeatRule("crew", false, started, NOW), { ok: false, error: "forbidden" });
});

// ---------- Staff onboarding (PR 8) ----------

const inv = (o: Partial<Invite> = {}): Invite => ({ invitedAt: new Date(NOW - DAY), userId: null, acceptedAt: null, signedAt: null, endedAt: null, endReason: null, ...o });
const accepted = inv({ userId: "x", acceptedAt: new Date(NOW) });
const signed = inv({ userId: "x", acceptedAt: new Date(NOW), signedAt: new Date(NOW) });
const withdrawn = inv({ endedAt: new Date(NOW), endReason: "withdrawn" });
const declined = inv({ userId: "x", acceptedAt: new Date(NOW), endedAt: new Date(NOW), endReason: "declined" });
const old = inv({ invitedAt: new Date(NOW - 14 * DAY) }); // 14 days to the millisecond
const oldAccepted = inv({ invitedAt: new Date(NOW - 14 * DAY), userId: "x", acceptedAt: new Date(NOW - DAY) });

test("an invite's state; it lapses 14 days after it went, unsigned, accepted or not", () => {
  const rows: [Invite, ReturnType<typeof inviteState>][] = [
    [inv(), "invited"],
    [inv({ invitedAt: new Date(NOW - 14 * DAY + 1) }), "invited"], // a millisecond to go
    [old, "lapsed"],
    [accepted, "accepted"],
    [oldAccepted, "lapsed"],
    [signed, "signed"],
    [inv({ invitedAt: new Date(NOW - 30 * DAY), signedAt: new Date(NOW - 20 * DAY) }), "signed"], // signed in time: done
    [withdrawn, "withdrawn"],
    [declined, "declined"],
    [inv({ invitedAt: new Date(NOW - 30 * DAY), endedAt: new Date(NOW), endReason: "withdrawn" }), "withdrawn"],
  ];
  for (const [i, want] of rows) assert.equal(inviteState(i, NOW), want);
});

test("inviting: a holder of Staff; never themselves, the owner, a review account, or someone with every role", () => {
  const account = { id: "x", owner: false, review: false, holdsAll: false };
  const rows: [Actor, typeof account | null, ReturnType<typeof inviteRule>][] = [
    [staffA, null, { ok: true }], // nobody on Orbit with that contact yet
    [staffA, account, { ok: true }],
    [owner, account, { ok: true }],
    [peopleOnly, null, { ok: false, error: "forbidden" }],
    [nobody, account, { ok: false, error: "forbidden" }],
    [staffA, { ...account, id: "a" }, { ok: false, error: "self" }],
    [owner, { ...account, id: "owner", owner: true }, { ok: false, error: "self" }],
    [staffA, { ...account, owner: true }, { ok: false, error: "owner" }],
    [staffA, { ...account, review: true }, { ok: false, error: "reviewAccount" }],
    [owner, { ...account, review: true }, { ok: false, error: "reviewAccount" }],
    [staffA, { ...account, holdsAll: true }, { ok: false, error: "hasRoles" }], // some of them is fine
  ];
  for (const [actor, a, want] of rows) assert.deepEqual(inviteRule(actor, a), want, `${actor.id} ${JSON.stringify(a)}`);
});

test("accepting: only the person it's for, once, before it lapses", () => {
  const rows: [Invite, boolean, ReturnType<typeof acceptInviteRule>][] = [
    [inv(), true, { ok: true }],
    [inv(), false, { ok: false, error: "notFound" }], // another account: as if it weren't there
    [withdrawn, false, { ok: false, error: "notFound" }],
    [accepted, true, { ok: false, error: "notWaiting" }],
    [signed, true, { ok: false, error: "notWaiting" }],
    [withdrawn, true, { ok: false, error: "notWaiting" }],
    [declined, true, { ok: false, error: "notWaiting" }],
    [old, true, { ok: false, error: "lapsed" }],
  ];
  for (const [i, mine, want] of rows) assert.deepEqual(acceptInviteRule(i, mine, NOW), want, JSON.stringify([i, mine]));
});

test("declining: only the person it's for, until it's signed", () => {
  const rows: [Invite, boolean, ReturnType<typeof declineRule>][] = [
    [inv(), true, { ok: true }],
    [accepted, true, { ok: true }], // papers half signed
    [inv(), false, { ok: false, error: "notFound" }],
    [signed, true, { ok: false, error: "notOpen" }],
    [withdrawn, true, { ok: false, error: "notOpen" }],
    [declined, true, { ok: false, error: "notOpen" }],
    [old, true, { ok: false, error: "notOpen" }],
    [oldAccepted, true, { ok: false, error: "notOpen" }],
  ];
  for (const [i, mine, want] of rows) assert.deepEqual(declineRule(i, mine, NOW), want, JSON.stringify([i, mine]));
});

test("withdrawing: any holder of Staff but the person it's for, until it's signed", () => {
  const rows: [Actor, Invite, ReturnType<typeof withdrawRule>][] = [
    [staffA, inv(), { ok: true }],
    [staffB, accepted, { ok: true }], // not only the inviter
    [owner, accepted, { ok: true }],
    [peopleOnly, inv(), { ok: false, error: "forbidden" }],
    [nobody, accepted, { ok: false, error: "forbidden" }],
    [{ ...staffB, id: "x" }, accepted, { ok: false, error: "self" }], // on staff already: they decline instead
    [staffA, signed, { ok: false, error: "notOpen" }], // started: take the role away instead
    [staffA, withdrawn, { ok: false, error: "notOpen" }],
    [staffA, declined, { ok: false, error: "notOpen" }],
    [staffA, old, { ok: false, error: "notOpen" }],
  ];
  for (const [actor, i, want] of rows) assert.deepEqual(withdrawRule(actor, i, NOW), want, `${actor.id} ${JSON.stringify(i)}`);
});

// ---------- Event seats (B10) ----------

test("an event's door closes 3 hours after its end, to the millisecond; one with no end never has", () => {
  const endsAt = new Date(NOW);
  assert.equal(doorClosed({ endsAt }, NOW + 3 * HOUR), false);
  assert.equal(doorClosed({ endsAt }, NOW + 3 * HOUR + 1), true);
  assert.equal(doorClosed({ endsAt: null }, NOW + 365 * DAY), false);
});

test("who someone is on an event: Admin first, then their seat on it till its door closes, then Desk; another event's seat is nothing", () => {
  const A = { id: "A", endsAt: new Date(NOW + DAY) };
  const admin = { role: "admin", eventId: null };
  const desk = { role: "crew", eventId: null };
  const leadA = { role: "lead", eventId: "A" };
  const crewA = { role: "crew", eventId: "A" };
  const crewB = { role: "crew", eventId: "B" };
  const leadB = { role: "lead", eventId: "B" };
  const over = NOW + DAY + 3 * HOUR + 1;
  const rows: [{ role: string; eventId: string | null }[], number, string | null][] = [
    [[], NOW, null],
    [[admin], NOW, "admin"],
    [[admin], over, "admin"], // an Admin's seat is on the host: no door ends it
    [[leadA], NOW, "lead"],
    [[crewA], NOW, "crew"],
    [[crewA], NOW + DAY + 3 * HOUR, "crew"], // the door's last moment
    [[crewA], over, null],
    [[leadA], over, null],
    [[crewB], NOW, null], // a seat on one event gives nothing on another
    [[leadB, crewB], NOW, null],
    [[desk], NOW, "crew"], // Desk works every event's door, as before event seats
    [[desk], over, "crew"],
    [[crewA, admin], NOW, "admin"],
    [[desk, leadA], NOW, "lead"],
    [[leadA, desk], over, "crew"],
  ];
  for (const [seats, now, want] of rows) assert.equal(eventSeatOf(seats, A, now)?.role ?? null, want, JSON.stringify([seats, now - NOW]));
  assert.equal(eventSeatOf([crewA], { id: "A", endsAt: null }, NOW + 365 * DAY)?.role, "crew"); // no end yet: no door to close
});

test("adding to an event's team: an Admin its lead or Crew, its lead Crew alone; Crew and strangers nobody", () => {
  const rows: [EventRole | null, "lead" | "crew", ReturnType<typeof eventInviteRule>][] = [
    ["admin", "lead", { ok: true }],
    ["admin", "crew", { ok: true }],
    ["lead", "crew", { ok: true }],
    ["lead", "lead", { ok: false, error: "adminOnly" }],
    ["crew", "crew", { ok: false, error: "forbidden" }],
    ["crew", "lead", { ok: false, error: "forbidden" }],
    [null, "crew", { ok: false, error: "forbidden" }],
  ];
  for (const [actor, role, want] of rows) assert.deepEqual(eventInviteRule(actor, role), want, `${actor} ${role}`);
  const manages: [EventRole | null, string, boolean][] = [
    ["admin", "lead", true],
    ["admin", "crew", true],
    ["lead", "crew", true],
    ["lead", "lead", false], // never the lead, themselves included
    ["crew", "crew", false],
    [null, "crew", false],
  ];
  for (const [actor, role, want] of manages) assert.equal(managesSeat(actor, role), want, `${actor} ${role}`);
});

// An owner page (Activity) is the platform owner's alone, even if a role row somehow held it.
test("an owner page opens to the owner only", () => {
  assert.equal(holds({ id: "x", owner: false, pages: ["activity", "staff"] }, "activity"), false);
  assert.equal(holds({ id: "x", owner: false, pages: ["activity", "staff"] }, "staff"), true);
  assert.equal(holds(owner, "activity"), true);
});
