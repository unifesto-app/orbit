import type { EventRow, EventTeam } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { adminRows, deskRows, doneLine, eventAdmins, eventRows, eventShut, eventTeams, type HostTeam, hostNames, inviteLine, teamEvents, teamLine, toOf, who } from "./team.ts";

const ist = (s: string) => Date.parse(`${s}+05:30`);
const ME = "u-me";
const now = ist("2026-12-25T10:00:00");
const sent = new Date(now - 2 * 86_400_000).toISOString();

const host: HostTeam = {
  members: [
    { id: "s2", userId: "u-dev", name: "Dev Kapoor", role: "admin", owner: false },
    { id: "s1", userId: "u-own", name: "Asha Owner", role: "admin", owner: true },
    { id: "s0", userId: ME, name: "Sana Rao", role: "admin", owner: false },
    { id: "s3", userId: "u-ravi", name: "Ravi Kumar", role: "crew", owner: false },
  ],
  invites: [
    { id: "i1", contact: "neha@example.com", role: "admin", sentAt: sent, accepted: true, acceptedBy: "Neha Joshi", addedBy: ME },
    { id: "i2", contact: "+919848022417", role: "admin", sentAt: sent, accepted: true, acceptedBy: null, addedBy: "u-dev" },
    { id: "i3", contact: "+919000031552", role: "crew", sentAt: sent, accepted: false, acceptedBy: null, addedBy: ME },
    { id: "i4", contact: "x@example.com", role: "admin", sentAt: sent, accepted: true, acceptedBy: "X", addedBy: "u-gone" },
  ],
};

test("adminRows: you first with no pills, the owner none, another Admin Remove", () => {
  const rows = adminRows(host, ME, now);
  assert.deepEqual(
    rows.slice(0, 3).map((r) => [r.name, r.line, r.acts]),
    [
      ["Sana Rao (you)", "Admin", []],
      ["Asha Owner", "Owner", []],
      ["Dev Kapoor", "Admin", ["remove"]],
    ],
  );
  assert.equal(rows[0].who, "Sana Rao");
  assert.equal(rows[0].initials, "SR");
});

test("adminRows: Confirm to the adder alone, '<adder> confirms' to others, 'someone' with no name", () => {
  const [neha, phone, gone] = adminRows(host, ME, now).slice(3);
  assert.deepEqual([neha.name, neha.line, neha.acts, neha.who], ["neha@example.com", "Accepted by Neha Joshi · confirm it’s them", ["confirm", "withdraw"], "Neha Joshi"]);
  assert.deepEqual([phone.name, phone.line, phone.acts], ["+91 98480 22417", "Accepted by someone · Dev Kapoor confirms", ["withdraw"]]);
  assert.equal(gone.line, "Accepted by X · the Admin who invited them confirms");
  assert.equal(neha.invite && neha.initials, "");
  // Dev sees Confirm on his own invite, and not on Sana's.
  const asDev = adminRows(host, "u-dev", now);
  assert.deepEqual(asDev.find((r) => r.id === "i2")?.acts, ["confirm", "withdraw"]);
  assert.equal(asDev.find((r) => r.id === "i1")?.line, "Accepted by Neha Joshi · Sana Rao confirms");
});

test("deskRows: crew members and invites under Desk, admin ones never", () => {
  const rows = deskRows(host, ME, now);
  assert.deepEqual(
    rows.map((r) => [r.id, r.line, r.acts]),
    [
      ["s3", "Desk", ["remove"]],
      ["i3", "Invited 2 days ago · 12 days left", ["withdraw"]],
    ],
  );
  assert.equal(adminRows(host, ME, now).some((r) => r.id === "s3" || r.id === "i3"), false);
});

test("inviteLine: today, yesterday, 2 days ago across the India midnight; never 15 days left", () => {
  const at = (s: string) => new Date(ist(s)).toISOString();
  // 11:50 PM on the 24th, read at 12:10 AM on the 25th: yesterday, though 20 minutes old.
  assert.equal(inviteLine(at("2026-12-24T23:50:00"), ist("2026-12-25T00:10:00")), "Invited yesterday · 14 days left");
  assert.equal(inviteLine(at("2026-12-25T00:05:00"), ist("2026-12-25T00:10:00")), "Invited today · 14 days left");
  assert.equal(inviteLine(at("2026-12-23T23:59:00"), ist("2026-12-25T00:01:00")), "Invited 2 days ago · 13 days left");
  // A clock a little behind the API's.
  assert.equal(inviteLine(at("2026-12-25T10:00:30"), now), "Invited today · 14 days left");
  assert.equal(inviteLine(at("2026-12-12T10:00:00"), now), "Invited 13 days ago · 1 day left");
  assert.equal(inviteLine("nope", now), "Invited");
});

test("teamLine: lead, Crew and invited counts; No team yet", () => {
  assert.equal(teamLine({ lead: "Rahul Verma", crew: 1 }, 1), "Rahul Verma leads · 1 Crew · 1 invited");
  assert.equal(teamLine({ crew: 4 }, 0), "4 Crew");
  assert.equal(teamLine({ crew: 0 }, 0), "No team yet");
  assert.equal(teamLine(undefined, 2), "2 invited");
});

const lead = { id: "e1", userId: "u-rahul", name: "Rahul Verma", role: "lead" as const };
const crew = { id: "e2", userId: "u-meera", name: "Meera Iyer", role: "crew" as const };
const crewInvite = { id: "e3", contact: "+919876543210", role: "crew" as const, sentAt: new Date(now).toISOString(), accepted: false, acceptedBy: null, addedBy: ME };
const AS_ADMIN = { id: ME, role: "admin" as const };
const leadInvite = { id: "e4", contact: "r@example.com", role: "lead" as const, sentAt: sent, accepted: true, acceptedBy: "Rahul Verma", addedBy: ME };

test("eventRows: the lead first, then Crew, then invites; Add Event lead only with no lead started or waiting", () => {
  const names = hostNames(host);
  const full = eventRows({ members: [crew, lead], invites: [crewInvite] }, AS_ADMIN, now, names);
  assert.deepEqual(
    full.rows.map((r) => [r.name, r.line, r.acts]),
    [
      ["Rahul Verma", "Event lead", ["remove"]],
      ["Meera Iyer", "Crew", ["remove"]],
      ["+91 98765 43210", "Crew · Invited today · 14 days left", ["withdraw"]],
    ],
  );
  assert.equal(full.addLead, false);
  const waiting = eventRows({ members: [crew], invites: [crewInvite, leadInvite] }, AS_ADMIN, now, names);
  assert.equal(waiting.addLead, false);
  assert.equal(waiting.rows[1].line, "Event lead · Accepted by Rahul Verma · confirm it’s them");
  assert.deepEqual(waiting.rows[1].acts, ["confirm", "withdraw"]);
  assert.equal(eventRows({ members: [crew], invites: [leadInvite] }, { id: "u-dev", role: "admin" }, now, names).rows[1].line, "Event lead · Accepted by Rahul Verma · Sana Rao confirms");
  assert.equal(eventRows({ members: [crew], invites: [crewInvite] }, AS_ADMIN, now, names).addLead, true);
  assert.equal(eventRows({ members: [], invites: [] }, AS_ADMIN, now, names).addLead, true);
});

test("eventRows on a cancelled event: the rows stay with Remove and Withdraw, never Confirm", () => {
  const { rows } = eventRows({ members: [lead, crew], invites: [leadInvite, crewInvite] }, AS_ADMIN, now, hostNames(host), true);
  assert.deepEqual(
    rows.map((r) => r.acts),
    [["remove"], ["remove"], ["withdraw"], ["withdraw"]],
  );
});

test("eventRows as its lead: their own row with no pills; Crew Remove, a Crew invite Withdraw; never Confirm or Add Event lead", () => {
  const asLead = { id: "u-rahul", role: "lead" as const };
  const accepted = { ...crewInvite, id: "e5", accepted: true, acceptedBy: "Kiran", addedBy: "u-rahul" };
  const out = eventRows({ members: [crew, lead], invites: [crewInvite, accepted] }, asLead, now, new Map());
  assert.deepEqual(
    out.rows.map((r) => [r.name, r.line, r.acts]),
    [
      ["Rahul Verma (you)", "Event lead", []],
      ["Meera Iyer", "Crew", ["remove"]],
      ["+91 98765 43210", "Crew · Invited today · 14 days left", ["withdraw"]],
      ["+91 98765 43210", "Crew · Accepted by Kiran · confirm it’s them", ["withdraw"]],
    ],
  );
  assert.equal(out.addLead, false);
  assert.equal(eventRows({ members: [crew], invites: [] }, asLead, now, new Map()).addLead, false);
  // A lead invite (the API sends a lead none) would get no pills.
  assert.deepEqual(eventRows({ members: [], invites: [leadInvite] }, asLead, now, new Map()).rows[0].acts, []);
});

test("eventAdmins: Owner · you, Owner, Admin · you, Admin", () => {
  assert.deepEqual(
    eventAdmins(host, ME).map((r) => [r.name, r.line]),
    [
      ["Sana Rao", "Admin · you"],
      ["Asha Owner", "Owner"],
      ["Dev Kapoor", "Admin"],
    ],
  );
  assert.equal(eventAdmins(host, "u-own")[0].line, "Owner · you");
  assert.ok(eventAdmins(host, ME).every((r) => r.acts.length === 0)); // changed on Team, not here
});

const row = (o: Partial<EventRow>) => ({ id: "x", title: "Open Mic Night", status: "published", startsAt: "2026-12-25T14:30:00.000Z", ...o }) as EventRow;

test("teamEvents and eventTeams: cancelled left out, 20 at most; a failed read keeps its title and Open", () => {
  const evs = teamEvents([row({ id: "a" }), row({ id: "c", status: "cancelled" }), row({ id: "b", startsAt: null }), ...Array.from({ length: 30 }, (_, i) => row({ id: `n${i}` }))]);
  assert.equal(evs.length, 20);
  assert.deepEqual(evs.slice(0, 2).map((e) => e.id), ["a", "b"]);
  const ok = (d: EventTeam) => ({ ok: true as const, data: d });
  const fail = { ok: false as const, status: 500, error: { error: "x", message: "x" } };
  const out = eventTeams(evs.slice(0, 2), [ok({ members: [lead, crew], invites: [crewInvite] }), fail]);
  assert.deepEqual(out[0], { id: "a", title: "Open Mic Night", when: "Fri 25 Dec, 8 PM", line: "Rahul Verma leads · 1 Crew · 1 invited", act: "Open" });
  assert.deepEqual(out[1], { id: "b", title: "Open Mic Night", when: "", line: null, act: "Open" });
  assert.equal(eventTeams([row({})], [ok({ members: [], invites: [] })])[0].act, "Add people");
});

test("who: a venue gets Admin and Desk; an event host Admin, Event lead, Crew", () => {
  assert.deepEqual(who("venue").map((w) => w.role), ["Admin", "Desk"]);
  assert.deepEqual(who("comedy-club").map((w) => w.role), ["Admin", "Event lead", "Crew"]);
  assert.equal(who("comedy-club")[1].can, "One event: edit it, its tickets, messages and door. Reads its money.");
  assert.equal(who("comedy-club")[2].can, "One event’s door: scan and check in. No money.");
});

test("toOf: trimmed; blank and 255 characters refused", () => {
  assert.equal(toOf("  neha@example.com "), "neha@example.com");
  assert.equal(toOf("   "), null);
  assert.equal(toOf(""), null);
  assert.equal(toOf(42), null);
  assert.equal(toOf("a".repeat(254)), "a".repeat(254));
  assert.equal(toOf("a".repeat(255)), null);
});

test("doneLine and eventShut: the lines after a write, and a closed or cancelled event", () => {
  assert.equal(doneLine("admin", "remove", "Dev Kapoor"), "Dev Kapoor is off the team. They’ve been told.");
  assert.equal(doneLine("desk", "remove", "Ravi Kumar"), "Ravi Kumar is off the Desk.");
  assert.equal(doneLine("event", "remove", "Meera Iyer"), "Meera Iyer is off this event. They’ve been told.");
  assert.equal(doneLine("admin", "confirm", "Neha Joshi"), "Neha Joshi is an Admin now.");
  assert.equal(doneLine("event", "withdraw", "x"), "Invite withdrawn.");
  const endsAt = new Date(now).toISOString();
  assert.equal(eventShut({ status: "published", endsAt }, now + 3 * 3_600_000), null);
  assert.equal(eventShut({ status: "published", endsAt }, now + 3 * 3_600_000 + 1), "Check-in for this event has closed, and its team with it.");
  assert.equal(eventShut({ status: "cancelled", endsAt: null }, now), "This event is cancelled.");
  assert.equal(eventShut({ status: "draft", endsAt: null }, now), null);
});
