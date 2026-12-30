import type { Security, Team } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  afterConfirm, afterRefused, blocked, blockerOf, codeVia, deletedLine, deletesOn, dueLine, freshBody, goneLine, hostNotes, hostRows, isVia, noCodeLine,
  sentTo, waysOf,
} from "./account.ts";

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
  assert.deepEqual(hostNotes([team({ owner: true, admin: true })]), ["The owner can't leave. Hand the host to another Admin first, in the Console's Team."]);
  assert.deepEqual(hostNotes([team({ eventRoles: { e1: "crew" } })]), ["An Admin takes you off an event."]);
  assert.deepEqual(hostNotes([team({ admin: true })]), []);
});

test("deletion: off while they own a live host; the blocker's words and link; the day is 30 days on", () => {
  const own = { kind: "ownsHost" as const, hostId: "h1", name: "Punchline" };
  assert.equal(blocked({ blockers: [own] }), true);
  assert.equal(blocked({ blockers: [] }), false);
  assert.deepEqual(blockerOf(own), {
    text: "Archive Punchline, or hand it to another Admin",
    links: [{ href: "/h1/page-settings", text: "Archive it on its Host page" }, { href: "/h1/team", text: "Hand it over in Team" }],
  });
  assert.deepEqual(blockerOf({ kind: "onlyStaffHolder" }), { text: "Give Staff to someone else first", links: [] });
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

test("steps: held sends the first code to the email; held with none, or no way at all, has no code here", () => {
  const both = { phone: "+919876543210", email: "sana@example.test" };
  const phoneOnly = { phone: "+919876543210", email: null };
  assert.deepEqual(afterConfirm(false, both, true), { at: "code", via: "email" });
  assert.equal(afterConfirm(false, phoneOnly, true), null);
  // Held is refused however fresh: the email code comes first even then.
  assert.deepEqual(afterConfirm(true, both, true), { at: "code", via: "email" });
  assert.equal(afterConfirm(true, phoneOnly, true), null);
  assert.deepEqual(afterRefused("needsFresh", both, true), { at: "code", via: "email" });
  assert.equal(afterRefused("held", both, true, true), null); // the email didn't lift it: no second round
  assert.equal(codeVia({ phone: null, email: "sana@example.test" }, true), "email");
  assert.equal(afterRefused("needsFresh", { phone: null, email: null }), null);
  assert.equal(afterRefused(undefined, both), "reload");
  assert.match(noCodeLine(true), /new phone/);
  assert.match(noCodeLine(false), /no number or email/);
});

test("the actions' input checks: phone or email only, and six digits", () => {
  assert.equal(isVia("phone"), true);
  assert.equal(isVia("email"), true);
  for (const v of ["google", "passkey", "", null, undefined, ["phone"], { via: "phone" }]) assert.equal(isVia(v), false);
  assert.deepEqual(freshBody("phone", "123456"), { via: "phone", code: "123456" });
  assert.deepEqual(freshBody("email", "000000"), { via: "email", code: "000000" });
  for (const c of ["12345", "1234567", "12345a", " 123456", 123456, null]) assert.equal(freshBody("phone", c), null);
  assert.equal(freshBody("google", "123456"), null); // the API takes Google proof here; the Console sends codes only
});

test("deletedLine: the day sign-in says once", () => {
  assert.equal(deletedLine("22 January 2027"), "Your account is set to be deleted on 22 January 2027. Sign in before then to keep it.");
});
