import type { Security, Team } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterConfirm, afterRefused, blocked, blockerOf, codeVia, deletesOn, dueLine, goneLine, hostNotes, hostRows, sentTo, waysOf } from "./account.ts";

const sec = (o: Partial<Security>): Security => ({ phone: null, email: null, google: null, apple: null, passkeys: [], fresh: false, heldUntil: null, devices: [], ...o });
const key = { id: "k", name: "Mac", added: "2026-12-01T00:00:00Z", lastUsed: null };

test("waysOf: only what's there, passkeys as a count", () => {
  assert.deepEqual(waysOf(sec({})), []);
  assert.deepEqual(waysOf(sec({ phone: "+919876543210", email: "sana@punchline.in", google: { email: "sana.rao@gmail.com" }, passkeys: [key, key] })), [
    { label: "Phone", value: "+91 98765 43210" },
    { label: "Email", value: "sana@punchline.in" },
    { label: "Google", value: "sana.rao@gmail.com" },
    { label: "Passkeys", value: "2" },
  ]);
  assert.deepEqual(waysOf(sec({ apple: { email: null } })), [{ label: "Apple", value: "Added" }]);
});

const team = (o: Partial<Team>): Team => ({
  hostId: "h1", kind: "comedy-club", name: "Punchline", owner: false, admin: false, desk: false, events: {}, eventRoles: {}, status: "live", ...o,
});

test("hostRows: the owner can't leave; Admin and Desk can; an event seat can't", () => {
  const rows = hostRows([
    team({ owner: true, admin: true }),
    team({ hostId: "k1", name: "Kickoff Arena", admin: true }),
    team({ hostId: "v1", kind: "venue", name: "Turf 9", desk: true }),
    team({ hostId: "j1", name: "Jam Circle", eventRoles: { e1: "crew" } }),
    team({ hostId: "j2", name: "Open Mic", eventRoles: { e1: "lead" } }),
  ]);
  assert.deepEqual(rows.map((r) => [r.role, r.canLeave]), [["Owner · Admin", false], ["Admin", true], ["Desk", true], ["Crew", false], ["Event lead", false]]);
  assert.equal(rows[0].letter, "P");
  assert.deepEqual(hostNotes([team({ owner: true, admin: true })]), ["The owner can't leave. Ask Orbit to change the owner first."]);
  assert.deepEqual(hostNotes([team({ eventRoles: { e1: "crew" } })]), ["An Admin takes you off an event."]);
  assert.deepEqual(hostNotes([team({ admin: true })]), []);
});

test("deletion: off while they own a live host; the blocker's words and link; the day is 30 days on", () => {
  const own = { kind: "ownsHost" as const, hostId: "h1", name: "Punchline" };
  assert.equal(blocked({ blockers: [own] }), true);
  assert.equal(blocked({ blockers: [] }), false);
  assert.deepEqual(blockerOf(own), {
    text: "Archive Punchline, the host you started",
    link: { href: "/h1/page-settings", text: "Needed before it can go · on its Host page, under Status" },
  });
  assert.deepEqual(blockerOf({ kind: "onlyStaffHolder" }), { text: "Give Staff to someone else first", link: null });
  // 23 Dec 2026, 11:30 PM in India: 30 days on is 22 January.
  assert.equal(deletesOn(Date.parse("2026-12-23T18:00:00Z")), "22 January 2027");
  assert.equal(
    goneLine("22 January 2027"),
    "Every device signs out now, and the account goes from every Orbit app on 22 January 2027. Sign in before then to keep it.",
  );
  assert.equal(dueLine("2027-01-22T10:00:00Z"), "Set to be deleted on 22 January 2027.");
});

test("steps: fresh skips the code, never the question; the code goes to the phone, else the email", () => {
  const both = { phone: "+919876543210", email: "sana@example.test" };
  const mailOnly = { phone: null, email: "sana@example.test" };
  const none = { phone: null, email: null };
  assert.deepEqual(afterConfirm(true, none), { at: "ask" });
  assert.deepEqual(afterConfirm(false, both), { at: "code", via: "phone" });
  assert.deepEqual(afterConfirm(false, mailOnly), { at: "code", via: "email" });
  assert.equal(afterConfirm(false, none), null);
  assert.equal(sentTo("phone", both), "On WhatsApp to +91 98765 43210");
  assert.equal(sentTo("email", both), "Emailed to sana@example.test");
});

test("steps: a refused delete goes back to the code, to the email when held, else reads again", () => {
  const both = { phone: "+919876543210", email: "sana@example.test" };
  assert.deepEqual(afterRefused("needsFresh", both), { at: "code", via: "phone" });
  assert.deepEqual(afterRefused("held", both), { at: "code", via: "email" });
  assert.equal(codeVia({ phone: "+919876543210", email: null }, true), null);
  assert.equal(afterRefused("held", { phone: "+919876543210", email: null }), null);
  assert.equal(afterRefused("blocked", both), "reload");
  assert.equal(afterRefused("pending", both), "reload");
});
