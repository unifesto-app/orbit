import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { count, eq } from "drizzle-orm";
import type { EventCard, Me, PlaceCard, PublicEvent, PublicSlots, Ticket } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { events, hosts, payments, stationClaims, stations, ticketTypes, users } from "../db/schema.ts";
import { earningsOf } from "../payments/galaxy.ts";
import { razorpay } from "../payments/razorpay.ts";
import { settle } from "../payments/routes.ts";
import { DEMO_HOSTS } from "./review-events.ts";
import { reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";

// What Orbit's App Review account finds on Home and in Search (auth/review-events.ts), and that nobody else does.

const CODE = "481203";
const [ORBIT, LAUNCH] = ["orbit-review@example.com", "launch-review@example.com"];
const review = reviewFrom(CODE, `${ORBIT},${LAUNCH}`)!;
const device = { name: "iPhone", client: "app" as const };
const DAY = 86_400_000;
const TITLES = DEMO_HOSTS.flatMap((h) => h.events.map((e) => e.title)).sort();

let orders = 0;
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const out = String(url).endsWith("/orders") ? { id: `order_${++orders}`, amount: body.amount, receipt: body.receipt } : { items: [] };
  return new Response(JSON.stringify(out), { headers: { "content-type": "application/json" } });
}) as typeof fetch;

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => {
  t = await testApp({ review, razorpay: razorpay({ keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests", fetch: fakeFetch }) });
  await seedReview(t.db, review, t.now());
});
after(() => t?.close());

const signIn = async (to = ORBIT) => {
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to });
  return (await t.call("POST", "/auth/code/verify", { to, code: CODE, device })).body as { access: string; me: Me };
};
let n = 0;
const person = async () => {
  const p = `8${String(6_600_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device })).body as { access: string; me: Me };
};
const get = async (path: string, access?: string) => (await t.call("GET", path, undefined, access)).body;
const titles = (cards: EventCard[]) => cards.map((c) => c.title).sort();

test("the reviewer's Home, Search and places have the demo, near them wherever they are", async () => {
  const me = await signIn();
  assert.equal(me.me.demo, true);
  const d = await get("/public/discover?lat=28.61&lng=77.21&city=Delhi", me.access);
  assert.deepEqual(titles((await get("/public/discover?city=Singapore", me.access)).near), TITLES); // the app sends no point from outside India
  assert.deepEqual([titles(d.near), d.elsewhere], [TITLES, []]);
  assert.ok(d.near.every((e: EventCard) => e.distanceKm === null && e.poster && e.host.name.startsWith("Demo ") && Date.parse(e.startsAt) > t.now()));
  assert.deepEqual(titles((await get("/public/search?q=comedy", me.access)).events), ["Open Mic Night", "Saturday Stand-up"]);
  assert.deepEqual(titles((await get("/public/search?language=telugu", me.access)).events), ["Saturday Stand-up"]);
  assert.equal((await get("/public/search?q=demo", me.access)).hosts.length, 5); // the demo room's host too
  assert.ok((await get("/public/kinds?city=Singapore", me.access)).counts.comedy >= 1);
  const [turf] = (await get("/public/places?lat=28.61&lng=77.21", me.access)).places as PlaceCard[];
  assert.deepEqual([turf!.name, turf!.tile, turf!.distanceKm], ["Demo Turf", "sports", null]);
  assert.equal((await get(`/public/hosts/${turf!.slug}`, me.access)).name, "Demo Turf");
  const comedy = d.near.find((e: EventCard) => e.category === "comedy")!.host;
  assert.equal((await get(`/public/hosts/${comedy.slug}/events`, me.access)).upcoming.length, 2);
  assert.equal((await t.call("POST", `/hosts/${comedy.id}/follow`, undefined, me.access)).status, 200);
  assert.deepEqual((await get("/me/follows", me.access)).map((h: { id: string }) => h.id), [comedy.id]);
  // Every page says it's a demo.
  for (const e of d.near as EventCard[]) assert.match(((await get(`/public/events/${e.slug}`, me.access)) as PublicEvent).about!, /demo event for app review/);
});

test("nobody else finds any of it: signed out, a real person, another app's reviewer", async () => {
  const d = await get("/public/discover", (await signIn()).access);
  const host = d.near[0].host;
  const [turf] = await t.db.select().from(hosts).where(eq(hosts.name, "Demo Turf"));
  const real = await person();
  assert.equal("demo" in real.me, false);
  const partner = await signIn(LAUNCH);
  assert.equal("demo" in partner.me, false);
  for (const who of [undefined, real.access, partner.access]) {
    assert.deepEqual(await get("/public/discover?lat=17.41&lng=78.43", who), { near: [], elsewhere: [], cities: {}, areas: {} });
    for (const q of ["q=demo", "q=comedy", "category=jams", "free=1"]) assert.deepEqual(await get(`/public/search?${q}`, who), { events: [], total: 0, hosts: [], people: [] }, q);
    assert.deepEqual((await get("/public/places", who)).places, []);
    assert.deepEqual((await get("/public/kinds", who)).counts, {});
    assert.equal((await t.call("GET", `/public/hosts/${host.slug}`, undefined, who)).status, 404);
    assert.equal((await t.call("GET", `/public/hosts/${host.slug}/events`, undefined, who)).status, 404);
    assert.equal((await t.call("GET", `/public/venues/${turf!.id}/slots`, undefined, who)).status, 404);
  }
  assert.equal((await t.call("POST", `/hosts/${host.id}/follow`, undefined, real.access)).status, 404);
  assert.deepEqual((await get("/public/big")).events, []);
  assert.ok((await t.db.select().from(hosts)).every((h) => h.visibility === "private"));
});

test("the reviewer sees no real event in the lists, and the lists aren't cached", async () => {
  const me = await signIn();
  const [h] = await t.db.select().from(hosts).where(eq(hosts.name, "Demo Comedy Club"));
  const real = await person();
  const [made] = await t.db.insert(hosts).values({ name: "Real Club", slug: "real-club-abc123", kind: "comedy-group", city: "Hyderabad", ownerId: real.me.id, createdBy: real.me.id }).returning();
  const [src] = await t.db.select().from(events).where(eq(events.hostId, h!.id)).limit(1);
  const { id: _i, ...e } = src!;
  await t.db.insert(events).values({ ...e, hostId: made!.id, slug: "real-show-abc123", title: "Real Show", createdBy: real.me.id });
  assert.deepEqual(titles((await get("/public/discover")).elsewhere), ["Real Show"]);
  assert.deepEqual(titles((await get("/public/discover", me.access)).near), TITLES);
  const r = await t.app.request("/public/kinds", { headers: { authorization: `Bearer ${me.access}`, "x-forwarded-for": "203.0.113.9" } });
  assert.equal(r.headers.get("cache-control"), "private, no-store");
  await t.db.delete(events).where(eq(events.slug, "real-show-abc123"));
});

test("money that lands on a demo goes straight back, and is nobody's earnings", async () => {
  const me = await signIn();
  const show = ((await get("/public/discover", me.access)).near as EventCard[]).find((e) => e.title === "Saturday Stand-up")!;
  const o = await t.call("POST", `/events/${show.id}/pay`, { ticketTypeId: show.tiers[0]!.id, quantity: 1 }, me.access);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  const done = await settle(t.db, t.notify, o.body.orderId, { id: "pay_demo1", fee: 0, tax: 0 }, t.now());
  assert.deepEqual([done!.status, done!.reason, done!.bookingId, done!.refundIds.length], ["refundPending", "demo", null, 1]);
  assert.equal((await t.db.select().from(payments).where(eq(payments.status, "paid"))).length, 0);
  assert.ok((await earningsOf(t.db, undefined, new Date(t.now()))).every((e) => !Object.values(e).some((v) => typeof v === "number" && v > 0)));
});

test("the reviewer books a free event, names a team and books the free turf", async () => {
  const me = await signIn();
  const near = (await get("/public/discover", me.access)).near as EventCard[];
  const of = (title: string) => near.find((e) => e.title === title)!;
  const book = (title: string, more = {}) => t.call("POST", `/events/${of(title).id}/book`, { ticketTypeId: of(title).tiers[0]!.id, quantity: 1, ...more }, me.access);
  const mic = await book("Open Mic Night");
  assert.equal(mic.status, 201, JSON.stringify(mic.body));
  assert.ok((mic.body as Ticket).qr);
  assert.equal((await book("Build in a Day", { quantity: 3, teamName: "Nova" })).body.team.name, "Nova");
  const [turf] = (await get("/public/places", me.access)).places as PlaceCard[];
  const day = new Date(t.now() + 5.5 * 3_600_000 + DAY).toISOString().slice(0, 10);
  const slots = (await get(`/public/venues/${turf!.id}/slots?day=${day}`, me.access)) as PublicSlots;
  assert.deepEqual(slots.stations.map((s) => [s.name, s.pricePaise, s.free.length > 5]), [["Football turf", 0, true], ["Badminton court", 30000, true]]);
  const held = await t.call("POST", `/venues/${turf!.id}/holds`, { stationId: slots.stations[0]!.id, start: slots.stations[0]!.free[0]!.at, hours: 1, count: 1 }, me.access);
  assert.equal(held.status, 201, JSON.stringify(held.body));
  assert.equal((await t.call("POST", `/venues/${turf!.id}/holds/${held.body.id}/confirm`, undefined, me.access)).status, 200);
  assert.equal((await t.db.select({ n: count() }).from(stationClaims))[0]!.n, 1);
});

test("put back at every code: the dates move on and staff or host changes are undone, with no second copy", async () => {
  const size = async () => Promise.all([hosts, events, ticketTypes, stations, users, payments].map(async (tb) => (await t.db.select({ n: count() }).from(tb))[0]!.n));
  await signIn();
  const was = await size();
  const [mic] = await t.db.select().from(events).where(eq(events.title, "Open Mic Night"));
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date() }).where(eq(events.id, mic!.id));
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, mic!.hostId));
  t.tick(8 * DAY); // most of them are over
  const me = await signIn();
  const near = (await get("/public/discover", me.access)).near as EventCard[];
  assert.deepEqual(titles(near), TITLES);
  assert.equal(near.find((e) => e.title === "Open Mic Night")!.id, mic!.id);
  assert.deepEqual(await size(), was);
  // The last reviewer's tickets are gone, so this one can follow the same notes.
  const mine = (await get("/me/tickets", me.access)) as { upcoming: Ticket[]; past: Ticket[] };
  assert.deepEqual([...mine.upcoming, ...mine.past].map((k) => k.event.title), ["Coffee Meetup (demo)"]);
  assert.equal((await t.db.select({ n: count() }).from(stationClaims))[0]!.n, 0);
  const again = near.find((e) => e.title === "Build in a Day")!;
  assert.equal((await t.call("POST", `/events/${again.id}/book`, { ticketTypeId: again.tiers[0]!.id, quantity: 2, teamName: "Nova" }, me.access)).status, 201);
});

test("every poster it points at is in the website's files", () => {
  for (const e of DEMO_HOSTS.flatMap((h) => h.events)) for (const f of [e.art, `${e.art}-wide`]) assert.ok(existsSync(new URL(`../../../web/public/demo/${f}.webp`, import.meta.url)), f);
});
