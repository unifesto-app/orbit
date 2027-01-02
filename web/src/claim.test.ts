import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { ClaimOffer } from "@orbit/contract";
import { claimOf } from "./app/(new)/_claim/ask.ts";
import { isLink } from "./app/(new)/_claim/link.ts";
import { isNo, offerOf, sayOf, whyOf } from "./app/(new)/_claim/rules.ts";
import { MAYBE_YOURS } from "./app/(new)/_claim/words.ts";

// A claim link's page (docs/design/website/ticket/claim-*).
const ist = (s: string) => `${s}:00+05:30`;
const NOW = Date.parse(ist("2026-12-31T18:30"));
const api = (x: Partial<ClaimOffer> = {}, e: object = {}) =>
  ({
    from: "Aarav", whole: false, ticketType: { name: "Early bird" }, minAge: null, team: null,
    event: { id: "e1", slug: "friday", title: "Friday Night Stand-up", status: "published", startsAt: ist("2027-01-01T20:00"), endsAt: ist("2027-01-01T22:00"), publishedAt: null, tiers: [], wide: "/w.webp", poster: "/p.webp", place: { venue: "The Courtyard", address: "Road No. 36", area: "Jubilee Hills", city: "Hyderabad", lat: null, lng: null }, host: { name: "Punchline" }, ...e },
    ...x,
  }) as unknown as ClaimOffer;
const offer = (x: Partial<ClaimOffer> = {}, e: object = {}) => offerOf(api(x, e), NOW);

test("what's offered: a seat, a whole ticket, a place on a team, and a friend with no name", () => {
  assert.deepEqual(sayOf(offer(), false), { title: "Aarav has a seat for you", letters: "A", note: "Nothing to pay. You’ll sign in first, and Aarav will see your name." });
  assert.equal(sayOf(offer(), true).note, "Nothing to pay. Aarav will see your name.");
  assert.equal(sayOf(offer({ whole: true }), true).title, "Aarav has a ticket for you");
  const team = offer({ team: "Late Commit" });
  assert.deepEqual(sayOf(team, false), { title: "Join Late Commit", letters: "LC", note: "Nothing to pay. You’ll sign in first, and Aarav and the team will see your name." });
  assert.deepEqual(sayOf(offer({ from: null }), true), { title: "A friend has a seat for you", letters: null, note: "Nothing to pay. Your friend will see your name." });
});

test("the event, as the page shows it, and no more", () => {
  const o = offer();
  assert.deepEqual(o.event, { id: "e1", title: "Friday Night Stand-up", slug: "friday", when: "Tomorrow, 8 to 10 PM", venue: "The Courtyard", address: "Road No. 36", photo: "/w.webp" });
  assert.deepEqual([offer({}, { place: null }).event.venue, offer({}, { place: null }).event.address, offer({}, { wide: null }).event.photo], ["Online", "", "/p.webp"]);
  assert.equal(offer({}, { startsAt: ist("2027-01-16T09:00"), endsAt: ist("2027-01-17T21:00") }).event.when, "Sat 16 Jan, 9 AM to 9 PM on Sunday");
});

test("each answer that ends it has its own title, line and way on", () => {
  const why = (no: Parameters<typeof whyOf>[1]["no"], o = offer(), x = {}) => {
    const w = whyOf(o, { no, ...x });
    return [w.title, w.line, w.way.label, "href" in w.way ? w.way.href : null];
  };
  const hack = offer({ team: "Late Commit" }, { slug: "hack" });
  assert.deepEqual(why("yours"), ["This is your own link", "Send it to a friend, and the seat is theirs.", "Share it", null]);
  assert.deepEqual(why("booked", offer(), { mine: "x".repeat(32) }), ["Already booked", "You already have a ticket for this. Aarav can still give this seat to someone else.", "See my ticket", `/t/${"x".repeat(32)}`]);
  assert.deepEqual(why("booked", offer({ whole: true, from: null })), ["Already booked", "You already have a ticket for this. Your friend can still give this ticket to someone else.", "See my ticket", "/account"]);
  assert.deepEqual(why("runsIt", hack), ["You’re running this hackathon", "Hosts can’t join a team in their own hackathon.", "See the event", "/event/hack"]);
  assert.deepEqual(why("onTeam", hack), ["Already on a team", "To join Late Commit, leave your team in the Orbit app first.", "Get the app", "/app"]);
  assert.deepEqual(why("tooYoung", offer({ minAge: 18 })), ["For people 18 and over", "Your account says you’re under 18.", "What else is on", "/explore"]);
  assert.equal(why("tooYoung", offer({ minAge: 21 }))[0], "For people 21 and over");
  assert.equal(why("tooYoung", offer({ minAge: 18 }), { unsaid: true })[1], "This event is for people 18 and over.");
});

// The page's words stand in for the API's by its codes, so a new one, or one that changes, is seen here.
test("every answer the API gives a claim is one the page knows", () => {
  const src = readFileSync(new URL("../../api/src/claims.ts", import.meta.url), "utf8");
  const claim = src.slice(src.indexOf('app.post("/me/claims"'));
  const codes = [...claim.matchAll(/fail\(c, (\d+), "(\w+)"/g)].map((m) => [Number(m[1]), m[2]!] as const);
  assert.deepEqual([...new Set(codes.map(([, e]) => e))].sort(), ["booked", "notFound", "onTeam", "runsIt", "tooYoung", "yours"]);
  for (const [status, error] of codes) assert.ok(isNo(status, error), error);
  for (const [status, error] of [[500, "server"], [0, "offline"], [429, "tooMany"], [500, "booked"], [404, "toString"]] as const) assert.ok(!isNo(status, error), error);
  assert.ok(src.includes(MAYBE_YOURS.replaceAll("’", "'")));
});

test("claiming: what comes of each answer, and the ticket they have for it already", async () => {
  const LINK = "Ab3_-x".padEnd(32, "z"), MINE = "m".repeat(32);
  const held = (x: object = {}) => ({ event: { id: "e1" }, status: "confirmed", link: MINE, from: null, ...x });
  const no = (status: number, error: string, message = "It's no.") => ({ ok: false, status, error: { error, message } });
  const run = async (answer: object | "out", tickets: object[] | "out" = [], me: object = { dob: "1999-04-12" }, link: unknown = LINK) => {
    const asked: string[] = [];
    const call = async (method: string, path: string, body?: object) => { asked.push(`${method} ${path}${body ? ` ${JSON.stringify(body)}` : ""}`); return (path === "/me/claims" ? answer : path === "/me" ? { ok: true, data: me } : tickets === "out" ? "out" : { ok: true, data: { upcoming: tickets, past: [] } }) as never; };
    return [await claimOf(call as never, link, "e1"), asked] as const;
  };
  assert.deepEqual(await run({ ok: true, data: { link: MINE } }), [{ go: MINE }, [`POST /me/claims {"link":"${LINK}"}`]]);
  assert.deepEqual((await run({ ok: true, data: { link: null } }))[0], { go: null });
  assert.deepEqual((await run("out"))[0], { out: true });
  assert.deepEqual((await run(no(0, "offline", "Can't reach Orbit right now.")))[0], { said: "Can’t reach Orbit right now." });
  assert.deepEqual((await run(no(500, "booked")))[0], { said: "It’s no." }); // the code alone isn't the answer
  for (const code of ["yours", "runsIt", "onTeam"] as const) assert.deepEqual(await run(no(409, code)), [{ no: code }, [`POST /me/claims {"link":"${LINK}"}`]]);
  assert.deepEqual((await run(no(409, "booked"), [held({ event: { id: "other" } }), held()]))[0], { no: "booked", mine: MINE });
  assert.deepEqual((await run(no(409, "booked"), "out"))[0], { no: "booked", mine: undefined });
  // It closed as they tapped
  assert.deepEqual((await run(no(404, "notFound")))[0], { no: "notFound", mine: undefined });
  assert.deepEqual((await run(no(404, "notFound"), [held()]))[0], { no: "notFound", mine: MINE });
  assert.deepEqual((await run(no(404, "notFound"), [held({ from: { name: "Rohan" } })]))[0], { go: MINE, before: true }); // whose it is isn't this page's to say
  for (const gone of [held({ status: "cancelled" }), held({ link: null })]) assert.deepEqual((await run(no(404, "notFound"), [gone]))[0], { no: "notFound", mine: undefined });
  assert.deepEqual((await run(no(403, "tooYoung")))[0], { no: "tooYoung", unsaid: false });
  assert.deepEqual((await run(no(403, "tooYoung"), [], { dob: null }))[0], { no: "tooYoung", unsaid: true });
  assert.deepEqual(await run({ ok: true, data: { link: MINE } }, [], {}, "short"), [{ no: "notFound" }, []]); // never asked about
});

test("only the API's own kind of link is ever asked about", () => {
  assert.ok(isLink("Ab3_-x".padEnd(32, "z")));
  for (const bad of ["", "x".repeat(31), "x".repeat(33), "../".padEnd(32, "x"), null, undefined, { link: "x" }]) assert.ok(!isLink(bad), String(bad));
});
