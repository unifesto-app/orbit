import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { LinkedTicket } from "@orbit/contract";
import { justOf, leaveJust } from "./app/(new)/_ticket/just.ts";
import { againOf, ticketOf } from "./app/(new)/_ticket/ask.ts";
import { againIn, cardOf, codeFirst, DOOR_CLOSES_AFTER, greet, movedOf, nextAt, openOf, paidOf, type Shown, shownOf, spoken, stale, stateOf, till, typeOf, waysOf } from "./app/(new)/_ticket/rules.ts";

// A ticket's page by the clock (docs/design/website/ticket/). Every time is India's.
const ist = (s: string) => `${s}:00+05:30`;
const at = (s: string) => Date.parse(ist(s));
const LINK = "Ab3_-x".padEnd(32, "z");

const PLACE = { venue: "The Courtyard", address: "Road No. 36, Jubilee Hills, Hyderabad", lat: 17.4, lng: 78.4 };
const ticket = (x: Partial<Shown> = {}): Shown => ({
  title: "Friday Night Stand-up", slug: "friday", host: { name: "Punchline Collective", slug: "punchline", verified: true, logo: null }, place: PLACE,
  startsAt: ist("2027-01-01T20:00"), endsAt: ist("2027-01-01T22:00"), photo: "/p.webp", poster: null, minAge: null, quantity: 2, admitted: 0, qr: "orbit:q", code: "7K4MQ2XB",
  type: "Early bird", team: null, teamOpen: 0, paidPaise: 61594, says: null, join: null, ...x,
});
const words = (t: Shown, now: string, just?: Parameters<typeof greet>[2]) => {
  const g = greet(t, at(now), just);
  return [[g.lead, g.word].filter(Boolean).join(" "), g.time].filter(Boolean).join(" / ");
};

test("the title and the card go by the clock and by who is in", () => {
  const cases: [string, number, string, string, boolean, string, string[]][] = [
    // now, in, state, title, the code first on a phone, the card, what can be done
    ["2026-12-30T12:00", 0, "ahead", "See you Fri 1 Jan / 8 to 10 PM", false, "Admits 2. If it won’t scan, read this code out.", ["calendar", "directions"]],
    ["2026-12-31T23:59", 0, "ahead", "See you tomorrow / 8 to 10 PM", false, "Admits 2. If it won’t scan, read this code out.", ["calendar", "directions"]],
    ["2027-01-01T00:00", 0, "near", "See you tonight / 8 to 10 PM", true, "Admits 2. If it won’t scan, read this code out.", ["directions"]],
    ["2027-01-01T19:30", 1, "some", "1 of 2 in", true, "Admits 1 more. If it won’t scan, read this code out.", ["directions"]],
    ["2027-01-01T20:00", 0, "on", "It’s on now / Till 10 PM", true, "Admits 2. If it won’t scan, read this code out.", ["directions"]],
    ["2027-01-01T20:10", 2, "in", "You’re in", false, "Scanned for both of you", ["share"]],
    ["2027-01-01T22:00", 1, "over", "It ended at 10 PM", true, "Admits 1 more. The door can scan it until 1 AM.", []],
    ["2027-01-01T22:00", 0, "over", "It ended at 10 PM", true, "Admits 2. The door can scan it until 1 AM.", []],
    ["2027-01-01T23:00", 2, "in", "You’re in", false, "Scanned for both of you", ["share"]],
    ["2027-01-02T01:00", 1, "over", "It ended at 10 PM", true, "Admits 1 more. The door can scan it until 1 AM.", []],
    ["2027-01-02T01:01", 1, "shut", "That was Fri 1 Jan", false, "1 of 2 went in", ["event", "share"]],
    ["2027-01-09T12:00", 2, "shut", "That was Fri 1 Jan", false, "2 of 2 went in", ["event", "share"]],
  ];
  for (const [now, admitted, state, title, first, card, ways] of cases) {
    const t = ticket({ admitted });
    const c = cardOf(t, at(now));
    assert.equal(stateOf(t, at(now)), state, now);
    assert.equal(words(t, now), title, now);
    assert.equal(codeFirst(stateOf(t, at(now))), first, now);
    assert.equal(c?.kind === "code" ? `${c.admits}. ${c.line}` : c?.kind === "used" ? c.line : c?.kind === "went" ? c.title : null, card, now);
    assert.deepEqual(waysOf(t, at(now)), ways, now);
  }
});

test("the title says the day and the hours as each event has them", () => {
  const on = (startsAt: string, endsAt: string) => ticket({ startsAt: ist(startsAt), endsAt: ist(endsAt) });
  const morning = on("2027-01-02T06:00", "2027-01-02T08:00");
  assert.equal(words(morning, "2026-12-31T12:00"), "See you Sat 2 Jan / 6 to 8 AM");
  assert.equal(words(morning, "2027-01-02T01:00"), "See you today / 6 to 8 AM");
  assert.equal(words(on("2027-01-09T18:30", "2027-01-09T22:00"), "2026-12-31T12:00"), "See you Sat 9 Jan / 6:30 to 10 PM");
  const late = on("2027-01-01T20:00", "2027-01-02T01:00");
  assert.equal(words(late, "2026-12-31T12:00"), "See you tomorrow / 8 PM to 1 AM");
  assert.equal(words(late, "2027-01-02T00:30"), "It’s on now / Till 1 AM");
  assert.equal(words(on("2027-01-01T20:00", "2027-01-02T00:00"), "2027-01-02T00:10"), "It ended at midnight");
  // Past a night of its own: the start alone, and the end under the address
  const two = on("2027-01-16T09:00", "2027-01-17T21:00");
  assert.equal(words(two, "2026-12-31T12:00"), "See you Sat 16 Jan / 9 AM");
  assert.equal(till(two, at("2026-12-31T12:00")), "Till 9 PM on Sunday");
  for (const now of ["2027-01-16T12:00", "2027-01-17T22:00", "2027-01-20T12:00"]) assert.equal(till(two, at(now)), null); // the title says it
  assert.equal(words(two, "2027-01-16T12:00"), "It’s on now / Till 9 PM on Sunday");
  assert.equal(words(two, "2027-01-17T12:00"), "It’s on now / Till 9 PM");
  assert.equal(words(two, "2027-01-20T12:00"), "That was Sat 16 to Sun 17 Jan");
  for (const t of [ticket(), late]) assert.equal(till(t, at("2026-12-31T12:00")), null);
});

test("one that starts just after midnight has its code first from 6 hours before", () => {
  const t = ticket({ startsAt: ist("2027-01-02T00:30"), endsAt: ist("2027-01-02T03:00") });
  assert.equal(stateOf(t, at("2027-01-01T18:29")), "ahead");
  assert.equal(stateOf(t, at("2027-01-01T18:30")), "near");
  assert.equal(words(t, "2027-01-01T18:30"), "See you tomorrow / 12:30 to 3 AM");
});

test("just booked and just claimed are said while it's still to come, and to a phone in its own words", () => {
  const now = at("2026-12-31T18:00");
  assert.deepEqual(greet(ticket(), now, { as: "booked" }), { lead: "Booked, see you", many: "Booked for 2, see you", word: "tomorrow", time: "8 to 10 PM" });
  assert.equal(greet(ticket({ quantity: 1 }), now, { as: "booked" }).many, "Booked, see you");
  assert.equal(words(ticket(), "2026-12-31T18:00", { as: "claimed", from: "Aarav" }), "It’s yours, see you tomorrow / 8 to 10 PM");
  assert.equal(words(ticket(), "2027-01-01T20:30", { as: "booked" }), "It’s on now / Till 10 PM");
  assert.equal(spoken(greet(ticket(), now), "Friday Night Stand-up"), "See you tomorrow, 8 to 10 PM, Friday Night Stand-up");
});

test("what was paid: an amount, whose seat it was while that's news, or nothing to pay", () => {
  assert.equal(paidOf(ticket()), "₹615.94 paid");
  const free = ticket({ paidPaise: null });
  assert.equal(paidOf(free), "Nothing to pay");
  assert.equal(paidOf(free, { as: "claimed", from: "Aarav" }), "From Aarav");
  assert.equal(paidOf(free, { as: "claimed", from: null }), "Nothing to pay");
  assert.equal(paidOf(free, { as: "booked" }), "Nothing to pay");
  assert.equal(typeOf(ticket()), "2 Early bird");
  assert.equal(typeOf(ticket({ type: "Team seat", team: "Late Commit", quantity: 1 })), "Team seat on Late Commit");
  assert.deepEqual([1, 2].map(openOf), ["1 seat open on your team", "2 seats open on your team"]);
});

test("the card: one, two or more people, an age, a saved one, and online", () => {
  const now = at("2027-01-01T20:30");
  const line = (n: number) => (cardOf(ticket({ quantity: n, admitted: n }), now) as { line: string }).line;
  assert.deepEqual([1, 2, 3].map(line), ["Scanned", "Scanned for both of you", "Scanned for all 3 of you"]);
  assert.deepEqual(cardOf(ticket({ minAge: 21 }), now, true), { kind: "code", admits: "Admits 2", line: "No signal, so this is your saved ticket.", age: 21 });
  const online = ticket({ place: null, join: "https://meet.example/x" });
  assert.deepEqual(cardOf(online, at("2026-12-31T12:00")), { kind: "join", title: "Join at 8 PM", line: "It opens the host’s own link.", href: "https://meet.example/x" });
  assert.equal((cardOf(ticket({ place: null }), now) as { title: string }).title, "No link yet");
  for (const late of ["2027-01-01T22:00", "2027-01-03T12:00"]) assert.equal(cardOf(online, at(late)), null);
  assert.deepEqual(waysOf(online, at("2026-12-31T12:00")), ["calendar"]);
});

test("an open page turns at each moment, and never after the last", () => {
  const t = ticket();
  let now = at("2026-12-30T12:00");
  const turns: string[] = [];
  for (let next = nextAt(t, now); next !== null && turns.length < 20; next = nextAt(t, now)) {
    now = next;
    turns.push(new Date(now + 330 * 60_000).toISOString().slice(5, 19));
  }
  assert.deepEqual(turns, ["12-31T00:00:00", "01-01T00:00:00", "01-01T20:00:00", "01-01T22:00:00", "01-02T00:00:00", "01-02T01:00:00"]);
  assert.equal(stateOf(t, now), "shut");
  // One just after midnight turns 6 hours before, when its code comes first
  const late = ticket({ startsAt: ist("2027-01-02T00:30"), endsAt: ist("2027-01-02T03:00") });
  assert.equal(nextAt(late, at("2027-01-01T12:00")), at("2027-01-01T18:30"));
});

test("what moves between two moments of an open page", () => {
  const door = at("2027-01-01T19:30"), three = (admitted: number, says: Shown["says"] = null) => ({ t: ticket({ quantity: 3, admitted, says }), now: door });
  const word = (text: string, when: string) => ({ text, at: ist(when) });
  assert.deepEqual(movedOf(three(0), three(0)), {});
  assert.deepEqual(movedOf(three(0), three(1)), { was: "Admits 3", told: true });
  assert.deepEqual(movedOf(three(1), three(3)), { swapped: true, dims: true, told: true });
  assert.deepEqual(movedOf(three(3), three(2)), { swapped: true, told: true }); // one taken back at the door
  assert.deepEqual(movedOf({ t: ticket(), now: at("2026-12-31T23:59") }, { t: ticket(), now: at("2027-01-01T00:00") }), { swapped: true, told: true });
  assert.deepEqual(movedOf({ t: ticket(), now: at("2027-01-01T19:59") }, { t: ticket(), now: at("2027-01-01T20:00") }), { told: true }); // it starts: heard, with nothing moving
  assert.deepEqual(movedOf(three(0), three(0, word("Gate 2", "2027-01-01T19:00"))), { said: true });
  // An older word takes the place of one that was only for whoever isn't in yet: nobody has just said it
  assert.deepEqual(movedOf(three(0, word("Where are you?", "2027-01-01T19:00")), three(1, word("Doors at 7", "2026-12-31T11:00"))), { was: "Admits 3", told: true });
});

test("it's read again by itself only on the day, till the door closes", () => {
  const day = at("2027-01-01T19:00");
  assert.equal(againIn(ticket(), day, 0), 20_000);
  assert.equal(againIn(ticket({ admitted: 1 }), day, 0), 20_000);
  assert.equal(againIn(ticket({ admitted: 2 }), day, 0), 60_000); // the door can take one back
  for (const [t, now, quiet] of [[ticket(), at("2026-12-31T12:00"), 0], [ticket({ admitted: 2 }), at("2027-01-02T02:00"), 0], [ticket(), at("2027-01-02T02:00"), 0], [ticket(), day, 20 * 60_000], [ticket({ place: null }), day, 0]] as const) assert.equal(againIn(t, now, quiet), null);
  assert.deepEqual([60_000, 60_001].map(stale), [false, true]);
});

test("the page gets what it shows of a ticket, and no more", () => {
  const api = {
    quantity: 2, admitted: 0, onlineLink: "https://meet.example/x", qr: "orbit:q", code: "7K4MQ2XB", ticketType: { name: "Early bird", pricePaise: 29900 }, teamName: null, paidPaise: 61594, hostSays: { text: "Doors at 7", at: ist("2026-12-31T11:00"), id: "x" },
    event: { id: "e1", slug: "friday", title: "Friday", startsAt: ist("2027-01-01T20:00"), endsAt: ist("2027-01-01T22:00"), status: "published", visibility: "link", place: { ...PLACE, address: "", area: "Jubilee Hills", city: "Hyderabad" }, wide: null, poster: "/p.webp", host: { id: "h1", name: "Punchline", slug: "punchline", verified: true, logo: null }, tiers: [{ id: "t" }] },
  } as unknown as LinkedTicket;
  const t = shownOf(api);
  assert.equal(t.host.slug, null); // link-only: its host's page may not be for everyone
  assert.equal(t.join, null); // it has a place, so its online link has no business here
  assert.equal(t.place!.address, "Jubilee Hills, Hyderabad");
  assert.deepEqual(t.says, { text: "Doors at 7", at: ist("2026-12-31T11:00") });
  assert.doesNotMatch(JSON.stringify(t), /"(?:id|tiers|pricePaise|onlineLink)"|meet\.example/);
  const online = (onlineLink: string) => shownOf({ ...api, onlineLink, event: { ...api.event, place: null } }).join;
  assert.equal(online("https://meet.example/x"), "https://meet.example/x");
  for (const bad of ["javascript:alert(1)", "http://meet.example/x", ""]) assert.equal(online(bad), null, bad);
});

test("what the API says of a link, and what the open page hears: only the API's own word ends a ticket", async () => {
  const api = { quantity: 1, admitted: 0, onlineLink: null, qr: "q", code: "c", ticketType: { name: "Seat" }, paidPaise: null, hostSays: null, event: { title: "x", status: "published", visibility: "public", host: { name: "h", slug: "h" }, place: null, startsAt: "", endsAt: "" } };
  const says = (r: object) => async (path: string, body: object) => { asked.push([path, body]); return r as never; };
  const asked: unknown[] = [];
  const no = (status: number) => says({ ok: false, status, error: { error: "x", message: "x" } });
  assert.equal(((await ticketOf(says({ ok: true, data: api }), LINK)) as Shown).type, "Seat");
  assert.deepEqual(asked, [["/public/ticket", { link: LINK }]]);
  assert.equal(await ticketOf(no(404), LINK), "gone");
  for (const status of [0, 429, 500, 502, 503]) assert.equal(await ticketOf(no(status), LINK), null, String(status));
  assert.equal(await ticketOf(says({ ok: true, data: { ...api, event: { ...api.event, status: "cancelled" } } }), LINK), "gone");
  asked.length = 0;
  assert.equal(await ticketOf(says({ ok: true, data: api }), "short"), "gone");
  assert.deepEqual(asked, []); // never asked about

  const t = ticket(), now = () => 7;
  assert.deepEqual(await againOf({ link: LINK }, async () => t, now), { status: 200, say: { now: 7, ticket: t } });
  assert.deepEqual(await againOf({ link: LINK }, async () => "gone", now), { status: 200, say: { gone: true } });
  assert.deepEqual(await againOf({ link: LINK }, async () => null, now), { status: 503 });
  for (const bad of [null, {}, { link: 1 }, { link: "short" }, "x"]) assert.deepEqual(await againOf(bad, async () => "gone", now), { status: 400 });
});

test("the door's hours are the API's own", () => {
  const src = readFileSync(new URL("../../api/src/roles/rules.ts", import.meta.url), "utf8");
  assert.match(src, /export const DOOR_CLOSES_AFTER = 3 \* HOUR;/);
  assert.match(src, /now > e\.endsAt\.getTime\(\) \+ DOOR_CLOSES_AFTER/);
  assert.equal(DOOR_CLOSES_AFTER, 3 * 3600_000);
});

test("the note of a ticket just booked or claimed: that ticket's page alone, for a minute, and junk is none", () => {
  const set: string[] = [];
  const g = globalThis as { document?: unknown };
  g.document = { set cookie(x: string) { set.push(x); } };
  try {
    leaveJust(LINK, { as: "booked" });
    leaveJust(LINK, { as: "claimed", from: "Zoë" });
    leaveJust(LINK, { as: "claimed", from: "x; Path=/" });
    leaveJust("../x; Domain=evil.example", { as: "booked" });
  } finally {
    delete g.document;
  }
  const rest = `; Path=/t/${LINK}; Max-Age=60; SameSite=Strict; Secure`;
  assert.deepEqual(set, [`ob_t=b${rest}`, `ob_t=c.Zo%C3%AB${rest}`, `ob_t=c${rest}`]);
  assert.deepEqual(justOf("b"), { as: "booked" });
  assert.deepEqual(justOf("c.Zoë"), { as: "claimed", from: "Zoë" });
  assert.deepEqual(justOf("c"), { as: "claimed", from: null });
  for (const junk of [undefined, "", "a", "b.Aarav", "c.", "c.<b>x</b>", `c.${"a".repeat(41)}`, "c.You won https://evil.example"]) assert.equal(justOf(junk), null, junk);
});
