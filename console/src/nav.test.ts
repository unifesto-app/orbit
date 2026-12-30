import type { Team } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultHost, eventSeats, initials, isActive, leadsOne, navFor, roleLine, roleOn, seatHref, venueSeat } from "./nav.ts";

const team = (o: Partial<Team>): Team => ({
  hostId: "h1",
  kind: "comedy-club",
  name: "Punchline",
  owner: false,
  admin: false,
  desk: false,
  events: {},
  eventRoles: {},
  status: "live",
  ...o,
});

const admin = team({ admin: true });
const venue = team({ hostId: "v1", kind: "venue", name: "Kickoff Arena", admin: true });
const desk = team({ hostId: "v1", kind: "venue", name: "Kickoff Arena", desk: true });
const lead = team({ hostId: "j1", eventRoles: { e1: "crew", e2: "lead" } });
const crew = team({ hostId: "j1", eventRoles: { e1: "crew" } });

const nav = (t: Team | null, titles?: Record<string, string>) => navFor(t, titles).map((i) => `${i.label} ${i.href}`);

test("navFor: built pages only, a host's first page under its id", () => {
  const full = ["Home /h1", "Events /h1/events", "Money /h1/money", "Team /h1/team", "Host page /h1/page-settings", "Inbox /inbox"];
  assert.deepEqual(nav(admin), full);
  assert.deepEqual(nav(team({ owner: true })), full);
  assert.deepEqual(nav(venue), ["Today /v1", "Venue /v1/venue", "Team /v1/team", "Host page /v1/page-settings", "Inbox /inbox"]);
  assert.deepEqual(nav(desk), ["Today /v1", "Inbox /inbox"]);
  assert.deepEqual(nav(team({ desk: true })), ["Today /h1", "Inbox /inbox"]);
  assert.deepEqual(nav(null), ["Home /start", "Inbox /inbox"]);
});

test("leadsOne: a lead of one event here, however many they're Crew on", () => {
  const roles = (eventRoles: Team["eventRoles"]) => leadsOne(team({ eventRoles }));
  assert.deepEqual([leadsOne(lead), roles({ e1: "lead", e2: "lead" }), leadsOne(crew)], [true, false, false]);
});

test("isActive: Home only at its own address, Inbox under its own", () => {
  const [home, events, money, teamPage, page, inbox] = navFor(admin);
  assert.equal(isActive(teamPage, "/h1/team"), true);
  assert.equal(isActive(teamPage, "/h1/teams"), false);
  assert.equal(isActive(events, "/h1/team"), false);
  assert.equal(isActive(page, "/h1/page-settings"), true);
  assert.equal(isActive(money, "/h1/page-settings"), false);
  assert.equal(isActive(events, "/h1/events"), true);
  assert.equal(isActive(money, "/h1/money/agreement"), true);
  assert.equal(isActive(events, "/h1/money"), false);
  assert.equal(isActive(home, "/h1/events"), false);
  assert.equal(isActive(home, "/h1"), true);
  assert.equal(isActive(home, "/h1/events"), false);
  assert.equal(isActive(home, "/inbox"), false);
  assert.equal(isActive(inbox, "/inbox"), true);
  assert.equal(isActive(inbox, "/inbox/x"), true);
  assert.equal(isActive(inbox, "/h1"), false);
  assert.equal(isActive(inbox, "/inboxes"), false);
});

test("navFor(null): Home at /start, current on the request too", () => {
  const [home] = navFor(null);
  assert.equal(isActive(home, "/start"), true);
  assert.equal(isActive(home, "/start/request"), true);
  assert.equal(isActive(home, "/inbox"), false);
  assert.equal(isActive(home, "/starter"), false);
});

test("roleLine: one line per seat", () => {
  assert.equal(roleLine(admin), "Event host · Admin");
  assert.equal(roleLine(team({ owner: true })), "Event host · Admin");
  assert.equal(roleLine(venue), "Venue · Admin");
  assert.equal(roleLine(desk), "Venue · Desk");
  assert.equal(roleLine(lead), "Event lead");
  assert.equal(roleLine(crew), "Crew");
});

test("defaultHost: an Admin seat wins over an earlier one, then Desk, then the first", () => {
  assert.equal(defaultHost([crew, desk, admin]), admin);
  const owner = team({ hostId: "o1", owner: true });
  assert.equal(defaultHost([crew, owner]), owner);
  assert.equal(defaultHost([crew, desk]), desk);
  assert.equal(defaultHost([crew, lead]), crew);
  assert.equal(defaultHost([]), null);
});

test("initials: first and last words", () => {
  assert.equal(initials("Sana Rao"), "SR");
  assert.equal(initials("Kabir"), "K");
  assert.equal(initials(" kabir  dev sen "), "KS");
  assert.equal(initials(""), "");
  assert.equal(initials(null), "");
});

test("navFor: a venue's Admin gets Venue after Today; Desk stays Today and Inbox", () => {
  assert.deepEqual(nav(team({ kind: "venue", owner: true })), ["Today /h1", "Venue /h1/venue", "Team /h1/team", "Host page /h1/page-settings", "Inbox /inbox"]);
  assert.deepEqual(nav(desk), ["Today /v1", "Inbox /inbox"]);
  assert.deepEqual(navFor(venue, {}, ["v1"]).map((i) => i.label), ["Today", "Venue", "Events", "Team", "Host page", "Inbox"]); // on someone's event
  assert.deepEqual(navFor(desk, {}, ["v1"]).map((i) => i.label), ["Today", "Inbox"]);
  const [today, venuePage] = navFor(venue);
  assert.equal(isActive(today, "/v1/venue"), false);
  assert.equal(isActive(venuePage, "/v1/venue"), true);
});

test("venueSeat: Desk and a venue's Admin; nobody else", () => {
  assert.equal(venueSeat(venue), true);
  assert.equal(venueSeat(desk), true);
  assert.equal(venueSeat(admin), false);
  assert.equal(venueSeat(team({ kind: "venue", eventRoles: { e1: "lead" } })), false);
});

test("navFor: an Event lead or Crew gets one item per seat, in /me's order, then Inbox; titles when read", () => {
  assert.deepEqual(nav(lead), ["Door /j1/events/e1/door", "Event /j1/events/e2", "Inbox /inbox"]);
  assert.deepEqual(nav(lead, { e1: "Open Mic Night", e2: "Jazz Brunch" }), ["Open Mic Night /j1/events/e1/door", "Jazz Brunch /j1/events/e2", "Inbox /inbox"]);
  assert.deepEqual(nav(crew), ["Door /j1/events/e1/door", "Inbox /inbox"]);
  // A venue host works the same; a Desk with an event seat stays Today and Inbox.
  assert.deepEqual(nav(team({ kind: "venue", eventRoles: { e1: "lead" } })), ["Event /h1/events/e1", "Inbox /inbox"]);
  assert.deepEqual(nav(team({ kind: "venue", eventRoles: { e1: "crew" } })), ["Door /h1/events/e1/door", "Inbox /inbox"]);
  assert.deepEqual(nav(team({ kind: "venue", desk: true, eventRoles: { e1: "lead" } })), ["Today /h1", "Inbox /inbox"]);
});

test("isActive: the lead's item is current on its tabs, not on another seat's door", () => {
  const [door, event] = navFor(lead);
  assert.equal(isActive(event, "/j1/events/e2/tickets"), true);
  assert.equal(isActive(event, "/j1/events/e2"), true);
  assert.equal(isActive(event, "/j1/events/e1/door"), false);
  assert.equal(isActive(door, "/j1/events/e1/door"), true);
  assert.equal(isActive(door, "/j1/events/e2"), false);
});

test("roleOn: Admin first, then the event's seat, then Desk as Crew; else null", () => {
  assert.equal(roleOn(team({ owner: true, eventRoles: { e1: "crew" } }), "e1"), "admin");
  assert.equal(roleOn(admin, "e9"), "admin");
  assert.equal(roleOn(lead, "e2"), "lead");
  assert.equal(roleOn(lead, "e1"), "crew");
  assert.equal(roleOn(lead, "e3"), null);
  assert.equal(roleOn(desk, "e3"), "crew");
  assert.equal(roleOn(team({ desk: true, eventRoles: { e1: "lead" } }), "e1"), "lead");
  assert.equal(roleOn(undefined, "e1"), null);
});

test("eventSeats and seatHref: order kept; a lead to the event, Crew to its door; none is []", () => {
  const seats = eventSeats(lead);
  assert.deepEqual(seats, [
    { id: "e1", role: "crew" },
    { id: "e2", role: "lead" },
  ]);
  assert.deepEqual(seats.map((s) => seatHref("j1", s)), ["/j1/events/e1/door", "/j1/events/e2"]);
  assert.deepEqual(eventSeats(admin), []);
});
