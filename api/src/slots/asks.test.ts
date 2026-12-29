import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { testApp } from "../testkit.ts";
import { bookings, events, hosts, staffGrants, stationClaims, venueAsks, venues } from "../db/schema.ts";
import { confirmHold } from "./hold.ts";
import { ASKS_PER_HOUR } from "./asks.ts";

// An event at an Orbit venue (plan NB31, B51), against a real database: Gachibowli Runners ask Kickoff Arena to hold both
// pitches for the Sunday Run Club, 6 to 8 AM tomorrow. The clock starts at 6:20 PM India time.
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(6_000_000 + ++n * 17).padStart(9, "0")}`;
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, IST = 330 * MIN;
const iso = (ms: number) => new Date(ms).toISOString();

type U = { p: string; access: string; refresh: string; me: { id: string } };

async function world() {
  const t = await testApp();
  const join = async (name: string): Promise<U> => {
    const p = phone();
    t.tick(30_000);
    assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
    const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
    const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
    assert.equal(s.body.step, "signedIn");
    return { p, ...s.body };
  };
  // Access tokens last 15 minutes and some tests move the clock past the start: renew on a 401.
  const as = (u: U) => async (m: string, path: string, body?: unknown) => {
    let r = await t.call(m, path, body, u.access);
    if (r.status === 401) {
      const n = await t.call("POST", "/auth/refresh", { refresh: u.refresh });
      u.access = n.body.access; u.refresh = n.body.refresh;
      r = await t.call(m, path, body, u.access);
    }
    return r;
  };
  const venueAdmin = await join("Asha Rao");
  const desk = await join("Dev Nair");
  const runner = await join("Kiran Rao"); // the event host's Admin
  const stranger = await join("Sam Stranger");
  const player = await join("Meera Pillai");
  const host = async (u: U, name: string, kind: string) => {
    const r = await as(u)("POST", "/hosts", { name, kind, city: "Hyderabad" });
    assert.equal(r.status, 201);
    return r.body.id as string;
  };
  const V = await host(venueAdmin, "Kickoff Arena", "venue");
  const H = await host(runner, "Gachibowli Runners", "other");
  const inv = await as(venueAdmin)("POST", `/hosts/${V}/team`, { to: desk.p, role: "desk" });
  assert.equal((await as(desk)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  t.tick(((66_000_000 - ((t.now() + IST) % DAY)) + DAY) % DAY); // 6:20 PM India time
  const setup = await as(venueAdmin)("PUT", `/venues/${V}`, { address: "Plot 9, Gachibowli", area: "Gachibowli", lat: 17.44, lng: 78.35, deskPhone: "+914012345678", week: Array(7).fill([6, 24]) });
  assert.equal(setup.status, 201);
  const station = async (body: object) => {
    const r = await as(venueAdmin)("POST", `/venues/${V}/stations`, { pricePaise: 120000, tile: "sports", ...body });
    assert.equal(r.status, 201);
    return r.body.id as string;
  };
  const football = await station({ name: "5-a-side football", unit: "pitch", count: 2 });
  const box = await station({ name: "Box cricket", unit: "box", count: 1 });
  const start = t.now() + 11 * HOUR + 40 * MIN; // 6 AM tomorrow
  const end = start + 2 * HOUR;
  // A draft with its day and hours, ready to publish but for the venue.
  const event = async (title = "Sunday Run Club") => {
    const e = await as(runner)("POST", `/hosts/${H}/events`, { title, category: "sports" });
    assert.equal(e.status, 201);
    assert.equal((await as(runner)("PATCH", `/events/${e.body.id}`, { startsAt: iso(start), endsAt: iso(end) })).status, 200);
    await t.db.update(events).set({ poster: "https://api.test/media/events/x.webp" }).where(eq(events.id, e.body.id));
    assert.equal((await as(runner)("POST", `/events/${e.body.id}/tickets`, { name: "Runner", pricePaise: 0 })).status, 201);
    return e.body.id as string;
  };
  const both = [`${football}:1`, `${football}:2`];
  const ask = (id: string, unitIds = both, u = runner) => as(u)("PUT", `/events/${id}/venue-ask`, { venueHostId: V, unitIds });
  const answer = (askId: string, yes: boolean, u = venueAdmin) => as(u)("POST", `/venues/${V}/events/${askId}/${yes ? "accept" : "decline"}`, yes ? undefined : { reason: "Pitch resurfacing" });
  const blocks = async (askId: string) => (await t.db.select().from(stationClaims).where(eq(stationClaims.askId, askId))).filter((r) => r.status === "paid");
  const hold = (stationId: string, count = 1) => as(player)("POST", `/venues/${V}/holds`, { stationId, start: iso(start), hours: 1, count });
  const publish = (id: string) => as(runner)("POST", `/events/${id}/publish`);
  // Bookings and blocks never above the station's count at any step.
  const invariant = async (sid: string, cnt: number) => {
    const rows = (await t.db.select().from(stationClaims).where(eq(stationClaims.stationId, sid)))
      .filter((r) => ["paid", "checked_in", "freed", "ended"].includes(r.status) || (r.status === "held" && r.holdEndsAt! > new Date(t.now())));
    for (let at = start - HOUR; at < end + HOUR; at += 30 * MIN)
      assert.ok(rows.filter((r) => r.startsAt.getTime() <= at && at < r.endsAt.getTime()).reduce((s, r) => s + r.count, 0) <= cnt, `over at ${iso(at)}`);
  };
  return { t, as, join, host, venueAdmin, desk, runner, stranger, player, V, H, football, box, start, end, event, both, ask, answer, blocks, hold, publish, invariant };
}

test("ask, then publish waits for the venue's yes; accept blocks the pitches for players", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event("Run Club 2");
    const r = await w.ask(id);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const a = r.body.venueAsk;
    assert.equal(a.status, "asked");
    assert.equal(a.venueName, "Kickoff Arena");
    assert.deepEqual(a.units.map((u: { name: string }) => u.name), ["Pitch 1", "Pitch 2"]);
    assert.deepEqual([a.startsAt, a.endsAt], [iso(w.start), iso(w.end)]);
    assert.deepEqual([r.body.place.venue, r.body.place.area, r.body.place.city], ["Kickoff Arena", "Gachibowli", "Hyderabad"]);
    assert.ok(t.notices.some((x) => x.kind === "venueAsked" && "userId" in x.to && x.to.userId === w.venueAdmin.me.id));
    assert.equal((await w.as(w.runner)("GET", `/events/${id}`)).body.venueAsk.status, "asked");

    // Publish waits.
    const early = await w.publish(id);
    assert.equal(early.status, 409);
    assert.deepEqual(early.body.missing, ["venue"]);

    // The venue's list.
    const list = await w.as(w.venueAdmin)("GET", `/venues/${w.V}/events`);
    assert.equal(list.status, 200);
    assert.equal(list.body[0].id, a.id);
    assert.deepEqual([list.body[0].event.title, list.body[0].event.hostName], ["Run Club 2", "Gachibowli Runners"]);
    assert.equal((await w.as(w.desk)("GET", `/venues/${w.V}/events`)).status, 404);

    // Yes: both pitches blocked over the hours; a player can't hold one.
    const yes = await w.answer(a.id, true);
    assert.equal(yes.status, 200, JSON.stringify(yes.body));
    assert.equal(yes.body.status, "held");
    const b = await w.blocks(a.id);
    assert.deepEqual(b.map((x) => [x.stationId, x.count, x.kind, x.startsAt.getTime(), x.endsAt.getTime()]), [[w.football, 2, "block", w.start, w.end]]);
    assert.equal((await w.hold(w.football)).status, 409);
    assert.equal((await w.hold(w.box)).status, 201); // not asked for
    // The counter's day and week read the block as the event's, by its title; a player's hold isn't one.
    const day = (await w.as(w.desk)("GET", `/venues/${w.V}/day?at=${iso(w.start)}`)).body;
    assert.deepEqual(day.claims.map((x: any) => [x.kind, x.why, x.event]).sort(), [["block", "Run Club 2", true], ["booking", null, undefined]]);
    const week = (await w.as(w.desk)("GET", `/venues/${w.V}/week?from=${new Date(w.start + 5.5 * HOUR).toISOString().slice(0, 10)}`)).body;
    assert.deepEqual(week.days[0].claims, day.claims);
    assert.ok(t.notices.some((x) => x.kind === "venueAccepted" && "userId" in x.to && x.to.userId === w.runner.me.id));
    // A second yes changes nothing.
    const again = await w.answer(a.id, true);
    assert.equal(again.status, 409);
    assert.equal(again.body.error, "notAsked");

    const pub = await w.publish(id);
    assert.equal(pub.status, 200, JSON.stringify(pub.body));
    assert.equal(pub.body.venueAsk.status, "held");
    // A published event the venue holds keeps its hours and place.
    const move = await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: iso(w.start + HOUR), endsAt: iso(w.end + HOUR) });
    assert.equal(move.status, 409);
    assert.equal(move.body.error, "venueHeld");
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { title: "Sunday Run Club" })).status, 200); // the rest edits
    // A published event's ask stays: no new ask, no withdrawing.
    assert.equal((await w.ask(id)).body.error, "notDraft");
    assert.equal((await w.as(w.runner)("DELETE", `/events/${id}/venue-ask`)).body.error, "notDraft");
    // The venue's own counter can't lift it, nor archive or cut the pitches under it.
    const blk = (await w.blocks(a.id))[0]!;
    assert.equal((await w.as(w.desk)("DELETE", `/venues/${w.V}/blocks/${blk.id}`)).body.error, "eventHold");
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { count: 1 })).body.error, "eventHold");
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { archived: true })).body.error, "eventHold");
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { count: 3 })).status, 200); // more is fine

    // Cancelling frees the pitches.
    assert.equal((await w.as(w.runner)("POST", `/events/${id}/cancel`, { reason: "Rain" })).status, 200);
    assert.equal((await w.blocks(a.id)).length, 0);
    assert.equal((await t.db.select().from(venueAsks).where(eq(venueAsks.id, a.id)))[0]!.status, "ended");
    assert.equal((await w.hold(w.football)).status, 201);
  } finally {
    await t.close();
  }
});

test("refusals: units taken, no hours, not a venue, a closed venue, and who may ask or answer", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    // The box is booked from 6 AM.
    await t.db.insert(stationClaims).values({ stationId: w.box, kind: "booking", status: "paid", count: 1, startsAt: new Date(w.start), endsAt: new Date(w.start + HOUR), userId: w.player.me.id });
    const taken = await w.ask(id, [`${w.football}:1`, `${w.box}:1`]);
    assert.equal(taken.status, 409);
    assert.equal(taken.body.message, "Box cricket is taken then. Pick other hours or fewer.");
    assert.equal((await w.ask(id, [`${w.football}:3`])).body.error, "badUnits"); // only 2 pitches
    // Not a venue, or not live.
    const notVenue = await w.as(w.runner)("PUT", `/events/${id}/venue-ask`, { venueHostId: w.H, unitIds: w.both });
    assert.equal(notVenue.status, 404);
    await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, w.V));
    assert.equal((await w.ask(id)).body.error, "venueClosed");
    await t.db.update(hosts).set({ status: "live" }).where(eq(hosts.id, w.V));
    // No hours yet.
    const bare = await w.as(w.runner)("POST", `/hosts/${w.H}/events`, { title: "No date" });
    assert.equal((await w.ask(bare.body.id)).body.error, "noTime");
    // Only the event host's Admins ask.
    assert.equal((await w.ask(id, w.both, w.stranger)).status, 404);
    assert.equal((await w.ask(id, w.both, w.venueAdmin)).status, 404);
    // Only the venue's Admins answer: not its Desk, not the asker, not a stranger.
    const a = (await w.ask(id)).body.venueAsk;
    for (const u of [w.desk, w.runner, w.stranger]) assert.equal((await w.answer(a.id, true, u)).status, 404);
    assert.equal((await w.answer(a.id, false, w.desk)).status, 404);
    assert.equal((await w.blocks(a.id)).length, 0);
  } finally {
    await t.close();
  }
});

test("decline, withdraw and asking again", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const first = (await w.ask(id)).body.venueAsk;
    // A new ask replaces one still asked.
    t.tick(1000);
    const second = (await w.ask(id, [`${w.football}:1`])).body.venueAsk;
    assert.notEqual(second.id, first.id);
    assert.equal((await t.db.select().from(venueAsks).where(eq(venueAsks.id, first.id)))[0]!.status, "withdrawn");
    assert.equal((await w.answer(first.id, true)).body.error, "notAsked");

    const no = await w.answer(second.id, false);
    assert.equal(no.status, 200);
    assert.equal(no.body.status, "declined");
    assert.ok(t.notices.some((x) => x.kind === "venueDeclined" && x.data?.reason === "Pitch resurfacing"));
    assert.equal((await w.as(w.runner)("GET", `/events/${id}`)).body.venueAsk.status, "declined");
    assert.deepEqual((await w.publish(id)).body.missing, ["venue"]);

    // Ask again, held, then withdrawn: the pitches are free again, and publish waits once more.
    t.tick(1000);
    const third = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.answer(third.id, true)).status, 200);
    assert.equal((await w.hold(w.football)).status, 409);
    const out = await w.as(w.runner)("DELETE", `/events/${id}/venue-ask`);
    assert.equal(out.status, 200);
    assert.equal(out.body.venueAsk.status, "withdrawn");
    assert.equal((await w.blocks(third.id)).length, 0);
    assert.equal((await w.hold(w.football)).status, 201);
    assert.equal((await w.as(w.runner)("DELETE", `/events/${id}/venue-ask`)).status, 404); // nothing live
    assert.deepEqual((await w.publish(id)).body.missing, ["venue"]);
    // Moving the event elsewhere lets it publish.
    const elsewhere = { venue: "Botanical Garden", address: "Kondapur", area: "Kondapur", city: "Hyderabad", lat: null, lng: null, placeId: null };
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { place: elsewhere })).status, 200);
    assert.equal((await w.publish(id)).status, 200);
  } finally {
    await t.close();
  }
});

test("new hours on a draft end the hold", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.answer(a.id, true)).status, 200);
    const r = await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: iso(w.start + HOUR), endsAt: iso(w.end + HOUR) });
    assert.equal(r.status, 200);
    assert.equal(r.body.venueAsk.status, "ended");
    assert.equal((await w.blocks(a.id)).length, 0);
    assert.equal((await w.hold(w.football)).status, 201);
    assert.deepEqual((await w.publish(id)).body.missing, ["venue"]);
    // The same hours sent back change nothing.
    const b = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: iso(w.start + HOUR) })).body.venueAsk.status, "asked");
    assert.equal(b.startsAt, iso(w.start + HOUR));
  } finally {
    await t.close();
  }
});

test("two yeses at once block once; a player's booking racing a yes never double-books", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    const [x, y] = await Promise.all([w.answer(a.id, true), w.answer(a.id, true)]);
    assert.deepEqual([x.status, y.status].sort(), [200, 409]);
    assert.equal((await w.blocks(a.id)).length, 1);
    await w.invariant(w.football, 2);

    // A fresh ask for both pitches, raced by a player holding one.
    const id2 = await w.event("Run Club 2");
    assert.equal((await w.as(w.runner)("DELETE", `/events/${id}/venue-ask`)).status, 200);
    t.tick(1000);
    const b = (await w.ask(id2)).body.venueAsk;
    const [yes, held] = await Promise.all([w.answer(b.id, true), w.hold(w.football)]);
    assert.equal([yes.status === 200, held.status === 201].filter(Boolean).length, 1, `${yes.status} ${held.status}`);
    await w.invariant(w.football, 2);
  } finally {
    await t.close();
  }
});

test("free when asked isn't free when answered: units taken, a station archived or cut, a lapsed hold confirmed after", async () => {
  const w = await world();
  const { t } = w;
  try {
    // Booked between the ask and the yes.
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    const [late] = await t.db.insert(stationClaims).values({ stationId: w.football, kind: "booking", status: "paid", count: 1, startsAt: new Date(w.start + HOUR), endsAt: new Date(w.start + 2 * HOUR), userId: w.player.me.id }).returning();
    const no = await w.answer(a.id, true);
    assert.equal(no.body.error, "taken");
    assert.equal((await w.blocks(a.id)).length, 0);
    await t.db.delete(stationClaims).where(eq(stationClaims.id, late!.id));
    // The pitches cut to one, then archived, between the ask and the yes.
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { count: 1 })).status, 200);
    assert.equal((await w.answer(a.id, true)).body.error, "taken");
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { count: 2, archived: true })).status, 200);
    assert.equal((await w.answer(a.id, true)).body.error, "taken");
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { archived: false })).status, 200);

    // A player's hold lapses, the venue says yes, then the money lands late: the slot is gone.
    const h = await w.hold(w.football, 1);
    assert.equal(h.status, 201);
    t.tick(11 * MIN);
    assert.equal((await w.answer(a.id, true)).status, 200);
    const paid = await t.db.transaction((tx) => confirmHold(tx, h.body.id, t.now()));
    assert.deepEqual(paid, { ok: false, error: "full" });
    await w.invariant(w.football, 2);
  } finally {
    await t.close();
  }
});

test("an ask over a live hold, a walk-in, the venue's own block or another event's hold is refused", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const one = [`${w.box}:1`];
    // A player's live hold.
    assert.equal((await w.as(w.player)("POST", `/venues/${w.V}/holds`, { stationId: w.box, start: new Date(w.start).toISOString(), hours: 1, count: 1 })).status, 201);
    assert.equal((await w.ask(id, one)).body.error, "taken");
    await t.db.delete(stationClaims).where(eq(stationClaims.stationId, w.box));
    for (const kind of ["walkin", "block"] as const) {
      await t.db.insert(stationClaims).values({ stationId: w.box, kind, status: kind === "walkin" ? "checked_in" : "paid", count: 1, startsAt: new Date(w.start + HOUR), endsAt: new Date(w.end) });
      assert.equal((await w.ask(id, one)).body.error, "taken", kind);
      await t.db.delete(stationClaims).where(eq(stationClaims.stationId, w.box));
    }
    // Another event's hold.
    const other = await w.event("Cricket Morning");
    const held = (await w.ask(other, one)).body.venueAsk;
    assert.equal((await w.answer(held.id, true)).status, 200);
    assert.equal((await w.ask(id, one)).body.error, "taken");
    // On a draft the venue holds, the same hours can't be asked again until withdrawn.
    assert.equal((await w.ask(other, one)).body.error, "held");
  } finally {
    await t.close();
  }
});

test("a place change or a cleared time ends the ask; after the start the venue can't say yes but can say no", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    (await w.ask(id));
    const elsewhere = { venue: "Botanical Garden", address: "Kondapur", area: "Kondapur", city: "Hyderabad", lat: null, lng: null, placeId: null };
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { place: elsewhere })).body.venueAsk.status, "ended");
    t.tick(1000);
    (await w.ask(id));
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: null, endsAt: null })).body.venueAsk.status, "ended");

    // Two asks, then the clock passes the start.
    assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: new Date(w.start).toISOString(), endsAt: new Date(w.end).toISOString() })).status, 200);
    t.tick(1000);
    const a = (await w.ask(id, [`${w.football}:1`])).body.venueAsk;
    const id2 = await w.event("Second");
    const b = (await w.ask(id2, [`${w.football}:2`])).body.venueAsk;
    t.tick(w.start - t.now() + MIN);
    assert.equal((await w.answer(a.id, true)).body.error, "started");
    assert.equal((await w.answer(b.id, false)).status, 200);
    // The list keeps asks whose hours are still running, and drops them once they end.
    assert.deepEqual((await w.as(w.venueAdmin)("GET", `/venues/${w.V}/events`)).body.map((x: { id: string }) => x.id), [a.id]);
    t.tick(w.end - t.now());
    assert.deepEqual((await w.as(w.venueAdmin)("GET", `/venues/${w.V}/events`)).body, []);
  } finally {
    await t.close();
  }
});

test("the venue lets a hold go: blocks freed, the host told, publish waits again", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${a.id}/release`, {})).body.error, "notHeld");
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await w.as(w.desk)("POST", `/venues/${w.V}/events/${a.id}/release`, {})).status, 404);
    const r = await w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${a.id}/release`, { reason: "Flooded" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.status, "declined");
    assert.equal((await w.blocks(a.id)).length, 0);
    assert.equal((await w.hold(w.football)).status, 201);
    assert.ok(t.notices.some((x) => x.kind === "venueDeclined" && x.data?.reason === "Flooded" && "userId" in x.to && x.to.userId === w.runner.me.id));
    assert.deepEqual((await w.publish(id)).body.missing, ["venue"]);
  } finally {
    await t.close();
  }
});

test("a published event keeps its hold; a finished ask stays; no body is no reason", async () => {
  const w = await world();
  const { t } = w;
  const release = (askId: string, body?: unknown) => w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${askId}/release`, body);
  const decline = (askId: string, body?: unknown) => w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${askId}/decline`, body);
  const status = async (askId: string) => (await t.db.select().from(venueAsks).where(eq(venueAsks.id, askId)))[0]!.status;
  const told = (askId: string) => t.notices.filter((x) => x.kind === "venueDeclined" && x.data?.askId === askId).length;
  try {
    // Published with the venue's yes: release is refused, and nothing changes.
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await w.publish(id)).status, 200);
    const r = await release(a.id);
    assert.equal(r.status, 409);
    assert.equal(r.body.error, "published");
    assert.equal(r.body.message, "This event is live, so the hold stays. Ask Orbit to change it.");
    assert.equal(await status(a.id), "held");
    assert.equal((await w.blocks(a.id)).length, 1);
    assert.equal(told(a.id), 0);

    // A malformed reason is still refused; no body at all is no reason, on a draft's release and on a decline.
    const id2 = await w.event("Run Club 2");
    const b = (await w.ask(id2, [`${w.box}:1`])).body.venueAsk;
    assert.equal((await w.answer(b.id, true)).status, 200);
    assert.equal((await release(b.id, { reason: 7 })).status, 400);
    const off = await release(b.id);
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(off.body.status, "declined");
    assert.equal((await w.blocks(b.id)).length, 0);
    assert.ok(t.notices.some((x) => x.kind === "venueDeclined" && x.data?.askId === b.id && !("reason" in x.data!)));
    t.tick(1000);
    const c = (await w.ask(id2, [`${w.box}:1`])).body.venueAsk;
    assert.equal((await decline(c.id, { reason: "" })).status, 400);
    const no = await decline(c.id);
    assert.equal(no.status, 200, JSON.stringify(no.body));
    assert.equal(no.body.status, "declined");

    // After the hours end, neither an open ask nor a held one changes.
    const id3 = await w.event("Third");
    t.tick(1000);
    const d = (await w.ask(id3, [`${w.box}:1`])).body.venueAsk;
    t.tick(w.end - t.now());
    const late = await decline(d.id, { reason: "Late" });
    assert.deepEqual([late.status, late.body.error, late.body.message], [409, "over", "Those hours are over, so there's nothing to change."]);
    assert.equal(await status(d.id), "asked");
    assert.equal((await release(a.id)).body.error, "over");
    assert.equal(await status(a.id), "held");
  } finally {
    await t.close();
  }
});

test("broken bodies and long reasons are refused; a draft's hold is over at its end, not a millisecond before", async () => {
  const w = await world();
  const { t } = w;
  const raw = (askId: string, what: string, body: string) =>
    t.app.request(`/venues/${w.V}/events/${askId}/${what}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", authorization: `Bearer ${w.venueAdmin.access}` },
      body,
    });
  const go = (askId: string, what: string, body?: unknown) => w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${askId}/${what}`, body);
  try {
    const id = await w.event();
    const a = (await w.ask(id, [`${w.football}:1`])).body.venueAsk;
    const id2 = await w.event("Run Club 2");
    const b = (await w.ask(id2, [`${w.football}:2`])).body.venueAsk;
    for (const what of ["decline", "release"]) {
      const r = await raw(a.id, what, "{reason:");
      assert.equal(r.status, 400, what);
      assert.equal(((await r.json()) as { error: string }).error, "invalid");
      assert.equal((await go(a.id, what, { reason: "x".repeat(301) })).status, 400, what);
    }
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await w.answer(b.id, true)).status, 200);

    // A millisecond before the end both still answer; at the end a draft's hold is over.
    t.tick(w.end - t.now() - 1);
    assert.equal((await go(a.id, "release")).status, 200);
    t.tick(1);
    const late = await go(b.id, "release");
    assert.deepEqual([late.status, late.body.error], [409, "over"]);
    assert.equal((await w.blocks(b.id)).length, 1);
  } finally {
    await t.close();
  }
});

test("an open ask can be declined a millisecond before its end", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    t.tick(w.end - t.now() - 1);
    assert.equal((await w.answer(a.id, false)).status, 200);
  } finally {
    await t.close();
  }
});

test("a release racing a publish: one of them wins, never a live event with nothing held", async () => {
  const w = await world();
  const { t } = w;
  try {
    for (const title of ["Race 1", "Race 2", "Race 3"]) {
      const id = await w.event(title);
      t.tick(1000);
      const a = (await w.ask(id)).body.venueAsk;
      assert.equal((await w.answer(a.id, true)).status, 200);
      const [rel, pub] = await Promise.all([w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${a.id}/release`), w.publish(id)]);
      assert.equal([rel.status === 200, pub.status === 200].filter(Boolean).length, 1, `${rel.status} ${pub.status}`);
      if (pub.status === 200) {
        assert.equal(rel.body.error, "published");
        assert.equal((await w.blocks(a.id)).length, 1);
        assert.equal((await w.as(w.runner)("POST", `/events/${id}/cancel`, { reason: "Next race" })).status, 200);
      } else {
        assert.deepEqual(pub.body.missing, ["venue"]);
        assert.equal((await w.blocks(a.id)).length, 0);
      }
    }
  } finally {
    await t.close();
  }
});

test("staff cancelling the event in Galaxy frees the hold", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await w.publish(id)).status, 200);
    const st = await w.join("Staff Person");
    await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
    const r = await w.as(st)("POST", `/galaxy/events/${id}/cancel`, { reason: "The venue closed" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.venueAsk.status, "ended");
    assert.equal((await w.blocks(a.id)).length, 0);
  } finally {
    await t.close();
  }
});

test("who: another venue's Admin, the host's non-Admin and a stranger are refused; a host may ask its own venue", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const a = (await w.ask(id)).body.venueAsk;
    // Another venue's Admin, on their own venue's path or this one's.
    const other = await w.join("Other Venue Admin");
    const O = await w.host(other, "Turf Park", "venue");
    assert.equal((await w.as(other)("POST", `/venues/${O}/events/${a.id}/accept`)).status, 404);
    assert.equal((await w.answer(a.id, true, other)).status, 404);
    assert.equal((await w.as(w.stranger)("GET", `/venues/${w.V}/events`)).status, 404);
    assert.equal((await w.as(w.stranger)("DELETE", `/events/${id}/venue-ask`)).status, 404);
    // Crew on the event isn't an Admin.
    const inv = await w.as(w.runner)("POST", `/events/${id}/team`, { to: w.stranger.p, role: "crew" });
    assert.equal(inv.status, 201, JSON.stringify(inv.body));
    assert.equal((await w.as(w.stranger)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
    assert.equal((await w.as(w.stranger)("DELETE", `/events/${id}/venue-ask`)).status, 404);
    assert.equal((await w.ask(id, w.both, w.stranger)).status, 404);
    // A paused venue can't say yes, as it takes no bookings.
    await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, w.V));
    assert.equal((await w.answer(a.id, true)).body.error, "hostClosed");
    await t.db.update(hosts).set({ status: "live" }).where(eq(hosts.id, w.V));
    // The venue's own event, at its own pitches.
    const own = await w.as(w.venueAdmin)("POST", `/hosts/${w.V}/events`, { title: "Kickoff Cup", category: "sports" });
    assert.equal((await w.as(w.venueAdmin)("PATCH", `/events/${own.body.id}`, { startsAt: new Date(w.start + 3 * HOUR).toISOString(), endsAt: new Date(w.end + 3 * HOUR).toISOString() })).status, 200);
    const mine = await w.ask(own.body.id, w.both, w.venueAdmin);
    assert.equal(mine.status, 200, JSON.stringify(mine.body));
    assert.equal((await w.answer(mine.body.venueAsk.id, true)).status, 200);
  } finally {
    await t.close();
  }
});

test("two asks at once leave one live ask; the ask cap", async () => {
  const w = await world();
  const { t } = w;
  try {
    const id = await w.event();
    const [x, y] = await Promise.all([w.ask(id), w.ask(id, [`${w.football}:1`])]);
    assert.deepEqual([x.status, y.status], [200, 200]);
    const live = (await t.db.select().from(venueAsks).where(eq(venueAsks.eventId, id))).filter((r) => r.status === "asked");
    assert.equal(live.length, 1);
    // Past the cap in an hour, refused; an hour on, allowed again.
    for (let i = 2; i < ASKS_PER_HOUR; i++) assert.equal((await w.ask(id)).status, 200);
    const over = await w.ask(id);
    assert.equal(over.status, 429);
    t.tick(HOUR);
    assert.equal((await w.ask(id)).status, 200);
  } finally {
    await t.close();
  }
});

// ---------- API25: an event stays its venue's until it really goes elsewhere ----------

type W = Awaited<ReturnType<typeof world>>;
const at9 = { venue: "Kickoff Arena", address: "Plot 9, Gachibowli", area: "Gachibowli", city: "Hyderabad", lat: 17.44, lng: 78.35, placeId: null as string | null };
const botanical = { venue: "Botanical Garden", address: "Kondapur", area: "Kondapur", city: "Hyderabad", lat: null, lng: null, placeId: null };
const setup = (w: W, over: object = {}) =>
  w.as(w.venueAdmin)("PUT", `/venues/${w.V}`, { address: at9.address, area: at9.area, lat: at9.lat, lng: at9.lng, deskPhone: "+914012345678", week: Array(7).fill([6, 24]), ...over });
const place = (w: W, id: string, p: object | null, more: object = {}) => w.as(w.runner)("PATCH", `/events/${id}`, { place: p, ...more });
const release = (w: W, askId: string) => w.as(w.venueAdmin)("POST", `/venues/${w.V}/events/${askId}/release`);
const heldEvent = async (w: W, title?: string, units?: string[]) => {
  const id = await w.event(title);
  w.t.tick(1000);
  const a = (await w.ask(id, units)).body.venueAsk;
  assert.equal((await w.answer(a.id, true)).status, 200);
  return { id, askId: a.id as string };
};
// Whether Publish waits for the venue: the event's own read, the host's list and the publish route must all say so.
const waits = async (w: W, id: string, want: boolean, why: string) => {
  assert.equal((await w.as(w.runner)("GET", `/events/${id}`)).body.venueWaits, want, why);
  const list = (await w.as(w.runner)("GET", `/hosts/${w.H}/events`)).body;
  assert.deepEqual(list.drafts.find((e: { id: string }) => e.id === id).missing, want ? ["venue"] : [], why);
  if (!want) return;
  const r = await w.publish(id);
  assert.deepEqual([r.status, r.body.missing], [409, ["venue"]], why);
};

test("the venue's new address, then a release, doesn't free Publish; nor does the host's edit of the address", async () => {
  const w = await world();
  try {
    const one = await heldEvent(w);
    await waits(w, one.id, false, "held");
    assert.equal((await setup(w, { address: "Plot 10, Gachibowli" })).status, 200);
    await waits(w, one.id, false, "held, the venue's address changed");
    assert.equal((await release(w, one.askId)).status, 200);
    await waits(w, one.id, true, "released after a new address");

    const two = await heldEvent(w, "Run Club 2");
    const r = await place(w, two.id, { ...at9, address: "Plot 9, Gachibowl" });
    assert.deepEqual([r.status, r.body.venueAsk.status, r.body.venueWaits], [200, "ended", true]);
    assert.equal((await w.blocks(two.askId)).length, 0);
    await waits(w, two.id, true, "one character of the address");
    // Asked again and accepted, it publishes.
    w.t.tick(1000);
    const again = await w.ask(two.id);
    assert.equal(again.body.venueWaits, true);
    assert.equal((await w.answer(again.body.venueAsk.id, true)).status, 200);
    await waits(w, two.id, false, "held again");
    const pub = await w.publish(two.id);
    assert.deepEqual([pub.status, pub.body.venueWaits], [200, false]);
  } finally {
    await w.t.close();
  }
});

test("what keeps an event at its venue, and what takes it away", async () => {
  const w = await world();
  try {
    assert.equal((await setup(w, { placeId: "kickoff-1" })).status, 200);
    const cases: [string, object | null, boolean, object?][] = [
      ["name in other case, spaces and marks", { ...at9, venue: " KICKOFF-arena. ", address: "Elsewhere Road" }, true],
      ["the venue's placeId under another name", { ...at9, venue: "The Turf", placeId: "kickoff-1" }, true],
      ["the same name with its own placeId", { ...at9, placeId: "kickoff-2" }, false],
      ["the same name in another city, no placeId", { ...at9, address: "Beach Road", area: "RK Beach", city: "Visakhapatnam" }, false],
      ["the venue's placeId in another city", { ...at9, city: "Visakhapatnam", placeId: "kickoff-1" }, false],
      ["a real move", botanical, false],
      ["a neighbour at the same address", { ...at9, venue: "Kickoff Cafe", placeId: "cafe-1" }, false],
      ["no place", null, false],
      ["online only", null, false, { online: true, onlineLink: "https://meet.example/run" }],
    ];
    for (const [why, p, stays, more] of cases) {
      const id = await w.event(why);
      w.t.tick(HOUR); // past the ask cap
      assert.equal((await w.ask(id)).status, 200, why);
      const r = await place(w, id, p, more);
      assert.deepEqual([r.status, r.body.venueAsk.status, r.body.venueWaits], [200, "ended", stays], why);
      if (stays) await waits(w, id, true, why);
      else if (p || more) assert.equal((await w.publish(id)).status, 200, why);
      else assert.deepEqual((await w.publish(id)).body.missing, ["where"], why);
    }
    // The venue renamed: the event's own copy of the old name still counts.
    const id = await w.event("Renamed");
    w.t.tick(HOUR);
    assert.equal((await w.ask(id)).status, 200);
    await w.t.db.update(hosts).set({ name: "Arena K" }).where(eq(hosts.id, w.V));
    assert.equal((await place(w, id, { ...at9, address: "Plot 9A" })).body.venueWaits, true);
    assert.equal((await place(w, id, { ...at9, venue: "arena k" })).body.venueWaits, true);
  } finally {
    await w.t.close();
  }
});

test("a live event's hold and a draft's together: a cut below both waits on the draft's", async () => {
  const w = await world();
  try {
    const cut = () => w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { count: 1 });
    const live = await heldEvent(w, "Live", [`${w.football}:1`]);
    assert.equal((await w.publish(live.id)).status, 200);
    const draft = await heldEvent(w, "Draft", [`${w.football}:2`]);
    assert.equal((await cut()).body.message, "An event held here needs more than 1 then. Let it go in Events first.");
    assert.equal((await release(w, draft.askId)).status, 200);
    assert.equal((await cut()).status, 200); // the live one fits, counted once
  } finally {
    await w.t.close();
  }
});

test("moving away and back waits for the venue again; a venue never asked doesn't", async () => {
  const w = await world();
  try {
    const { id } = await heldEvent(w);
    assert.equal((await place(w, id, botanical)).body.venueWaits, false);
    assert.equal((await place(w, id, { ...botanical, address: "Kondapur Road" })).body.venueWaits, false); // still elsewhere
    assert.equal((await place(w, id, { ...at9, venue: "kickoff arena" })).body.venueWaits, true);
    await waits(w, id, true, "back");
    w.t.tick(1000);
    const a = (await w.ask(id)).body.venueAsk;
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await w.publish(id)).status, 200);
    const never = await w.event("Never asked");
    assert.equal((await place(w, never, at9)).body.venueWaits, false);
  } finally {
    await w.t.close();
  }
});

test("a decline, a withdrawal, new hours and a repeat all leave Publish waiting, and so does a copy", async () => {
  const w = await world();
  try {
    const no = await w.event("Declined");
    assert.equal((await w.answer((await w.ask(no)).body.venueAsk.id, false)).status, 200);
    await waits(w, no, true, "declined");

    const back = await heldEvent(w, "Withdrawn");
    const del = await w.as(w.runner)("DELETE", `/events/${back.id}/venue-ask`);
    assert.deepEqual([del.status, del.body.venueWaits], [200, true]);
    await waits(w, back.id, true, "withdrawn");

    const later = await heldEvent(w, "Later");
    const r = await w.as(w.runner)("PATCH", `/events/${later.id}`, { endsAt: iso(w.end + HOUR) });
    assert.deepEqual([r.body.venueAsk.status, r.body.venueWaits], ["ended", true]);
    await waits(w, later.id, true, "new hours");
    const rep = await w.as(w.runner)("PUT", `/events/${later.id}/repeat`, { every: "week", count: 3 });
    assert.deepEqual([rep.status, rep.body.venueWaits], [200, true], JSON.stringify(rep.body));
    await waits(w, later.id, true, "repeating");
    // Moved elsewhere the repeat publishes, and none of its dates is the venue's.
    assert.equal((await w.as(w.runner)("PATCH", `/events/${later.id}/rest`, { place: botanical })).status, 200);
    assert.equal((await w.publish(later.id)).status, 200);
    const [src] = await w.t.db.select().from(events).where(eq(events.id, later.id));
    const dates = await w.t.db.select().from(events).where(eq(events.seriesId, src!.seriesId!));
    assert.deepEqual(dates.map((d) => d.venueHostId), [null, null, null]);

    // A copy never asked, and waits for a yes of its own; taken elsewhere it doesn't.
    const copy = await w.as(w.runner)("POST", `/events/${back.id}/copy`);
    assert.deepEqual([copy.status, copy.body.venueAsk, copy.body.venueWaits], [201, null, true]);
    const cid = copy.body.id as string;
    assert.equal((await w.as(w.runner)("PATCH", `/events/${cid}`, { startsAt: iso(w.start), endsAt: iso(w.end) })).status, 200);
    await w.t.db.update(events).set({ poster: "https://api.test/media/events/x.webp" }).where(eq(events.id, cid));
    assert.equal((await place(w, cid, { ...at9, address: "Plot 9A" })).body.venueWaits, true);
    await waits(w, cid, true, "a copy");
    w.t.tick(1000);
    assert.equal((await w.answer((await w.ask(cid)).body.venueAsk.id, true)).status, 200);
    assert.equal((await w.publish(cid)).status, 200);
    const away = (await w.as(w.runner)("POST", `/events/${back.id}/copy`)).body.id as string;
    assert.equal((await place(w, away, botanical)).body.venueWaits, false);
  } finally {
    await w.t.close();
  }
});

test("a published event's hold stands in the way of shorter hours, fewer pitches, archiving and pausing; a draft's only of its station", async () => {
  const w = await world();
  const { t } = w;
  const station = (body: object) => w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, body);
  const act = (what: string) => w.as(w.venueAdmin)("POST", `/hosts/${w.V}/${what}`);
  const late = Array(7).fill([10, 24]);
  try {
    const { id, askId } = await heldEvent(w);
    // A draft's: the hours and pausing are allowed, then put back; its station waits for the venue to let it go.
    assert.equal((await setup(w, { week: late })).status, 200);
    assert.equal((await setup(w)).status, 200);
    const draftHeld = async () => {
      for (const [change, words] of [[{ count: 1 }, "An event held here needs more than 1 then. Let it go in Events first."], [{ archived: true }, "An event is held on this station. Let it go in Events first."]] as const) {
        const r = await station(change);
        assert.deepEqual([r.status, r.body.error, r.body.message], [409, "eventHold", words]);
      }
    };
    await draftHeld();
    for (const what of ["pause", "resume", "archive", "restore"]) assert.equal((await act(what)).status, 200, what);
    await t.db.update(hosts).set({ status: "live" }).where(eq(hosts.id, w.V));

    assert.equal((await w.publish(id)).status, 200);
    const [blk] = await w.blocks(askId);
    const line = "Sunday Run Club, 2 × 5-a-side football, 6:00 AM to 8:00 AM.";
    for (const [r, why] of [[await setup(w, { week: late }), "the old hours"], [await station({ count: 1 }), "more than 1"], [await station({ archived: true }), "this station kind"]] as const) {
      assert.deepEqual([r.status, r.body.error, r.body.message], [409, "eventHold", `1 live event needs ${why}. Ask its host or Orbit to cancel it first: ${line}`]);
      assert.deepEqual(r.body.bookings, [{ id: blk!.id, stationId: w.football, who: "Sunday Run Club", count: 2, start: iso(w.start), end: iso(w.end) }]);
    }
    const entry = { kind: "slot", id: askId, name: "Sunday Run Club", startsAt: iso(w.start), endsAt: iso(w.end), booked: 2 };
    for (const what of ["pause", "archive"]) {
      const r = await act(what);
      assert.deepEqual([r.status, r.body.error, r.body.bookings, r.body.more, r.body.lastEndsAt], [409, "busy", [entry], 0, iso(w.end)], what);
    }
    // With a player's booking beside it, both are named.
    await t.db.insert(stationClaims).values({ stationId: w.box, kind: "booking", status: "paid", count: 1, startsAt: new Date(w.start), endsAt: new Date(w.start + HOUR), userId: w.player.me.id });
    const both = await setup(w, { week: late });
    assert.equal(both.body.error, "inTheWay");
    assert.match(both.body.message, /^1 booking and 1 live event need the old hours\. Cancel and refund each booking, and ask each event's host or Orbit to cancel it first: /);
    assert.deepEqual(both.body.bookings.map((b: { who: string }) => b.who).sort(), ["Meera Pillai", "Sunday Run Club"]);
    await t.db.delete(stationClaims).where(eq(stationClaims.stationId, w.box));

    // Cancelled by its host, nothing stands in the way.
    assert.equal((await w.as(w.runner)("POST", `/events/${id}/cancel`, { reason: "Rain" })).status, 200);
    assert.equal((await setup(w, { week: late })).status, 200);
    // Another draft's hold, let go: the cut and the archive go through.
    const next = await heldEvent(w, "Run Club 2");
    await draftHeld();
    assert.equal((await release(w, next.askId)).status, 200);
    assert.equal((await station({ count: 1 })).status, 200);
    assert.equal((await station({ archived: true })).status, 200);
    assert.equal((await act("pause")).status, 200);
  } finally {
    await t.close();
  }
});

test("a hold already outside the venue's hours doesn't block other changes to them", async () => {
  const w = await world();
  try {
    const { id } = await heldEvent(w);
    assert.equal((await setup(w, { week: Array(7).fill([10, 24]) })).status, 200); // a draft's: allowed
    assert.equal((await w.publish(id)).status, 200);
    assert.equal((await setup(w, { week: Array(7).fill([10, 24]), cutoffMinutes: 60 })).status, 200);
    assert.equal((await setup(w, { week: Array(7).fill([10, 23]) })).status, 200);
    assert.equal((await setup(w)).status, 200); // open for it again
    assert.equal((await setup(w, { week: Array(7).fill([10, 24]) })).body.error, "eventHold");
  } finally {
    await w.t.close();
  }
});

test("closing counts every hold past the three shown, and the venue's own booked event once", async () => {
  const w = await world();
  const { t } = w;
  try {
    // Its own event at its own pitches, with a guest.
    const as = w.as(w.venueAdmin);
    const own = (await as("POST", `/hosts/${w.V}/events`, { title: "Kickoff Cup", category: "sports" })).body.id as string;
    await as("PATCH", `/events/${own}`, { startsAt: iso(w.start), endsAt: iso(w.end) });
    await t.db.update(events).set({ poster: "https://api.test/media/events/x.webp" }).where(eq(events.id, own));
    const tier = (await as("POST", `/events/${own}/tickets`, { name: "Player", pricePaise: 0 })).body.id as string;
    const a = (await w.ask(own, [`${w.box}:1`], w.venueAdmin)).body.venueAsk;
    assert.equal((await w.answer(a.id, true)).status, 200);
    assert.equal((await as("POST", `/events/${own}/publish`)).status, 200);
    const closing = async () => (await as("GET", `/hosts/${w.V}/closing`)).body;
    assert.deepEqual((await closing()).bookings.map((b: any) => [b.kind, b.name, b.booked]), [["slot", "Kickoff Cup", 1]]);
    const bk = await w.as(w.player)("POST", `/events/${own}/book`, { ticketTypeId: tier, quantity: 1 });
    assert.ok(bk.status < 300, JSON.stringify(bk.body));
    const one = await closing();
    assert.deepEqual([one.bookings.map((b: any) => [b.kind, b.id, b.booked]), one.more], [[["event", own, 1]], 0]);

    // Three more, one after another, on the pitches.
    for (let i = 1; i <= 3; i++) {
      const id = await w.event(`Run ${i}`);
      assert.equal((await w.as(w.runner)("PATCH", `/events/${id}`, { startsAt: iso(w.start + 2 * i * HOUR), endsAt: iso(w.end + 2 * i * HOUR) })).status, 200);
      const x = (await w.ask(id)).body.venueAsk;
      assert.equal((await w.answer(x.id, true)).status, 200);
      assert.equal((await w.publish(id)).status, 200);
    }
    const all = await closing();
    assert.deepEqual([all.bookings.map((b: any) => b.name), all.more, all.lastEndsAt], [["Kickoff Cup", "Run 1", "Run 2"], 1, iso(w.end + 6 * HOUR)]);
  } finally {
    await t.close();
  }
});

test("the migration's backfill finds the venue of events that asked before it", async () => {
  const w = await world();
  const { t } = w;
  try {
    const other = await w.join("Other Venue Admin");
    const O = await w.host(other, "Turf Park", "venue");
    await t.db.insert(venues).values({ hostId: O, address: "Elsewhere", area: "Kondapur", lat: 17.4, lng: 78.3, placeId: "turf-1", deskPhone: "+914012345678", week: Array(7).fill([6, 24]) });
    const units = [{ id: `${w.football}:1`, name: "Pitch 1" }];
    const make = async (title: string, at: Partial<typeof events.$inferInsert>, asks: [string, "asked" | "held" | "declined" | "withdrawn" | "ended", number][]) => {
      const id = await w.event(title);
      await t.db.update(events).set({ ...at9, ...at }).where(eq(events.id, id));
      for (const [venueHostId, status, ago] of asks)
        await t.db.insert(venueAsks).values({ eventId: id, venueHostId, units, startsAt: new Date(w.start), endsAt: new Date(w.end), status, askedBy: w.runner.me.id, askedAt: new Date(t.now() - ago) });
      return id;
    };
    const want = new Map([
      [await make("Declined, address changed", { venue: "KICKOFF ARENA", address: "Plot 1" }, [[w.V, "declined", 0]]), w.V],
      [await make("Held, the venue renamed since", { venue: "Old Kickoff" }, [[w.V, "held", 0]]), w.V],
      [await make("By place id", { venue: "The Turf", placeId: "turf-1" }, [[w.V, "ended", 5], [O, "ended", 0]]), O],
      [await make("The live one of two at one instant", {}, [[O, "withdrawn", 0], [w.V, "asked", 0]]), w.V],
      [await make("Moved away", { venue: "Botanical Garden" }, [[w.V, "ended", 0]]), null],
      [await make("At the venue before last", {}, [[w.V, "ended", 5], [O, "ended", 0]]), null],
      [await make("Another place of the same name", { venue: "Turf Park", placeId: "turf-2" }, [[O, "declined", 0]]), null],
      [await make("The same name in another city", { city: "Visakhapatnam" }, [[w.V, "declined", 0]]), null],
      [await make("Cancelled", { status: "cancelled", cancelledAt: new Date(t.now()) }, [[w.V, "ended", 0]]), w.V],
      [await make("Never asked", {}, []), null],
    ]);
    // The UPDATE is the migration's last statement, found by its name so it still runs once renumbered.
    const dir = new URL("../../drizzle/", import.meta.url);
    const file = readFileSync(new URL(readdirSync(dir).find((f) => f.endsWith("_venue_binding.sql"))!, dir), "utf8");
    await t.db.execute(sql.raw(file.split("--> statement-breakpoint").at(-1)!));
    for (const e of await t.db.select().from(events)) assert.equal(e.venueHostId, want.get(e.id), e.title);
  } finally {
    await t.close();
  }
});

test("the venue pauses or archives before publish: refused while it holds; archived for good, nothing to wait for", async () => {
  const w = await world();
  const act = (what: string) => w.as(w.venueAdmin)("POST", `/hosts/${w.V}/${what}`);
  try {
    const { id } = await heldEvent(w);
    for (const [shut, open] of [["pause", "resume"], ["archive", "restore"]] as const) {
      assert.equal((await act(shut)).status, 200);
      const r = await w.publish(id);
      assert.deepEqual([r.status, r.body.error, r.body.message], [409, "venueClosed", "Kickoff Arena isn't taking events right now."], shut);
      assert.equal((await act(open)).status, 200);
    }
    // Racing: the pause sees the live event, or the publish sees the pause.
    for (let i = 0; i < 3; i++) {
      const e = await heldEvent(w, `Race ${i}`, [`${w.box}:1`]);
      const [p, pub] = await Promise.all([act("pause"), w.publish(e.id)]);
      assert.deepEqual([p.status, pub.status].sort(), [200, 409], `${p.status} ${pub.status}`);
      if (p.status === 200) assert.equal((await act("resume")).status, 200);
      const del = pub.status === 200 ? await w.as(w.runner)("POST", `/events/${e.id}/cancel`, { reason: "Next" }) : await w.as(w.runner)("DELETE", `/events/${e.id}/venue-ask`);
      assert.equal(del.status, 200);
    }

    const no = await w.event("Declined");
    w.t.tick(HOUR);
    assert.equal((await w.answer((await w.ask(no, [`${w.box}:1`])).body.venueAsk.id, false)).status, 200);
    const copy = (await w.as(w.runner)("POST", `/events/${no}/copy`)).body.id as string;
    assert.equal((await act("pause")).status, 200);
    await waits(w, no, true, "paused");
    assert.equal((await act("archive")).status, 200);
    await waits(w, no, false, "archived");
    assert.equal((await w.as(w.runner)("GET", `/events/${copy}`)).body.venueWaits, false);
    assert.equal((await w.publish(no)).status, 200);
  } finally {
    await w.t.close();
  }
});

test("a live event can't move onto the venue that isn't holding it; one there already corrects its address", async () => {
  const w = await world();
  const { t } = w;
  const slugOf = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!.slug;
  const words = "Kickoff Arena isn't holding these hours, so a live event can't move there.";
  try {
    const id = await w.event();
    assert.equal((await w.answer((await w.ask(id)).body.venueAsk.id, false)).status, 200);
    assert.equal((await place(w, id, botanical)).status, 200);
    assert.equal((await w.publish(id)).status, 200);
    const slug = await slugOf(id);
    const r = await place(w, id, at9, { slug: "run-club-new-link" });
    assert.deepEqual([r.status, r.body.error, r.body.message], [409, "venueNotHeld", words]);
    assert.equal(await slugOf(id), slug);
    const s = await w.as(w.runner)("PATCH", `/events/${id}/rest`, { place: at9 });
    assert.deepEqual([s.status, s.body.error, s.body.eventId], [409, "venueNotHeld", id]);
    assert.ok(s.body.message.endsWith(`: ${words}`), s.body.message);
    assert.equal(await slugOf(id), slug);
    assert.equal((await place(w, id, { ...botanical, address: "Kondapur Road" })).status, 200);
    // Live there from before the column (the backfill's): it stays, and its address can change.
    await t.db.update(events).set({ ...at9, venueHostId: w.V }).where(eq(events.id, id));
    assert.equal((await place(w, id, { ...at9, address: "Plot 9A" })).status, 200);
    assert.equal((await t.db.select().from(events).where(eq(events.id, id)))[0]!.venueHostId, w.V);
  } finally {
    await t.close();
  }
});

test("an archived host's live event doesn't trap the venue", async () => {
  const w = await world();
  try {
    const { id, askId } = await heldEvent(w);
    assert.equal((await w.publish(id)).status, 200);
    assert.equal((await release(w, askId)).body.error, "published");
    assert.equal((await w.as(w.runner)("POST", `/hosts/${w.H}/archive`)).status, 200);
    assert.equal((await w.as(w.venueAdmin)("GET", `/hosts/${w.V}/closing`)).body.busy, false);
    assert.equal((await setup(w, { week: Array(7).fill([10, 24]) })).status, 200);
    assert.equal((await w.as(w.venueAdmin)("POST", `/hosts/${w.V}/pause`)).status, 200);
    // Its station waits for the release, as with a draft's hold: now the venue can.
    const archive = () => w.as(w.venueAdmin)("PATCH", `/venues/${w.V}/stations/${w.football}`, { archived: true });
    assert.equal((await archive()).body.message, "An event is held on this station. Let it go in Events first.");
    assert.equal((await release(w, askId)).status, 200);
    assert.equal((await w.blocks(askId)).length, 0);
    assert.equal((await archive()).status, 200);
  } finally {
    await w.t.close();
  }
});

test("unpublished by staff, the hold can be let go and publish waits; two live events in the way are both named", async () => {
  const w = await world();
  const { t } = w;
  try {
    const one = await heldEvent(w, "Run 1", [`${w.football}:1`]);
    const two = await heldEvent(w, "Run 2", [`${w.football}:2`]);
    for (const e of [one, two]) assert.equal((await w.publish(e.id)).status, 200);
    const r = await setup(w, { week: Array(7).fill([10, 24]) });
    assert.equal(r.body.error, "eventHold");
    assert.match(r.body.message, /^2 live events need the old hours\. Ask their hosts or Orbit to cancel them first: Run \d, 1 × 5-a-side football, 6:00 AM to 8:00 AM; Run \d, /);
    assert.equal(r.body.bookings.length, 2);

    const st = await w.join("Staff Person");
    await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
    const un = await w.as(st)("POST", `/galaxy/events/${one.id}/unpublish`, { reason: "Wrong poster" });
    assert.deepEqual([un.status, un.body.venueWaits], [200, false], JSON.stringify(un.body));
    assert.equal((await release(w, one.askId)).status, 200);
    await waits(w, one.id, true, "unpublished, then released");
  } finally {
    await t.close();
  }
});

test("a restored host's live event is a draft again unless its venue is open and still holds it", async () => {
  const w = await world();
  const { t } = w;
  const host = (what: string) => w.as(w.runner)("POST", `/hosts/${w.H}/${what}`);
  const venue = (what: string) => w.as(w.venueAdmin)("POST", `/hosts/${w.V}/${what}`);
  const row = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
  try {
    const gone = await heldEvent(w, "Let go", [`${w.football}:1`]);
    const kept = await heldEvent(w, "Kept", [`${w.football}:2`]);
    const other = await w.event("Elsewhere");
    assert.equal((await place(w, other, botanical)).status, 200);
    for (const id of [gone.id, kept.id, other]) assert.equal((await w.publish(id)).status, 200);
    const tier = async (id: string) => (await w.as(w.runner)("GET", `/events/${id}/tickets`)).body[0].id as string;
    const book = async (id: string, ticketTypeId: string) => (await w.as(w.stranger)("POST", `/events/${id}/book`, { ticketTypeId, quantity: 1 })).status;
    const [goneTier, keptTier] = [await tier(gone.id), await tier(kept.id)];
    const first = (await row(gone.id)).publishedAt;

    assert.equal((await host("archive")).status, 200);
    assert.equal(await book(gone.id, goneTier), 404); // nobody books while it's archived
    assert.equal((await release(w, gone.askId)).status, 200);
    assert.equal((await host("restore")).status, 200);
    assert.deepEqual([(await row(gone.id)).status, (await row(kept.id)).status, (await row(other)).status], ["draft", "published", "published"]);
    assert.deepEqual((await row(gone.id)).publishedAt, first); // as Galaxy's unpublish keeps it
    await waits(w, gone.id, true, "restored");
    assert.equal(await book(gone.id, goneTier), 404);
    assert.equal((await w.blocks(kept.askId)).length, 1);

    // The venue closes meanwhile, its hold still standing.
    assert.equal((await host("archive")).status, 200);
    assert.equal((await venue("pause")).status, 200);
    assert.equal((await host("restore")).status, 200);
    assert.equal((await row(kept.id)).status, "draft");
    assert.equal((await venue("resume")).status, 200);
    assert.equal((await w.publish(kept.id)).status, 200);
    assert.equal(await book(kept.id, keptTier), 201);

    // Racing a release: never live with nothing held.
    await t.db.delete(bookings).where(eq(bookings.eventId, kept.id));
    assert.equal((await host("archive")).status, 200);
    const [back, rel] = await Promise.all([host("restore"), release(w, kept.askId)]);
    assert.equal(back.status, 200);
    assert.equal((await row(kept.id)).status, rel.status === 200 ? "draft" : "published");
  } finally {
    await t.close();
  }
});

test("archived, then suspended by staff, is archived still: for the venue and for the event's host", async () => {
  const w = await world();
  const { t } = w;
  const suspended = (id: string, liftTo: "archived" | "live") => t.db.update(hosts).set({ status: "suspended", liftTo }).where(eq(hosts.id, id));
  try {
    const no = await w.event("Declined");
    assert.equal((await w.answer((await w.ask(no, [`${w.box}:1`])).body.venueAsk.id, false)).status, 200);
    await suspended(w.V, "live");
    await waits(w, no, true, "suspended");
    await suspended(w.V, "archived");
    await waits(w, no, false, "archived, then suspended");
    await t.db.update(hosts).set({ status: "live", liftTo: null }).where(eq(hosts.id, w.V));

    const { id, askId } = await heldEvent(w, "Live");
    assert.equal((await w.publish(id)).status, 200);
    await suspended(w.H, "live");
    assert.equal((await release(w, askId)).body.error, "published");
    await suspended(w.H, "archived");
    assert.equal((await w.as(w.venueAdmin)("GET", `/hosts/${w.V}/closing`)).body.busy, false);
    assert.equal((await release(w, askId)).status, 200);
  } finally {
    await t.close();
  }
});
