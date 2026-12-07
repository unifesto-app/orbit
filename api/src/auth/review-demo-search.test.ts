import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { STAFF_FEATURES } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { bookings, events, payments, staffGrants, ticketTypes, users } from "../db/schema.ts";
import { reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";
import { startSession } from "./sessions.ts";
import { bookingsSample, hostsSample, paymentsSample, peopleSample, SAMPLES } from "./review-demo.ts";

// hq's Search screen on the HQ App Review account (auth/review-demo.ts): each of its four reads answers the sample for
// what was typed, filtered as the real route filters, in the real route's shape.

const CODE = "481203";
const HQ = "hq-review@example.com";
const review = reviewFrom(CODE, `orbit-review@example.com,launch-review@example.com,station-review@example.com,${HQ}`)!;
const device = { name: "iPhone", client: "app" as const };

let t: Awaited<ReturnType<typeof testApp>>;
let hq: string; // the reviewer's access token
let staff: string; // a real staff member's, holding all six features
let real: { name: string; hostSlug: string; payment: string };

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
  real = { name: "Zephyrine", hostSlug: host.body.slug, payment: p!.razorpayPaymentId! };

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
    ["/galaxy/hosts", {}], ["/galaxy/hosts", { q: "jam" }], ["/galaxy/hosts", { q: "Monsoon-Courts" }], ["/galaxy/hosts", { q: "j" }], ["/galaxy/hosts", { q: "nope" }],
    ["/galaxy/bookings", {}], ["/galaxy/bookings", { person: "meera" }], ["/galaxy/bookings", { person: "0000000102" }], ["/galaxy/bookings", { event: "open mic" }],
    ["/galaxy/bookings", { person: "meera", event: "sunrise" }], ["/galaxy/bookings", { person: "ab" }],
    ["/galaxy/money/payments", {}], ["/galaxy/money/payments", { q: "pay_Demo0000000003" }], ["/galaxy/money/payments", { q: "order_Demo0000000005" }],
    ["/galaxy/money/payments", { status: "failed" }], ["/galaxy/money/payments", { q: "pay_Nope" }],
  ];
  for (const [path, query] of cases)
    assert.deepEqual(await get(hq, path, query), JSON.parse(JSON.stringify(SAMPLES.get(`GET ${path}`)!(t.now(), query))), `${path} ${JSON.stringify(query)}`);
});

test("the samples filter as the real routes do", () => {
  const at = t.now();
  // With no query, what the walk in review-demo.test.ts compares with.
  for (const f of [peopleSample, hostsSample, bookingsSample, paymentsSample]) assert.deepEqual(f(at, { app: "orbit" }), f(at));
  const page = peopleSample(at) as { people: unknown[]; total: number; page: number };
  assert.deepEqual([page.people.length, page.total, page.page], [6, 6, 1]);
  assert.deepEqual(names(peopleSample(at, { q: "meera" }) as never), ["Meera Lantern"]);
  assert.deepEqual(names(peopleSample(at, { q: "+91 00000 00103" }) as never), ["Tara Pebble"]);
  assert.deepEqual(names(peopleSample(at, { q: "KABIR.monsoon@example.com" }) as never), ["Kabir Monsoon"]);
  assert.deepEqual(peopleSample(at, { q: "me" }), []);
  assert.deepEqual(peopleSample(at, { q: "nobody" }), []);
  assert.deepEqual(names(hostsSample(at, { q: "o" })), []);
  assert.deepEqual(names(hostsSample(at, { q: "JAM" })), ["Lantern Jam Club"]);
  assert.deepEqual(names(hostsSample(at, { q: "monsoon-courts" })), ["Monsoon Courts"]);
  assert.equal(hostsSample(at).length, 4);
  assert.deepEqual(names(bookingsSample(at, { person: "meera" })), ["Meera Lantern", "Meera Lantern"]);
  assert.deepEqual(names(bookingsSample(at, { person: "+910000000102" })), ["Kabir Monsoon"]);
  assert.deepEqual(names(bookingsSample(at, { person: "dev.saffron@example.com" })), ["Dev Saffron"]);
  assert.deepEqual(bookingsSample(at, { event: "open mic" }).map((b) => b.eventTitle), ["Marigold Open Mic", "Marigold Open Mic"]);
  assert.deepEqual(bookingsSample(at, { person: "meera", event: "sunrise" }).map((b) => b.eventTitle), ["Pebble Sunrise 5K"]);
  assert.deepEqual(bookingsSample(at, { person: "nobody" }), []);
  assert.equal(bookingsSample(at).length, 5); // the failed payment made none
  assert.deepEqual(paymentsSample(at, { q: "pay_Demo0000000003" }).payments.map((p) => p.status), ["refunded"]);
  assert.deepEqual(paymentsSample(at, { q: "order_Demo0000000005" }).payments.map((p) => p.userName), ["Dev Saffron"]);
  assert.deepEqual(paymentsSample(at, { q: "pay_Nope" }), { payments: [], total: 0, page: 1, pageSize: 50 });
  assert.equal(paymentsSample(at).total, 6);
  // Every row points at the others.
  const ps = paymentsSample(at).payments;
  for (const b of bookingsSample(at)) assert.equal(ps.find((p) => p.id === b.payment!.id)!.bookingId, b.id);
});

const keys = (o: object) => Object.keys(o).sort();
test("each sample row has exactly the keys of the real route's, for staff holding all six features", async () => {
  const at = t.now();
  const list = await get(staff, "/galaxy/people");
  const sample = peopleSample(at) as { people: object[] };
  assert.deepEqual(keys(sample), keys(list));
  assert.deepEqual(keys(sample.people[0]!), keys(list.people[0]));
  assert.deepEqual(keys((peopleSample(at, { q: "meera" }) as object[])[0]!), keys((await get(staff, "/galaxy/people", { q: real.name }))[0]));

  assert.deepEqual(keys(hostsSample(at)[0]!), keys((await get(staff, "/galaxy/hosts"))[0]));
  assert.deepEqual(keys(hostsSample(at, { q: "jam" })[0]!), keys((await get(staff, "/galaxy/hosts", { q: real.hostSlug }))[0]));

  const b = (await get(staff, "/galaxy/bookings", { person: real.name }))[0];
  assert.deepEqual(keys(bookingsSample(at)[0]!), keys(b));
  assert.deepEqual(keys(bookingsSample(at)[0]!.payment!), keys(b.payment));

  const pays = await get(staff, "/galaxy/money/payments", { q: real.payment });
  assert.equal(pays.payments.length, 1);
  assert.deepEqual(keys(paymentsSample(at)), keys(pays));
  assert.deepEqual(keys(paymentsSample(at).payments[0]!), keys(pays.payments[0]));
});
