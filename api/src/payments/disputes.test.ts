import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { DisputeDetail, DisputeList } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { tokens } from "../bookings.ts";
import { auditLog, bookings, disputes, events, hosts, inboxItems, payments, payouts, razorpayEvents, refunds, staffGrants, staffRoles, stationClaims, stations, ticketTypes, venues } from "../db/schema.ts";
import { noteDispute, syncDispute } from "./disputes.ts";
import { earningsOf } from "./galaxy.ts";
import { pollPayments } from "./routes.ts";
import { razorpay, type RzDispute } from "./razorpay.ts";

// Disputed payments (HQ23 D1): the webhook only notes a dispute, Razorpay's own answer says how it stands, staff hear each
// step once, and no money moves. Razorpay is a fake fetch, as in payments.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const rzState = { disputes: new Map<string, RzDispute>(), down: new Set<string>(), calls: [] as string[] };
const fakeFetch = (async (url: string | URL) => {
  const u = new URL(String(url));
  const path = u.pathname.replace(/^\/v1/, "");
  rzState.calls.push(path);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  if (path === "/disputes") {
    if (rzState.down.has("list")) return json({ error: { code: "SERVER_ERROR" } }, 500);
    const [from, to, count, skip] = ["from", "to", "count", "skip"].map((k) => Number(u.searchParams.get(k))) as [number, number, number, number];
    assert.equal(count, 100);
    const items = [...rzState.disputes.values()].filter((d) => d.created_at >= from && d.created_at <= to).slice(skip, skip + count);
    return json({ entity: "collection", ...(items.length && { count: items.length, items }) }); // no items when empty, as Razorpay's
  }
  const id = path.match(/^\/disputes\/([^/]+)$/)?.[1];
  const d = id && !rzState.down.has(id) && rzState.disputes.get(id);
  return d ? json(d) : json({ error: { code: "BAD_REQUEST_ERROR" } }, 400);
}) as typeof fetch;
const rz = razorpay({ ...KEY, fetch: fakeFetch });

let t: Awaited<ReturnType<typeof testApp>>;
type P = { id: string; access: string };
let boss: P, plain: P, money: P; // holds Disputes; no staff access; every old Money page but Disputes
let eventId: string, hostId: string, venueId: string;

let n = 0;
const join = async (): Promise<P> => {
  const p = `8${String(7_200_000 + ++n * 19).padStart(9, "0")}`;
  const device = { name: "iPhone", client: "app" };
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  t.tick(30_000);
  return { id: s.body.me.id, access: s.body.access };
};
const give = (u: P, roleId: string) =>
  t.db.insert(staffGrants).values({ userId: u.id, roleId, addedBy: u.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
const at = (ms = 0) => new Date(t.now() + ms);

before(async () => {
  t = await testApp({ razorpay: rz });
  [boss, plain, money] = [await join(), await join(), await join()];
  const [role] = await t.db.insert(staffRoles).values({ name: "Disputes desk", permissions: ["disputes"] }).returning();
  await give(boss, role!.id);
  await give(money, t.roles.money);
  const host = async (name: string, kind: string) =>
    (await t.db.insert(hosts).values({ name, slug: `h-${randomUUID()}`, kind, city: "Hyderabad", ownerId: plain.id, createdBy: plain.id } as never).returning({ id: hosts.id }))[0]!.id;
  hostId = await host("Late Laughs", "comedy-group");
  venueId = await host("Corner Courts", "venue");
  eventId = (await t.db.insert(events).values({ hostId, slug: `e-${randomUUID()}`, title: "Open Mic Night", status: "published", startsAt: at(DAY), endsAt: at(DAY + HOUR), createdBy: plain.id }).returning())[0]!.id;
});
after(() => t.close());
beforeEach(async () => {
  await t.db.delete(disputes);
  rzState.disputes.clear();
  rzState.down.clear();
  // 20 minutes past the hour, so a pass doesn't list unless a test asks for it (listing()).
  t.tick(HOUR - (t.now() % HOUR) + 20 * MIN);
  rzState.calls = [];
});
const listing = () => t.tick(HOUR - (t.now() % HOUR) + MIN);

// A paid sale: an event's ticket, or a slot at the venue.
const TERMS = { quantity: 1, unitPricePaise: 59_800, plan: "3+2" as const, buyerFeeBps: 300, buyerFeePaise: 1_794, commissionBps: 200, commissionPaise: 1_196, feeIncluded: false, amountPaise: 61_594 };
const sale = async (kind: "ticket" | "slot" = "ticket") => {
  const rzId = `pay_${randomUUID().slice(0, 14)}`;
  const base = { ...TERMS, kind, userId: plain.id, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: rzId, status: "paid" as const, createdAt: at(), updatedAt: at() };
  if (kind === "slot") {
    await t.db.insert(venues).values({ hostId: venueId, address: "Road 2", area: "Edge", lat: 17.4, lng: 78.4, deskPhone: "1", week: [] as never }).onConflictDoNothing();
    const [s] = await t.db.insert(stations).values({ hostId: venueId, name: "Pool", unit: "table", tile: "gaming", count: 1, whole: true, step: 60, pricePaise: 59_800 }).returning();
    const [k] = await t.db.insert(stationClaims).values({ stationId: s!.id, userId: plain.id, kind: "booking", status: "paid", count: 1, startsAt: at(DAY), endsAt: at(DAY + HOUR) }).returning();
    const [p] = await t.db.insert(payments).values({ ...base, hostId: venueId, claimId: k!.id, slotBooked: true }).returning();
    return p!;
  }
  const [tier] = await t.db.insert(ticketTypes).values({ eventId, name: "General", pricePaise: 59_800 }).returning();
  const [b] = await t.db.insert(bookings).values({ userId: plain.id, eventId, ticketTypeId: tier!.id, quantity: 1, ...tokens() }).returning();
  const [p] = await t.db.insert(payments).values({ ...base, hostId, eventId, ticketTypeId: tier!.id, bookingId: b!.id }).returning();
  return p!;
};
const sec = (ms: number) => Math.floor((t.now() + ms) / 1000);
let dn = 0;
// A dispute as Razorpay has it now: kept, so a read answers it.
const dispute = (paymentId: string, o: Partial<RzDispute> = {}): RzDispute => {
  const d: RzDispute = {
    id: `disp_${String(++dn).padStart(14, "0")}`, payment_id: paymentId, amount: 61_594, amount_deducted: 0, reason_code: "13.1", reason_description: "Services not provided",
    respond_by: sec(3 * DAY), status: "open", phase: "chargeback", created_at: sec(0), evidence: { submitted_at: null }, ...o,
  };
  rzState.disputes.set(d.id, d);
  return d;
};
const change = (d: RzDispute, o: Partial<RzDispute>) => void rzState.disputes.set(d.id, { ...rzState.disputes.get(d.id)!, ...o });
let en = 0;
const hook = async (step: string, d: unknown, id = `evt_d${++en}`) => {
  const body = JSON.stringify({ entity: "event", event: `payment.dispute.${step}`, payload: d ? { dispute: { entity: d } } : {} });
  const headers = { "content-type": "application/json", "x-razorpay-signature": createHmac("sha256", KEY.webhookSecret).update(body).digest("hex"), "x-razorpay-event-id": id };
  return (await t.app.request("/razorpay/webhook", { method: "POST", headers, body })).status;
};
const poll = () => pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
const rowOf = async (id: string) => (await t.db.select().from(disputes).where(eq(disputes.id, id)))[0]!;
// What `u` was told of one dispute, oldest first.
const told = async (u: P, id: string) =>
  (await t.db.select().from(inboxItems).where(eq(inboxItems.userId, u.id)).orderBy(inboxItems.createdAt)).filter((i) => i.dedupeKey.includes(id)).map((i) => i.text);
const get = (u: P, path: string) => t.call("GET", `/galaxy/money/disputes${path}`, undefined, u.access);
const list = async (query = "") => (await get(boss, query)).body as DisputeList;

test("a webhook notes the dispute as open and nothing more; repeats and older news change nothing", async () => {
  const p = await sale();
  const d = dispute(p.razorpayPaymentId!);
  // "Lost" comes first, twice under one event id, then "created", all before any read.
  assert.equal(await hook("lost", { ...d, status: "lost", amount_deducted: 61_594 }, "evt_same"), 200);
  assert.equal(await hook("lost", { ...d, status: "lost" }, "evt_same"), 200);
  assert.equal(await hook("created", d), 200);
  assert.deepEqual(rzState.calls, []); // never asks Razorpay
  assert.equal((await t.db.select().from(disputes)).length, 1);
  const r = await rowOf(d.id);
  assert.deepEqual([r.status, r.paymentId, r.amountPaise, r.deductedPaise, r.syncedAt, r.closedAt], ["open", p.id, 61_594, 0, null, null]);
  assert.equal(r.respondBy!.getTime(), d.respond_by! * 1000);
  // Razorpay's own answer settles it. Then a late "created", and a read that still says open, move nothing back.
  change(d, { status: "won", resolved_at: sec(-HOUR) });
  await poll();
  const won = await rowOf(d.id);
  assert.deepEqual([won.status, won.closedAt!.getTime()], ["won", sec(-HOUR) * 1000]);
  change(d, { status: "open" });
  assert.equal(await hook("created", d), 200);
  await syncDispute(t.db, rz, d.id, t.now() + MIN);
  assert.equal((await rowOf(d.id)).status, "won");
  // An ended one isn't read again.
  rzState.calls = [];
  await poll();
  assert.deepEqual(rzState.calls, []);
});

test("an older read never lands on a newer one; more evidence wanted opens it again", async () => {
  const d = dispute("pay_older");
  await noteDispute(t.db, d, t.now());
  change(d, { status: "under_review", evidence: { submitted_at: sec(0) } });
  await syncDispute(t.db, rz, d.id, t.now());
  change(d, { status: "open", evidence: { submitted_at: null } });
  await syncDispute(t.db, rz, d.id, t.now() - MIN);
  assert.equal((await rowOf(d.id)).status, "under_review");
  await syncDispute(t.db, rz, d.id, t.now() + MIN);
  const r = await rowOf(d.id);
  assert.deepEqual([r.status, r.submittedAt!.getTime()], ["open", sec(0) * 1000]); // when it last went
  assert.equal((await list()).disputes[0]!.state, "toAnswer");
});

test("an unknown status, an unknown payment and an empty event are all answered 200", async () => {
  const d = dispute("pay_unifesto", { status: "escalated", phase: "something_new", fee: { phase: "arbitration", amount: 67_500, currency: "USD", reversed: false } });
  assert.equal(await hook("escalated", d), 200);
  await poll();
  const [row] = (await list()).disputes;
  assert.deepEqual([row!.id, row!.state, row!.status, row!.phase, row!.paymentId, row!.hostName, row!.userName], [d.id, "toAnswer", "escalated", "something_new", null, null, null]);
  assert.deepEqual(await told(boss, d.id).then((x) => x.length), 1); // Orbit's money all the same
  assert.equal(await hook("created", undefined, "evt_none"), 200);
  assert.equal((await t.db.select().from(razorpayEvents).where(eq(razorpayEvents.id, "evt_none")))[0]!.handledAt, null);
});

test("a dispute that came before its payment settled is tied to it at the next read", async () => {
  const d = dispute("pay_early");
  await hook("created", d);
  assert.equal((await rowOf(d.id)).paymentId, null);
  const p = await sale();
  await t.db.update(payments).set({ razorpayPaymentId: "pay_early" }).where(eq(payments.id, p.id));
  await poll();
  assert.equal((await rowOf(d.id)).paymentId, p.id);
});

test("a second round is a dispute of its own on the same payment", async () => {
  const p = await sale();
  const one = dispute(p.razorpayPaymentId!);
  await hook("created", one);
  change(one, { status: "won", resolved_at: sec(0) });
  await poll();
  const two = dispute(p.razorpayPaymentId!, { phase: "pre_arbitration", respond_by: sec(2 * DAY), lifecycle: [{ change: { new: { parent_id: one.id } } }, { change: { new: {} } }] });
  await hook("created", two);
  await poll();
  assert.deepEqual([(await rowOf(one.id)).status, (await rowOf(two.id)).status], ["won", "open"]);
  assert.deepEqual([(await rowOf(one.id)).paymentId, (await rowOf(two.id)).paymentId], [p.id, p.id]);
  assert.equal(((await get(boss, `/${two.id}`)).body as DisputeDetail).parentId, one.id);
});

test("staff hear each step once: to answer, due within a day, asked again with a new deadline, lost", async () => {
  const p = await sale();
  const d = dispute(p.razorpayPaymentId!);
  await hook("created", d);
  await poll();
  await poll();
  const line = (await told(boss, d.id))[0]!;
  assert.match(line, /^A buyer’s bank is questioning a payment of ₹615\.94 for Open Mic Night\. Reply by /);
  assert.equal((await told(boss, d.id)).length, 1);
  assert.deepEqual([await told(money, d.id), await told(plain, d.id)], [[], []]);
  t.tick(2 * DAY + HOUR);
  await poll();
  t.tick(15 * MIN);
  await poll();
  assert.deepEqual((await told(boss, d.id)).length, 2);
  assert.match((await told(boss, d.id))[1]!, /, or it’s lost\.$/);
  // Evidence in: nothing to say. The bank wants more, by the same time and then by a new one: told again each time.
  change(d, { status: "under_review", evidence: { submitted_at: sec(0) } });
  await poll();
  assert.equal((await told(boss, d.id)).length, 2);
  change(d, { status: "open", evidence: { submitted_at: null } });
  await poll();
  await poll();
  assert.equal((await told(boss, d.id)).length, 3);
  change(d, { respond_by: sec(5 * DAY) });
  await poll();
  assert.equal((await told(boss, d.id)).length, 4);
  t.tick(MIN);
  change(d, { status: "lost", amount_deducted: 61_594 });
  await poll();
  await poll();
  assert.deepEqual((await told(boss, d.id)).slice(4), ["The dispute on a payment of ₹615.94 for Open Mic Night was lost."]);
});

test("one that can't be read is still told, and stops nobody else's", async () => {
  const a = dispute("pay_a"), b = dispute("pay_b");
  await hook("created", a);
  await hook("created", b);
  rzState.down.add(a.id);
  change(b, { status: "won" });
  await poll();
  assert.deepEqual([(await rowOf(a.id)).syncedAt, (await rowOf(b.id)).status], [null, "won"]);
  assert.equal((await told(boss, a.id)).length, 1);
  // Past its deadline there's nothing left to ask of staff.
  const late = dispute("pay_late", { respond_by: sec(-MIN) });
  await hook("created", late);
  await poll();
  assert.equal((await told(boss, late.id)).length, 0);
});

test("the hourly list finds what no webhook told: the last 7 days, past the first 100", async () => {
  for (let i = 0; i < 101; i++) dispute(`pay_l${i}`, { status: "closed", created_at: sec(-DAY) });
  const missed = dispute("pay_missed", { created_at: sec(-6 * DAY) });
  const old = dispute("pay_old", { created_at: sec(-9 * DAY) });
  await poll();
  assert.equal((await t.db.select().from(disputes)).length, 0); // not this pass
  listing();
  await poll();
  assert.equal(rzState.calls.filter((c) => c === "/disputes").length, 2);
  assert.equal((await t.db.select().from(disputes)).length, 102);
  assert.equal((await rowOf(missed.id)).status, "open");
  assert.equal(await rowOf(old.id), undefined);
  assert.equal((await told(boss, missed.id)).length, 1);
});

test("one that ended days before we heard of it is listed, not announced; a list that fails stops nothing else", async () => {
  const past = dispute("pay_past", { status: "lost", created_at: sec(-6 * DAY), resolved_at: sec(-5 * DAY) });
  const open = dispute("pay_open");
  listing();
  await poll();
  assert.deepEqual([(await rowOf(past.id)).status, await told(boss, past.id)], ["lost", []]);
  change(open, { status: "lost" });
  rzState.down.add("list");
  await poll();
  assert.deepEqual([(await rowOf(open.id)).status, (await told(boss, open.id)).length], ["lost", 2]);
  // One we knew that was lost while Razorpay couldn't be read for days: still told.
  const known = dispute("pay_known");
  await hook("created", known);
  await poll();
  t.tick(3 * DAY);
  change(known, { status: "lost", resolved_at: sec(-2 * DAY) });
  await poll();
  assert.equal((await told(boss, known.id)).at(-1), "The dispute on a payment of ₹615.94 was lost.");
});

test("two webhooks at once for a new dispute write it once", async () => {
  const p = await sale();
  const d = dispute(p.razorpayPaymentId!);
  assert.deepEqual(await Promise.all([hook("created", d), hook("under_review", d), hook("created", d)]), [200, 200, 200]);
  assert.equal((await t.db.select().from(disputes)).length, 1);
});

test("HQ: only holders of Disputes; to answer first by deadline; one is logged; the Dashboard counts them", async () => {
  const p = await sale(), s = await sale("slot");
  const later = dispute(p.razorpayPaymentId!, { respond_by: sec(3 * DAY) });
  const soon = dispute(s.razorpayPaymentId!, { respond_by: sec(DAY), created_at: sec(-DAY) });
  const sent = dispute("pay_sent", { status: "under_review", evidence: { submitted_at: sec(0) }, created_at: sec(-2 * DAY) });
  const done = dispute("pay_done", { status: "closed" });
  for (const d of [later, soon, sent, done]) await hook("created", d);
  await poll();
  for (const u of [plain, money]) for (const path of ["", `/${soon.id}`]) assert.equal((await get(u, path)).status, 404, path);
  assert.equal((await t.call("GET", "/galaxy/money/disputes")).status, 401);

  const all = await list();
  assert.deepEqual(all.disputes.map((d) => [d.id, d.state]), [[soon.id, "toAnswer"], [later.id, "toAnswer"], [done.id, "closed"], [sent.id, "sent"]]);
  assert.deepEqual([all.total, all.page, all.pageSize], [4, 1, 50]);
  assert.deepEqual([all.disputes[0]!.hostName, all.disputes[0]!.eventTitle, all.disputes[1]!.eventTitle, all.disputes[1]!.userName], ["Corner Courts", null, "Open Mic Night", "Riya Kapoor"]);
  assert.equal(all.disputes[0]!.respondBy, new Date(soon.respond_by! * 1000).toISOString());
  assert.deepEqual((await list("?state=sent")).disputes.map((d) => d.id), [sent.id]);
  assert.equal((await list("?state=toAnswer")).total, 2);
  assert.equal((await list("?state=nope&page=2")).disputes.length, 0);

  const logs = () => t.db.select().from(auditLog).where(eq(auditLog.action, "money.dispute.view"));
  const before = (await logs()).length;
  const one = await get(boss, `/${soon.id}`);
  assert.deepEqual([one.status, one.body.id, one.body.paymentId, one.body.syncedAt], [200, soon.id, s.id, at().toISOString()]);
  assert.equal((await get(boss, "/disp_none")).status, 404);
  const seen = await logs();
  assert.equal(seen.length, before + 1);
  assert.deepEqual([seen.at(-1)!.targetHost, seen.at(-1)!.data], [venueId, { disputeId: soon.id }]);

  const waiting = async (u: P) => (await t.call("GET", "/galaxy/dashboard", undefined, u.access)).body.waiting;
  assert.equal((await waiting(boss)).disputes, 2);
  assert.equal("disputes" in (await waiting(money)), false);
});

test("no money moves: a dispute opened then lost leaves the payment, its refunds, payouts and earnings as they were", async () => {
  const p = await sale();
  const all = async () => ({
    pays: await t.db.select().from(payments).where(eq(payments.id, p.id)), backs: await t.db.select().from(refunds), outs: await t.db.select().from(payouts),
    tickets: await t.db.select().from(bookings).where(eq(bookings.id, p.bookingId!)), earned: await earningsOf(t.db, { eventIds: [eventId] }, at()),
  });
  const before = await all();
  assert.ok(before.earned[0]!.availablePaise > 0);
  const d = dispute(p.razorpayPaymentId!);
  await hook("created", d);
  await poll();
  change(d, { status: "lost", amount_deducted: 61_594 });
  await poll();
  assert.equal((await rowOf(d.id)).status, "lost");
  assert.deepEqual(await all(), before);
});

test("a dispute takes the event's lock (a slot's: its host's) before its payment's, so a payout being asked for goes first", async () => {
  for (const kind of ["ticket", "slot"] as const) {
    const p = await sale(kind);
    const d = dispute(p.razorpayPaymentId!);
    let noted = false;
    let write: Promise<unknown> = Promise.resolve();
    await t.db.transaction(async (tx) => {
      // As askPayout holds it.
      if (kind === "ticket") await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for("update");
      else await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, venueId)).for("no key update");
      write = noteDispute(t.db, d, t.now()).then(() => (noted = true));
      // Until it's seen waiting on a lock, for up to 5 seconds.
      let waits = 0;
      for (let i = 0; i < 100 && !waits; i++) {
        await new Promise((r) => setTimeout(r, 50));
        waits = Number((await tx.execute<{ n: number }>(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`))[0]!.n);
      }
      assert.equal(waits, 1, kind);
      assert.equal(noted, false, kind);
      // It waits without holding the payment, so whoever has the event can still take that.
      await tx.select({ id: payments.id }).from(payments).where(eq(payments.id, p.id)).for("update", { noWait: true });
    });
    await write;
    assert.equal((await rowOf(d.id)).paymentId, p.id, kind);
  }
});
