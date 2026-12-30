import assert from "node:assert/strict";
import { test } from "node:test";

import { HostOwnership, OWNER_ASK_BLOCKS } from "./hosts.ts";
import { askNote, codeWay, moneyHeld, opensFrom, ownerCant, ownerFirst, ownerView, ownerWaits, ownerWhyWord } from "./owner.ts";

const NOW = Date.parse("2026-12-30T10:50:00Z"); // Wed 30 Dec, 4:20 PM in India
const LATER = "2027-01-06T10:50:00Z";
const isha = { id: "u-isha", name: "Isha Menon" };
const kabir = { id: "u-kabir", name: "Kabir Nair" };
const o = (x: Partial<HostOwnership> = {}): HostOwnership => ({
  state: "none", from: null, to: null, why: null, at: null, until: null, decideFrom: null, mine: false, forMe: false, canStop: false,
  canAsk: false, askBlock: null, askFrom: null, admins: [], lockedUntil: null, handOverFrom: null, ...x,
});
const asked = (x: Partial<HostOwnership> = {}) => o({ state: "asked", from: kabir, to: isha, why: "unreachable", at: "2026-12-30T10:50:00Z", decideFrom: LATER, ...x });

test("each person sees their own side of it", () => {
  assert.equal(ownerView(o(), true), "hand");
  assert.equal(ownerView(o(), false), "ask");
  assert.equal(ownerView(o({ state: "offered", mine: true }), true), "offered");
  assert.equal(ownerView(o({ state: "offered", forMe: true }), false), "offer");
  assert.equal(ownerView(asked({ mine: true }), false), "asked");
  for (const owner of [true, false]) assert.equal(ownerView(asked({ canStop: true }), owner), "stop");
  assert.deepEqual([o(), asked({ mine: true }), o({ forMe: true }), asked({ canStop: true }), undefined].map(ownerWaits), [false, false, true, true, false]);
});

test("from when, by the India day, and by the time on the day itself", () => {
  assert.equal(opensFrom(LATER, NOW), "Wed 6 Jan");
  assert.equal(opensFrom(LATER, Date.parse("2027-01-05T19:00:00Z")), "4:20 PM today"); // past midnight in India
});

test("why the owner can't hand it over", () => {
  const say = (x: Partial<HostOwnership>, status: "live" | "paused" | "archived" | "suspended" = "live", others = 1) => ownerCant(o(x), { owner: true, status, others }, NOW);
  assert.equal(say({ admins: [isha] }), null);
  assert.equal(say({ admins: [isha] }, "paused"), null);
  assert.equal(say({}, "live", 0), "Add another Admin first.");
  assert.equal(say({}), "No other Admin can take it right now.");
  assert.equal(say({ admins: [isha], handOverFrom: LATER }), "This host just changed owner. You can hand it over from Wed 6 Jan.");
  assert.equal(say({}, "archived", 0), "An archived host can’t change owner.");
  assert.match(say({}, "suspended")!, /^Orbit suspended/);
});

test("why an Admin can't ask, for every block, with its day when there is one", () => {
  const say = (askBlock: HostOwnership["askBlock"], askFrom: string | null = null) => ownerCant(o({ askBlock, askFrom }), { owner: false, status: "live", others: 2 }, NOW);
  assert.equal(say(null), null);
  for (const b of OWNER_ASK_BLOCKS) {
    assert.ok(say(b), b);
    assert.doesNotMatch(say(b)!, /null|undefined/);
  }
  assert.equal(say("tooNew", LATER), "You can ask after 30 days as an Admin, from Wed 6 Jan.");
  assert.equal(say("cooldown", LATER), "Your last ask was stopped or declined. You can ask again from Wed 6 Jan.");
  assert.equal(say("tooMany", LATER), "You’ve asked 3 times. You can ask again from Wed 6 Jan.");
});

test("the words name who's there", () => {
  assert.match(askNote("Kabir Nair", 2), /^Kabir and the other Admins are told now/);
  assert.match(askNote("Kabir Nair", 1), /^Kabir and the other Admin are told now/);
  assert.match(askNote(null, 0), /^The owner is told now/);
  assert.equal(ownerFirst(isha), "Isha");
  assert.equal(ownerFirst({ name: null }), "them");
  assert.equal(ownerWhyWord("unreachable", true), "Can’t reach you");
  assert.equal(ownerWhyWord("unreachable", false), "Can’t reach the owner");
});

test("an ask holds payouts and the bank; a change of owner the bank alone; an offer nothing", () => {
  assert.equal(moneyHeld(undefined, NOW), null);
  assert.equal(moneyHeld(o({ state: "offered", mine: true }), NOW), null);
  assert.deepEqual(moneyHeld(asked(), NOW), { title: "Isha Menon asked Orbit to be the owner", line: "Payouts and the bank account are on hold until that’s settled. Orbit decides after Wed 6 Jan.", payouts: true });
  assert.match(moneyHeld(asked({ mine: true }), NOW)!.title, /^You asked/);
  assert.match(moneyHeld(asked({ lockedUntil: "2027-01-02T10:50:00Z" }), NOW)!.line, /from Sat 2 Jan at the earliest\.$/);
  assert.deepEqual(moneyHeld(o({ lockedUntil: LATER }), NOW), { title: "The owner just changed", line: "You can add or change the bank account from Wed 6 Jan.", payouts: false });
  assert.equal(moneyHeld(o({ lockedUntil: LATER }), Date.parse(LATER) + 1), null);
});

test("a code goes to the phone, or while held only to the email, once", () => {
  const s = { phone: "+919876541204", email: "k@example.com", heldUntil: null };
  const phone = { via: "phone", to: s.phone };
  const email = { via: "email", to: s.email };
  assert.deepEqual(codeWay("needsFresh", s, false, NOW), phone);
  assert.deepEqual(codeWay("needsFresh", { ...s, phone: null }, false, NOW), email);
  assert.deepEqual(codeWay("needsFresh", { ...s, heldUntil: LATER }, false, NOW), email);
  assert.deepEqual(codeWay("held", s, false, NOW), email);
  assert.equal(codeWay("held", s, true, NOW), null); // the email came after the hold: the API says till when
  assert.equal(codeWay("held", { ...s, email: null }, false, NOW), null);
  assert.deepEqual(codeWay("needsFresh", { ...s, email: null, heldUntil: LATER }, false, NOW), { why: "You signed in with your number on a new phone. You can do this from Wed 6 Jan." });
  assert.match((codeWay("needsFresh", { phone: null, email: null, heldUntil: null }, false, NOW) as { why: string }).why, /no number or email/);
  assert.equal(codeWay("ownerOpen", s, false, NOW), null);
  assert.equal(codeWay(undefined, s, false, NOW), null);
});
