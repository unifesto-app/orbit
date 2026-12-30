import assert from "node:assert/strict";
import { test } from "node:test";
import type { HostOwnership } from "@orbit/contract";
import { askedRows, ownerCall, ownerDone, ownerNotice, ownerSent, yoursLine } from "./owner.ts";
import { adminRows, type HostTeam } from "./team.ts";

const NOW = Date.parse("2026-12-30T10:50:00Z");
const LATER = "2027-01-06T10:50:00Z";
const isha = { id: "u-isha", name: "Isha Menon" };
const kabir = { id: "u-kabir", name: "Kabir Nair" };
const none: HostOwnership = {
  state: "none", from: null, to: null, why: null, at: null, until: null, decideFrom: null, mine: false, forMe: false, canStop: false,
  canAsk: false, askBlock: null, askFrom: null, admins: [], lockedUntil: null, handOverFrom: null,
};
const offered: HostOwnership = { ...none, state: "offered", from: kabir, to: isha, at: "2026-12-30T10:50:00Z", until: "2027-01-13T10:50:00Z" };
const asked: HostOwnership = { ...none, state: "asked", from: kabir, to: isha, why: "left", at: "2026-12-30T10:50:00Z", decideFrom: LATER };

test("the line over Team and Home: only what waits on the reader", () => {
  assert.equal(ownerNotice(none, "Footlights"), null);
  assert.equal(ownerNotice({ ...offered, mine: true }, "Footlights"), null);
  assert.equal(ownerNotice({ ...asked, mine: true }, "Footlights"), null);
  assert.deepEqual(ownerNotice({ ...asked, canStop: true }, "Footlights"), { view: "stop", title: "Isha Menon asked Orbit to be the owner", line: "Orbit decides after Wed 6 Jan. Payouts and bank account on hold." });
  const n = ownerNotice({ ...offered, forMe: true }, "Footlights")!;
  assert.equal(n.title, "Become the owner of Footlights?");
  assert.match(n.line, /^Kabir Nair offered it to you, until Wed 13 Jan\. You’ll sign/);
});

test("what the reader sent, under the owner's row", () => {
  assert.equal(ownerSent(none), null);
  assert.equal(ownerSent({ ...offered, forMe: true }), null);
  assert.equal(ownerSent({ ...offered, mine: true }), "Waiting for Isha Menon to accept, until Wed 13 Jan");
  assert.match(ownerSent({ ...asked, mine: true })!, /^You asked Orbit to be the owner\. Orbit decides after Wed 6 Jan\./);
});

test("the Admin who asked has the day on their row, and nobody else", () => {
  const team: HostTeam = {
    members: [
      { id: "s1", userId: kabir.id, name: kabir.name, role: "admin", owner: true },
      { id: "s2", userId: isha.id, name: isha.name, role: "admin", owner: false },
      { id: "s3", userId: "u-dev", name: "Dev Rao", role: "admin", owner: false },
    ],
    invites: [],
  };
  const rows = adminRows(team, kabir.id, NOW);
  assert.deepEqual(askedRows(rows, team, asked).map((r) => r.line), ["Owner", "Admin · asked Wed 30 Dec", "Admin"]);
  assert.equal(askedRows(rows, team, offered), rows);
  assert.equal(askedRows(rows, team, undefined), rows);
});

test("what the page says once it landed", () => {
  const say = (does: "accept" | "stop", was: HostOwnership, owner: boolean, now = none) => ownerDone({ does }, was, now, owner, NOW);
  assert.equal(ownerDone({ does: "offer", to: isha.id }, none, offered, true, NOW), "Offered to Isha Menon.");
  assert.equal(say("stop", { ...offered, mine: true }, true), "Withdrawn.");
  assert.equal(say("stop", { ...asked, mine: true }, false), "Withdrawn.");
  assert.equal(say("stop", { ...offered, forMe: true }, false), "You said no.");
  assert.equal(say("stop", { ...asked, canStop: true }, true), "You’re still the owner. Payouts and the bank account are open again.");
  assert.equal(say("stop", { ...asked, canStop: true }, false, { ...none, lockedUntil: LATER }), "Kabir is still the owner. Payouts are open again, and the bank account from Wed 6 Jan.");
  assert.equal(yoursLine({ ...none, lockedUntil: LATER }, false, NOW), "You can add or change the bank account from Wed 6 Jan.");
  assert.match(yoursLine({ ...none, lockedUntil: LATER }, true, NOW), /in Orbit Play Partner/);
});

test("the action takes only the four steps, checked by the contract", () => {
  const to = "3f2c9a52-6a0e-4a63-9b52-0f0b7f3b2c11";
  assert.deepEqual(ownerCall("h", { does: "offer", to }), { method: "POST", path: "/hosts/h/owner", body: { to } });
  assert.deepEqual(ownerCall("h", { does: "ask", why: "left", to }), { method: "POST", path: "/hosts/h/owner/ask", body: { why: "left" } });
  assert.deepEqual(ownerCall("h", { does: "accept" }), { method: "POST", path: "/hosts/h/owner/accept" });
  assert.deepEqual(ownerCall("h", { does: "stop" }), { method: "DELETE", path: "/hosts/h/owner" });
  for (const bad of [null, undefined, "stop", {}, { does: "undo" }, { does: "offer", to: "x" }, { does: "ask", why: "bored" }]) assert.equal(ownerCall("h", bad), null);
});
