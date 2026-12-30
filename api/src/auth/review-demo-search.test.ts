import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { STAFF_FEATURES } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { bookings, events, payments, staffGrants, supportMessages, supportThreads, ticketTypes, users } from "../db/schema.ts";
import { reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";
import { startSession } from "./sessions.ts";
import { maskContact } from "../roles/access.ts";
import { bookingsSample, deliveriesSample, eventsSample, feesSample, hostsSample, paymentsSample, peopleSample, personsSample, SAMPLES, supportSample } from "./review-demo.ts";

// hq's Search screen on the HQ App Review account (auth/review-demo.ts): each of its six reads answers the sample for
// what was typed, filtered as the real route filters, in the real route's shape.

const CODE = "481203";
const HQ = "hq-review@example.com";
const review = reviewFrom(CODE, `orbit-review@example.com,launch-review@example.com,station-review@example.com,${HQ}`)!;
const device = { name: "iPhone", client: "app" as const };

let t: Awaited<ReturnType<typeof testApp>>;
let hq: string; // the reviewer's access token
let staff: string; // a real staff member's, holding all six features
let real: { name: string; phone: string; hostSlug: string; payment: string };

before(async () => {
  t = await testApp({ review });
  // A real person with a host, an event and a paid booking, for the staff member's answers to compare shapes with.
  t.tick(30_000);
  const phone = "9811357000";
  await t.call("POST", "/auth/code", { to: phone });
  const v = await t.call("POST", "/auth/code/verify", { to: phone, code: t.lastCode(`+91${phone}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Zephyrine Testcase", dob: "1996-04-02", device });
  const personId = s.body.me.id;
  const host = await t.call("POST", "/hosts", { name: "Testcase Hall", kind: "jam-circle", city: "Hyderabad" }, s.body.access);
  assert.equal(host.status, 201, JSON.stringify(host.body));
  const at = new Date(t.now());
  const [e] = await t.db
    .insert(events)
    .values({ hostId: host.body.id, slug: `jam-${randomUUID()}`, title: "Testcase night", status: "published", startsAt: new Date(t.now() + 86_400_000), endsAt: new Date(t.now() + 90_000_000), publishedAt: at, createdBy: personId })
    .returning();
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: 50_000 }).returning();
  const [b] = await t.db.insert(bookings).values({ userId: personId, eventId: e!.id, ticketTypeId: tt!.id, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt: at }).returning();
  const [p] = await t.db
    .insert(payments)
    .values({ kind: "ticket", userId: personId, hostId: host.body.id, eventId: e!.id, ticketTypeId: tt!.id, quantity: 1, unitPricePaise: 50_000, plan: "5+0", buyerFeeBps: 500, buyerFeePaise: 2_500, commissionBps: 0, commissionPaise: 0, feeIncluded: false, amountPaise: 52_500, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: "pay_TestcaseA1", status: "paid", bookingId: b!.id, createdAt: at, updatedAt: at })
    .returning();
  real = { name: "Zephyrine", phone, hostSlug: host.body.slug, payment: p!.razorpayPaymentId! };
  // And a support thread, for the staff member to find and the reviewer never to.
  const [th] = await t.db.insert(supportThreads).values({ userId: personId, app: "orbit", status: "open", createdAt: at, updatedAt: at }).returning();
  await t.db.insert(supportMessages).values({ threadId: th!.id, from: "person", body: "Hello", createdAt: at } as never);

  const [u] = await t.db.insert(users).values({ name: "Staff Testcase", phone: "+919822468000", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  for (const f of STAFF_FEATURES)
    await t.db.insert(staffGrants).values({ userId: u!.id, roleId: t.roles[f], addedBy: u!.id, addedAt: new Date(t.now() - 2 * 86_400_000), startsAt: new Date(t.now() - 86_400_000) });
  staff = (await startSession(t.db, t.secret, u!.id, { ...device, id: "staff" } as never, t.now(), "phone", null)).access;

  await seedReview(t.db, review, t.now());
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: HQ })).status, 200);
  const signed = await t.call("POST", "/auth/code/verify", { to: HQ, code: CODE, device });
  assert.equal(signed.body.step, "signedIn", JSON.stringify(signed.body));
  hq = signed.body.access;
});
after(() => t?.close());

const get = async (token: string, path: string, query: Record<string, string> = {}) => {
  const qs = new URLSearchParams(query).toString();
  const r = await t.call("GET", qs ? `${path}?${qs}` : path, undefined, token);
  assert.equal(r.status, 200, `${path}?${qs}: ${JSON.stringify(r.body)}`);
  return r.body;
};
const names = (rows: readonly { name?: string; userName?: string | null }[]) => rows.map((r) => r.name ?? r.userName);

test("each Search read answers the reviewer its sample for what was typed", async () => {
  const cases: [string, Record<string, string>][] = [
    ["/galaxy/people", {}], ["/galaxy/people", { page: "2" }], ["/galaxy/people", { q: "meera" }], ["/galaxy/people", { q: "+91 00000 00103" }],
    ["/galaxy/people", { q: "KABIR.monsoon@example.com" }], ["/galaxy/people", { q: "me" }], ["/galaxy/people", { q: "nobody" }],
    ["/galaxy/hosts", {}], ["/galaxy/hosts", { q: "jam" }], ["/galaxy/hosts", { q: "Demo-Monsoon-Courts" }], ["/galaxy/hosts", { q: "j" }], ["/galaxy/hosts", { q: "nope" }],
    ["/galaxy/bookings", {}], ["/galaxy/bookings", { person: "meera" }], ["/galaxy/bookings", { person: "0000000102" }], ["/galaxy/bookings", { event: "open mic" }],
    ["/galaxy/bookings", { person: "meera", event: "sunrise" }], ["/galaxy/bookings", { person: "ab" }],
    ["/galaxy/money/payments", {}], ["/galaxy/money/payments", { q: "pay_Demo0000000003" }], ["/galaxy/money/payments", { q: "order_Demo0000000005" }],
    ["/galaxy/money/payments", { status: "failed" }], ["/galaxy/money/payments", { q: "pay_Nope" }],
  ];
  for (const [path, query] of cases)
    assert.deepEqual(await get(hq, path, query), JSON.parse(JSON.stringify(SAMPLES.get(`GET ${path}`)!(t.now(), query))), `${path} ${JSON.stringify(query)}`);
  // The real data in the table is never what it finds, so a sample that fell through to the database would fail here.
  const misses: [string, Record<string, string>][] = [
    ["/galaxy/people", { q: real.name }], ["/galaxy/people", { q: real.phone }], ["/galaxy/hosts", { q: real.hostSlug }],
    ["/galaxy/bookings", { person: real.name }], ["/galaxy/money/payments", { q: real.payment }],
  ];
  for (const [path, query] of misses) {
    const body = await get(hq, path, query);
    assert.deepEqual(path.endsWith("payments") ? body.payments : body, [], `${path} ${JSON.stringify(query)}`);
  }
});

test("the samples filter as the real routes do", () => {
  const at = t.now();
  // With no query, what the walk in review-demo.test.ts compares with.
  for (const f of [peopleSample, hostsSample, bookingsSample, paymentsSample]) assert.deepEqual(f(at, { app: "orbit" }), f(at));
  const page = peopleSample(at) as { people: unknown[]; total: number; page: number };
  assert.deepEqual([page.people.length, page.total, page.page], [11, 11, 1]);
  assert.deepEqual(names(peopleSample(at, { q: "meera" }) as never), ["Meera Lantern"]);
  assert.deepEqual(names(peopleSample(at, { q: "+91 00000 00103" }) as never), ["Tara Pebble"]);
  assert.deepEqual(names(peopleSample(at, { q: "KABIR.monsoon@example.com" }) as never), ["Kabir Monsoon"]);
  assert.deepEqual(peopleSample(at, { q: "me" }), []);
  assert.deepEqual(peopleSample(at, { q: "nobody" }), []);
  assert.deepEqual(names(hostsSample(at, { q: "o" })), []);
  assert.deepEqual(names(hostsSample(at, { q: "JAM" })), ["Lantern Jam Club"]);
  assert.deepEqual(names(hostsSample(at, { q: "demo-monsoon-courts" })), ["Monsoon Courts"]);
  assert.equal(hostsSample(at).length, 4);
  assert.deepEqual(names(bookingsSample(at, { person: "meera" })), ["Meera Lantern", "Meera Lantern", "Meera Lantern"]);
  assert.deepEqual(names(bookingsSample(at, { person: "+910000000102" })), ["Kabir Monsoon", "Kabir Monsoon"]);
  assert.deepEqual(names(bookingsSample(at, { person: "dev.saffron@example.com" })), ["Dev Saffron", "Dev Saffron"]);
  assert.deepEqual(bookingsSample(at, { event: "open mic" }).map((b) => b.eventTitle), ["Marigold Open Mic", "Marigold Open Mic"]);
  assert.deepEqual(bookingsSample(at, { person: "meera", event: "sunrise" }).map((b) => b.eventTitle), ["Pebble Sunrise 5K"]);
  assert.deepEqual(bookingsSample(at, { person: "nobody" }), []);
  assert.equal(bookingsSample(at).length, 9); // the failed payment made none
  assert.deepEqual(paymentsSample(at, { q: "pay_Demo0000000003" }).payments.map((p) => p.status), ["refunded"]);
  assert.deepEqual(paymentsSample(at, { q: "order_Demo0000000005" }).payments.map((p) => p.userName), ["Dev Saffron"]);
  assert.deepEqual(paymentsSample(at, { q: "pay_Nope" }), { payments: [], total: 0, page: 1, pageSize: 50 });
  const [one] = paymentsSample(at, { q: "pay_Demo0000000003" }).payments;
  for (const q of [one!.id, one!.bookingId!]) assert.deepEqual(paymentsSample(at, { q }).payments.map((p) => p.id), [one!.id]);
  assert.deepEqual(bookingsSample(at, { event: one!.bookingId! }).map((b) => b.id), [one!.bookingId]);
  assert.equal(paymentsSample(at, { q: "open mic" }).total, paymentsSample(at).payments.filter((p) => p.eventTitle === "Marigold Open Mic").length);
  assert.equal(paymentsSample(at, { q: "meera" }).total, 0); // never by the buyer
  assert.equal(paymentsSample(at).total, 10);
  // Every row points at the others.
  const ps = paymentsSample(at).payments;
  const since = new Map((peopleSample(at) as { people: { id: string; since: string }[] }).people.map((p) => [p.id, p.since]));
  for (const p of ps) assert.ok(since.get(p.userId)! < p.createdAt, p.id); // signed up before paying
  for (const b of bookingsSample(at)) {
    const p = ps.find((x) => x.id === b.payment!.id)!;
    assert.equal(p.bookingId, b.id);
    assert.ok(p.createdAt < b.createdAt && (!b.cancelledAt || (b.createdAt < b.cancelledAt && b.cancelledAt < p.updatedAt)), b.id);
  }
});

test("the delivery log, fees and people-picker samples find what was typed", () => {
  const at = t.now();
  const log = (q: string) => deliveriesSample(at, { q });
  const kabir = log("kabir.monsoon@example.com");
  assert.deepEqual(kabir.person, { id: "00000000-0000-4000-8000-000000000102", name: "Kabir Monsoon" });
  assert.ok(kabir.deliveries.length > 0);
  assert.deepEqual(log("00000000-0000-4000-8000-000000000102"), kabir); // by account id
  assert.deepEqual(log("+91 00000 00102"), kabir); // by phone
  // Ira has no phone: an email or id that isn't anyone's finds nobody, never her.
  for (const miss of ["nobody@example.com", "00000000-0000-4000-8000-000000009999", "+91 00000 09999"]) assert.deepEqual(log(miss), { person: null, deliveries: [] }, miss);
  assert.equal(log("").person, null);
  assert.ok(log("").deliveries.length > kabir.deliveries.length);
  assert.deepEqual(feesSample(at, { q: "MARIGOLD" }).hosts.map((h) => h.name), ["Marigold Comedy House"]);
  assert.deepEqual(feesSample(at, { q: "nope" }), { hosts: [], total: 0, page: 1, pageSize: 50 });
  assert.deepEqual(feesSample(at).hosts.map((h) => h.name), ["Lantern Jam Club", "Marigold Comedy House", "Monsoon Courts", "Pebble Run Crew"]);
  assert.deepEqual(personsSample(at, { q: "rhea" }).persons.map((x) => x.name), ["Rhea Lark"]);
  assert.deepEqual(personsSample(at, { q: "nope" }).persons, []);
  assert.deepEqual(personsSample(at).persons.map((x) => x.name), ["Omar Quill", "Rhea Lark", "Zoya Strum"]);
});

// Same keys all the way down and the same type in each, where neither is null (one row's null is another's value).
const sameShape = (a: unknown, b: unknown, at = "") => {
  if (a === null || b === null) return;
  assert.equal(typeof a, typeof b, at);
  assert.equal(Array.isArray(a), Array.isArray(b), at);
  if (Array.isArray(a) && Array.isArray(b)) {
    assert.ok(a.length && b.length, `${at}: an empty list shows no shape`);
    return sameShape(a[0], b[0], `${at}[0]`);
  }
  if (typeof a !== "object" || typeof b !== "object") return;
  assert.deepEqual(Object.keys(a!).sort(), Object.keys(b!).sort(), at);
  for (const k of Object.keys(a!)) sameShape((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
};
test("each sample has exactly the shape of the real route's answer, for staff holding all six features", async () => {
  const at = t.now();
  sameShape(peopleSample(at), await get(staff, "/galaxy/people"));
  sameShape(peopleSample(at, { q: "meera" }), await get(staff, "/galaxy/people", { q: real.name }));
  sameShape(hostsSample(at), await get(staff, "/galaxy/hosts"));
  sameShape(hostsSample(at, { q: "jam" }), await get(staff, "/galaxy/hosts", { q: real.hostSlug }));
  sameShape(bookingsSample(at), await get(staff, "/galaxy/bookings", { person: real.name }));
  sameShape(paymentsSample(at), await get(staff, "/galaxy/money/payments", { q: real.payment }));
});

test("events and support samples answer the reviewer for what was typed", async () => {
  const cases: [string, Record<string, string>][] = [
    ["/galaxy/events", {}], ["/galaxy/events", { q: "LANTERN" }], ["/galaxy/events", { q: "demo-pebble-sunrise-5k" }], ["/galaxy/events", { q: "l" }],
    ["/galaxy/events", { status: "draft" }], ["/galaxy/events", { q: "nope" }], ["/galaxy/events", { status: "bogus" }], ["/galaxy/events", { host: "x" }],
    ["/galaxy/support", {}], ["/galaxy/support", { q: "meera" }], ["/galaxy/support", { q: "+91 00000 00104" }],
    ["/galaxy/support", { q: "MEERA.Lantern@example.com" }], ["/galaxy/support", { q: "me" }], ["/galaxy/support", { q: "tara", status: "closed" }],
  ];
  for (const [path, query] of cases)
    assert.deepEqual(await get(hq, path, query), JSON.parse(JSON.stringify(SAMPLES.get(`GET ${path}`)!(t.now(), query))), `${path} ${JSON.stringify(query)}`);
  const at = t.now();
  const titles = (x: unknown) => (x as { events: { title: string }[] }).events.map((e) => e.title);
  assert.deepEqual(titles(eventsSample(at, { q: "LANTERN" })), ["Lantern Jam Night", "Lantern Makers Meetup"]);
  assert.deepEqual(titles(eventsSample(at, { q: "demo-pebble-sunrise-5k" })), ["Pebble Sunrise 5K"]);
  assert.deepEqual(eventsSample(at, { q: "l" }), { events: [], total: 0, page: 1, pageSize: 50 });
  assert.deepEqual(titles(eventsSample(at, { status: "draft" })), ["Monsoon Doubles Ladder"]);
  assert.equal(eventsSample(at).total, 6);
  // The real one's 400s: an unknown status or a host that isn't an id.
  for (const bad of [{ status: "bogus" }, { host: "x" }] as Record<string, string>[]) assert.deepEqual(eventsSample(at, bad), { events: [], total: 0, page: 1, pageSize: 50 });
  const who = (x: unknown) => (x as { threads: { person: { name: string } }[] }).threads.map((r) => r.person.name);
  assert.deepEqual(who(supportSample(at, { q: "meera" })), ["Meera Lantern"]);
  assert.deepEqual(who(supportSample(at, { q: "+91 00000 00104" })), ["Rohan Kite"]);
  assert.deepEqual(who(supportSample(at, { q: "MEERA.lantern@example.com" })), ["Meera Lantern"]);
  assert.deepEqual(supportSample(at, { q: "me" }), { threads: [], total: 0, page: 1, pageSize: 20 });
  assert.deepEqual(supportSample(at, { q: "tara", status: "open" }), { threads: [], total: 0, page: 1, pageSize: 20 });
  assert.deepEqual(who(supportSample(at, { q: "tara", status: "closed" })), ["Tara Pebble"]);
  // No q: open ones only.
  const open = (supportSample(at) as { threads: { status: string }[] }).threads;
  assert.ok(open.length && open.every((r) => r.status === "open"));
  // Every thread is after its person signed up.
  const since = new Map((peopleSample(at) as { people: { id: string; since: string }[] }).people.map((p) => [p.id, p.since]));
  for (const status of ["open", "answered", "closed"])
    for (const r of (supportSample(at, { status }) as { threads: { id: string; updatedAt: string; person: { id: string } }[] }).threads)
      assert.ok(since.get(r.person.id)! < r.updatedAt, r.id);
  // The real data is never what it finds.
  assert.deepEqual((await get(hq, "/galaxy/events", { q: "Testcase" })).events, []);
  assert.deepEqual((await get(hq, "/galaxy/support", { q: real.name })).threads, []);
});

test("events and support samples have the shape of the real routes' answers", async () => {
  const at = t.now();
  const [u] = await t.db.select().from(users).where(eq(users.phone, `+91${real.phone}`));
  await t.db.update(users).set({ email: "zephyrine@example.org" }).where(eq(users.id, u!.id));
  sameShape(eventsSample(at), await get(staff, "/galaxy/events"));
  sameShape(eventsSample(at, { q: "lantern" }), await get(staff, "/galaxy/events", { q: "Testcase" }));
  sameShape(supportSample(at), await get(staff, "/galaxy/support", { q: real.name }));
});

test("no support sample contact is unmasked, and the local mask is maskContact", () => {
  const at = t.now();
  const json = JSON.stringify(supportSample(at, { status: "closed", q: "tara" })) + JSON.stringify(supportSample(at, { q: "lantern" })) + JSON.stringify(supportSample(at, { q: "rohan", status: "answered" }));
  const everyone = ["open", "answered", "closed"].map((status) => JSON.stringify(supportSample(at, { status })));
  for (const j of [json, ...everyone]) {
    assert.ok(!/\+910000000\d/.test(j), j);
    assert.ok(!/[a-z.]+@example\.com/.test(j), j);
  }
  const people = (peopleSample(at) as { people: { id: string; phone: string | null; email: string | null }[] }).people;
  const byPerson = new Map<string, { phone: string | null; email: string | null }>();
  for (const status of ["open", "answered", "closed"])
    for (const r of (supportSample(at, { status }) as { threads: { person: { id: string; phone: string | null; email: string | null } }[] }).threads) byPerson.set(r.person.id, r.person);
  assert.ok(byPerson.size >= 3);
  for (const [id, shown] of byPerson) {
    const p = people.find((x) => x.id === id)!;
    assert.equal(shown.phone, p.phone && maskContact(p.phone), id);
    assert.equal(shown.email, p.email && maskContact(p.email), id);
  }
  // Every PEOPLE phone and email, through the sample's mask: found by exact contact, shown as maskContact would.
  for (const p of people) {
    for (const c of [p.phone, p.email]) {
      if (!c) continue;
      const found = (supportSample(at, { q: c.startsWith("+") ? c : c.toUpperCase() }) as { threads: { person: { id: string; phone: string | null; email: string | null } }[] }).threads;
      for (const r of found) {
        assert.equal(r.person.phone, p.phone && maskContact(p.phone), c);
        assert.equal(r.person.email, p.email && maskContact(p.email), c);
      }
    }
  }
});
