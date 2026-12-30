import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { Apply, AppContent, BroadcastSegment, Opening, RequestEvent, RequestHost, ROLE_PAGES, STAFF_FEATURES, STAFF_PAGES, TeamEvent, TicketType } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { type AskModel, staffPrompt } from "../ask.ts";
import { askLog, auditLog, bookings, documents, events, payments, refunds, reports, staffGrants, staffInvites, supportThreads, ticketTypes, users } from "../db/schema.ts";
import { razorpay } from "../payments/razorpay.ts";
import { actorOf, DEMO, DEMO_FILE, holdersOf, rolesOf } from "../roles/access.ts";
import { reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";
import { startSession } from "./sessions.ts";
import { analyticsSample, dashboardSample, FILES, SAMPLES } from "./review-demo.ts";

// The HQ App Review account is demo-safe (auth/review-demo.ts; build plan "Review account: demo-safe by default"): real
// people's data never reaches it, and no staff route lets it through: a read answers its sample, anything else 403
// "demo". Every registered route is walked, read from the app itself, so a route added later is covered without touching
// this file.

const CODE = "481203";
const ORBIT = "orbit-review@example.com";
const HQ = "hq-review@example.com";
const review = reviewFrom(CODE, `${ORBIT},launch-review@example.com,station-review@example.com,${HQ}`)!;
const device = { name: "iPhone", client: "app" as const };
// Paying on, so the pay routes reach their own checks: Razorpay knows of no payments.
const rz = razorpay({ keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests", fetch: async () => Response.json({ items: [] }) });

// In real people's private data only: public host and event names are public, and public routes show them.
const C = {
  name: "Quillabeth Canarywhistle",
  phone: "9811357924",
  email: "quillabeth.canary@example.com",
  staffName: "Thaddeus Canarybright",
  staffPhone: "9822468135",
  staffEmail: "thaddeus.canary@example.com",
  payment: "pay_CanaryQ7x9Z2kLm",
  refund: "rfnd_CanaryW3v8P1",
  support: "Canary support: my locker code is 4417-QX",
  report: "Canary report: the bouncer took my wallet QX-881",
  inviter: "Ottoline Canaryvane",
  paper: "Canary staff paper QX-7731",
};
const CANARIES = Object.values(C);
const NOT_FOUND = { error: "notFound", message: "There's nothing here." };
// Orbit AI's model, faked: what it was sent is kept in `sent`.
const sent: Anthropic.MessageCreateParamsNonStreaming[] = [];
const fake: AskModel = async (p) => {
  sent.push(p);
  return { type: "message", role: "assistant", content: [{ type: "text", text: "A good week.", citations: null }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } } as Anthropic.Message;
};
const ASSISTANT = "/galaxy/assistant";
const systemText = (p: Anthropic.MessageCreateParamsNonStreaming) => (p.system as Anthropic.TextBlockParam[]).map((b) => b.text).join("\n");

let t: Awaited<ReturnType<typeof testApp>>;
let hqId: string;
let personId: string;
let staffId: string;
let inviteId: string;
let ids: string[]; // path params: canary rows' ids, slugs and order id, and an id that is nobody's

before(async () => {
  t = await testApp({ review, razorpay: rz, ask: fake });
  const as = (token: string) => (m: string, path: string, body?: unknown) => t.call(m, path, body, token);

  // A real person, signed up the usual way, with an email, a public host and event, a paid booking with a refund,
  // a support thread and a report.
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: C.phone })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: C.phone, code: t.lastCode(`+91${C.phone}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: C.name, dob: "1996-04-02", device });
  assert.equal(s.body.step, "signedIn", JSON.stringify(s.body));
  const person = as(s.body.access);
  personId = s.body.me.id;
  await t.db.update(users).set({ email: C.email, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, personId));
  const host = await person("POST", "/hosts", { name: "Sunday Jam", kind: "jam-circle", city: "Hyderabad" });
  assert.equal(host.status, 201, JSON.stringify(host.body));
  const at = new Date(t.now());
  const [e] = await t.db
    .insert(events)
    .values({ hostId: host.body.id, slug: `jam-${randomUUID()}`, title: "Jam night", status: "published", startsAt: new Date(t.now() + 86_400_000), endsAt: new Date(t.now() + 90_000_000), publishedAt: at, createdBy: personId })
    .returning();
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: 50_000 }).returning();
  const [b] = await t.db.insert(bookings).values({ userId: personId, eventId: e!.id, ticketTypeId: tt!.id, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt: at }).returning();
  const [p] = await t.db
    .insert(payments)
    .values({ kind: "ticket", userId: personId, hostId: host.body.id, eventId: e!.id, ticketTypeId: tt!.id, quantity: 1, unitPricePaise: 50_000, plan: "5+0", buyerFeeBps: 500, buyerFeePaise: 2_500, commissionBps: 0, commissionPaise: 0, feeIncluded: false, amountPaise: 52_500, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: C.payment, status: "paid", bookingId: b!.id, createdAt: at, updatedAt: at })
    .returning();
  const [r] = await t.db.insert(refunds).values({ paymentId: p!.id, razorpayPaymentId: C.payment, razorpayRefundId: C.refund, amountPaise: 52_500, reason: "Test", kind: "staff", status: "failed", createdAt: at, updatedAt: at }).returning();
  assert.equal((await person("POST", "/me/support", { app: "orbit", body: C.support })).status, 201);
  assert.equal((await person("POST", "/reports", { eventId: e!.id, reason: "scam", note: C.report })).status, 201);
  const [thread] = await t.db.select().from(supportThreads).where(eq(supportThreads.userId, personId));
  const [report] = await t.db.select().from(reports).where(eq(reports.userId, personId));

  // A real staff member, holding People.
  const [staff] = await t.db.insert(users).values({ name: C.staffName, phone: `+91${C.staffPhone}`, phoneVerifiedAt: at, email: C.staffEmail, emailVerifiedAt: at, dob: "1990-01-01" }).returning();
  staffId = staff!.id;
  await t.db.insert(staffGrants).values({ userId: staffId, roleId: t.roles.people, addedBy: staffId, addedAt: new Date(t.now() - 2 * 86_400_000), startsAt: new Date(t.now() - 86_400_000) });

  // A real staff invite to the email that becomes HQ's review email, sent before it did.
  const [inviter] = await t.db.insert(users).values({ name: C.inviter, phone: "+919833557711", phoneVerifiedAt: at, dob: "1990-01-01" }).returning();
  await t.db.insert(staffGrants).values({ userId: inviter!.id, roleId: t.roles.staff, addedBy: inviter!.id, addedAt: new Date(t.now() - 2 * 86_400_000), startsAt: new Date(t.now() - 86_400_000) });
  const [doc] = await t.db.insert(documents).values({ slug: "staff-nda", audience: "staff", title: C.paper, version: 1, body: "Kept private.", publishedAt: at, publishedBy: inviter!.id, createdBy: inviter!.id }).returning();
  const [inv] = await t.db.insert(staffInvites).values({ contact: HQ, roleIds: [t.roles.people], papers: [{ documentId: doc!.id, fields: {} }], reason: "Joining support", invitedBy: inviter!.id, invitedAt: at }).returning();
  inviteId = inv!.id;

  ids = [randomUUID(), personId, staffId, host.body.id, host.body.slug, e!.id, e!.slug, tt!.id, b!.id, p!.id, p!.razorpayOrderId, r!.id, thread!.id, report!.id, inviteId];

  // The HQ reviewer, through the real seed and sign-in.
  await seedReview(t.db, review, t.now());
  t.tick(30_000);
  assert.deepEqual((await t.call("POST", "/auth/code", { to: HQ })).body, { retryIn: 30 });
  const signed = await t.call("POST", "/auth/code/verify", { to: HQ, code: CODE, device });
  assert.equal(signed.body.step, "signedIn", JSON.stringify(signed.body));
  hqId = signed.body.me.id;
});
after(() => t?.close());

// A route's pattern with every param (and *) filled with `v`. Every request also carries ?app=orbit, which routes that
// need it read (/me/support, /me/inbox) and the rest ignore.
const fill = (path: string, v: string) => `${path.replace(/:\w+(\{[^}]*\})?/g, encodeURIComponent(v)).replace(/\*/g, "x")}?app=orbit`;
let n = 0;
// A new session of `userId`: the walk signs its sessions out.
const fresh = async (userId: string) => (await startSession(t.db, t.secret, userId, { ...device, id: `walk-${++n}` } as never, t.now(), "phone", null)).access;
// Each route once, or once per path value in `ids` if it has params, each request on a fresh session of `userId`, so a
// route that signs out or changes the account never stops the walk: status and body text (some answers aren't JSON).
async function* walk(routes: Iterable<[method: string, path: string]>, userId: string) {
  for (const [method, path] of routes)
    for (const v of path.includes(":") ? ids : [""]) {
      const url = fill(path, v);
      t.tick(7_000); // a minute's limits (10 payment checks) never answer for the route
      const res = await t.app.request(url, {
        method,
        headers: { authorization: `Bearer ${await fresh(userId)}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
        body: method === "GET" ? undefined : "{}",
      });
      yield { method, path, url, v, status: res.status, text: await res.text() };
    }
}
// Every registered route as [method, path], once each (ALL as GET), read from the app itself.
const registered = () => [...new Map(t.app.routes.map((r) => [`${r.method} ${r.path}`, [r.method === "ALL" ? "GET" : r.method, r.path] as [string, string]])).values()];
const isGalaxy = ([, path]: [string, string]) => path.startsWith("/galaxy");

const noCanary = (method: string, url: string, text: string) => {
  for (const canary of CANARIES) assert.ok(!text.includes(canary), `${method} ${url} shows "${canary}": ${text.slice(0, 300)}`);
};
// The path params `fill` gave a route's pattern.
const paramsOf = (path: string, v: string) => Object.fromEntries([...path.matchAll(/:(\w+)/g)].map((m) => [m[1]!, v]));
// Every /galaxy route answers HQ's review account exactly the route's sample, or 403 "demo" (every write, and the reads
// in GETS_REFUSED); never one not GET but Orbit AI's, whose "{}" is 400 (it reached the Dashboard's sample). Every other
// review account gets exactly the 404 on every one.
async function galaxyWalk(userId: string, samples: boolean) {
  const audits = (await t.db.select().from(auditLog).where(eq(auditLog.actorId, userId))).length;
  let count = 0;
  for await (const { method, path, url, v, status, text } of walk(registered().filter(isGalaxy), userId)) {
    count++;
    noCanary(method, url, text);
    const sample = samples ? SAMPLES.get(`${method} ${path}`) : undefined;
    if (samples && method === "POST" && path === ASSISTANT) {
      assert.equal(status, 400, `${method} ${url}: ${status} ${text.slice(0, 300)}`);
      assert.equal(JSON.parse(text).error, "invalid");
    } else if (sample) {
      assert.equal(status, 200, `${method} ${url}: ${text.slice(0, 300)}`);
      assert.deepEqual(JSON.parse(text), JSON.parse(JSON.stringify(sample(t.now(), { app: "orbit" }, paramsOf(path, v)))), `${method} ${url}`);
    } else if (samples) {
      assert.equal(status, 403, `${method} ${url}: ${status} ${text.slice(0, 300)}`);
      assert.deepEqual(JSON.parse(text), FILES.has(`${method} ${path}`) ? DEMO_FILE : DEMO, `${method} ${url}`);
    } else {
      assert.equal(status, 404, `${method} ${url}: ${status} ${text.slice(0, 300)}`);
      assert.deepEqual(JSON.parse(text), NOT_FOUND, `${method} ${url}`);
    }
  }
  // No staff handler ran for it: each writes an audit row (the Dashboard's dashboard.view among them).
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.actorId, userId))).length, audits);
  return count;
}

// The staff reads HQ's account is refused like a write: no hq screen reads two, and two are files (FILES).
const GETS_REFUSED = ["GET /galaxy/activity", "GET /galaxy/applications/:id/resume", "GET /galaxy/pm/tokens", "GET /galaxy/signatures/:id/pdf"];

test("every staff read has a sample but GETS_REFUSED, and every sample is a registered read", () => {
  const gets = registered().filter((r) => isGalaxy(r) && r[0] === "GET").map(([m, p]) => `${m} ${p}`);
  assert.deepEqual(gets.filter((k) => !SAMPLES.has(k)).sort(), GETS_REFUSED);
  assert.deepEqual([...SAMPLES.keys()].filter((k) => !gets.includes(k)), []);
  assert.equal(SAMPLES.size, 54);
  assert.deepEqual([...FILES].filter((k) => !GETS_REFUSED.includes(k)), []);
});

test("the walk: no canary anywhere, and every /galaxy route answers exactly its sample or demo", async () => {
  const all = registered();
  const galaxy = all.filter(isGalaxy);
  const gets = all.filter((r) => r[0] === "GET" && !isGalaxy(r));
  const rest = all.filter((r) => r[0] !== "GET" && !isGalaxy(r));
  await galaxyWalk(hqId, true);
  for await (const { method, url, text } of walk(gets, hqId)) noCanary(method, url, text);
  // Last, for canaries only: the rest act on the account's own things (sign out, devices, saves, deletion, booking),
  // which are the reviewer's to do, so what they answer is theirs.
  for await (const { method, url, text } of walk(rest, hqId)) noCanary(method, url, text);
  const counts = { galaxy: galaxy.length, galaxyNotGet: galaxy.filter((r) => r[0] !== "GET").length, gets: gets.length, rest: rest.length };
  assert.ok(counts.galaxy > 100 && counts.galaxyNotGet > 50 && counts.gets > 50 && counts.rest > 50, JSON.stringify(counts));
  console.log(`[walk] ${all.length} routes, ${n} requests: ${counts.galaxy} /galaxy (${counts.galaxyNotGet} not GET), ${counts.gets} other GET, ${counts.rest} other not GET`);

  // The invite to its email stayed the real person's: unread, and never declined by the walk.
  assert.equal((await t.call("GET", "/me/staff-invite", undefined, await fresh(hqId))).body, null);
  const [inv] = await t.db.select().from(staffInvites).where(eq(staffInvites.id, inviteId));
  assert.equal(inv!.endedAt, null);
});

test("the Dashboard's sample is the one requirePage answers, keyed by the route as mounted", async () => {
  const r = await t.call("GET", "/galaxy/dashboard", undefined, await fresh(hqId));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, JSON.parse(JSON.stringify(dashboardSample(t.now()))));
  // Home's numbers agree with each other, as the real answer's do.
  const sum = (d: { count: number }[]) => d.reduce((n, x) => n + x.count, 0);
  const days = (r.body.people.days as { day: string }[]).map((d) => d.day);
  assert.equal(days.length, 30);
  assert.equal(days[29], new Date(t.now() + 330 * 60_000).toISOString().slice(0, 10)); // today, in IST
  for (const block of [r.body.people, r.body.bookings, r.body.revenue]) {
    assert.equal(block.today, block.days[29].count);
    assert.equal(block.week, sum(block.days.slice(23)));
    assert.equal(block.prevWeek, sum(block.days.slice(16, 23)));
  }
  const a = r.body.people.active;
  assert.equal(a.day, a.days[29].count);
  assert.ok(a.week >= Math.max(...a.days.slice(23).map((d: { count: number }) => d.count)) && a.week <= sum(a.days.slice(23)));
  assert.ok(a.prevWeek >= Math.max(...a.days.slice(16, 23).map((d: { count: number }) => d.count)) && a.prevWeek <= sum(a.days.slice(16, 23)));
  assert.ok(a.month >= a.week && a.month <= r.body.people.total);
  const { sends, tickets } = r.body;
  assert.equal(sends.today, sends.days[29].count);
  assert.equal(sends.week, sum(sends.days.slice(23)));
  assert.equal(sends.prevWeek, sum(sends.days.slice(16, 23)));
  assert.equal(sends.delivered.week, sum(sends.delivered.days.slice(23)));
  for (const series of [sends.days, sends.delivered.days, tickets.opened, tickets.closed]) {
    assert.deepEqual(series.map((d: { day: string }) => d.day), days);
    assert.ok(series.every((d: { count: number }) => Number.isInteger(d.count) && d.count >= 0));
  }
  assert.ok(sends.days.every((d: { count: number }, i: number) => sends.delivered.days[i].count <= d.count));
  assert.ok(r.body.waiting.tickets <= tickets.open);
  assert.deepEqual(Object.keys(r.body.waiting).sort(), ["disputes", "ownerRequests", "papers", "payoutAccounts", "payouts", "refundAsks", "refunds", "reports", "requests", "support", "tickets", "verifyRequests"]);

  // Another review account gets no sample, only the 404.
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: ORBIT });
  const o = await t.call("POST", "/auth/code/verify", { to: ORBIT, code: CODE, device });
  const other = await t.call("GET", "/galaxy/dashboard", undefined, o.body.access);
  assert.equal(other.status, 404);
  assert.deepEqual(other.body, NOT_FOUND);
});

test("Orbit AI answers HQ's reviewer from the Dashboard's sample, with no audit row", async () => {
  const audits = (await t.db.select().from(auditLog).where(eq(auditLog.actorId, hqId))).length;
  sent.length = 0;
  const r = await t.call("POST", ASSISTANT, { messages: [{ from: "you", text: "How did this week go?" }] }, await fresh(hqId));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body, { reply: "A good week." });
  assert.equal(systemText(sent[0]!), staffPrompt(dashboardSample(t.now()), { owner: false, pages: [...ROLE_PAGES], features: [...STAFF_FEATURES], confirmed: true, demo: true }, t.now()));
  noCanary("POST", ASSISTANT, JSON.stringify(sent[0]));
  const rows = await t.db.select().from(askLog).where(eq(askLog.userId, hqId));
  assert.deepEqual(rows.map((x) => [x.question, x.surface]), [["How did this week go?", "hq"]]);
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.actorId, hqId))).length, audits);
});

test("the Analytics sample agrees with the Dashboard's, as the real answers do", async () => {
  const r = await t.call("GET", "/galaxy/analytics", undefined, await fresh(hqId));
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, JSON.parse(JSON.stringify(analyticsSample(t.now()))));
  const a = analyticsSample(t.now());
  const d = dashboardSample(t.now());
  const sum = (ns: number[]) => ns.reduce((n, x) => n + x, 0);
  const { prevWeek: _, days: activeDays, ...active } = d.people!.active;
  assert.deepEqual(a.active, active);
  assert.deepEqual(a.days.map((x) => ({ day: x.day, count: x.active })), activeDays);
  assert.deepEqual(a.days.map((x) => ({ day: x.day, count: x.new })), d.people!.days);
  for (const x of a.days) assert.equal(x.returning, x.active - x.new);
  assert.equal(a.bookings.total, sum(a.bookings.days.map((x) => x.count)));
  assert.equal(a.bookings.confirmed, sum(d.bookings!.days!.map((x) => x.count)));
  assert.equal(a.bookings.total, a.bookings.confirmed + a.bookings.cancelled);
  assert.equal(a.bookings.paid + a.bookings.free, a.bookings.confirmed);
  assert.equal(sum(a.bookings.sources.map((x) => x.count)), a.bookings.confirmed);
  assert.equal(a.checkIn.rate, d.bookings!.checkInRate);
  assert.equal(a.checkIn.rate, Math.round((a.checkIn.admitted / a.checkIn.tickets) * 100) / 100);
  assert.deepEqual(a.revenue!.days, d.revenue!.days);
  assert.equal(a.revenue!.gross, sum(a.revenue!.days.map((x) => x.count)));
  assert.equal(sum(a.revenue!.kinds.map((x) => x.count)), a.revenue!.gross);
  for (const tally of [a.ages, a.genders]) assert.equal(sum(tally.map((x) => x.count)), d.people!.total);
  assert.ok(sum(a.cities.map((x) => x.count)) <= d.people!.total);
  assert.ok(sum(a.platforms.map((x) => x.count)) >= a.active.month && a.platforms.every((x) => x.count <= a.active.month));
  // Eight Monday cohorts, newest last, each ending before this week; a week after is known once it has ended.
  assert.equal(a.retention.length, 8);
  for (const [i, c] of a.retention.entries()) {
    assert.equal(new Date(`${c.week}T00:00:00Z`).getUTCDay(), 1);
    if (i) assert.equal(Date.parse(c.week) - Date.parse(a.retention[i - 1]!.week), 7 * 86_400_000);
    c.weeks.forEach((w, k) => assert.equal(w === null, Date.parse(c.week) + (7 * (k + 2) * 86_400_000) - 330 * 60_000 > t.now(), `${c.week} week ${k + 1}`));
  }
  assert.equal(a.retention.at(-1)!.weeks[0], null); // last week's sign-ups: this week hasn't ended
  assert.notEqual(a.retention[0]!.weeks[3], null);
  assert.ok(a.since! <= a.retention[0]!.week);
});

test("it holds nothing: no features, never a holder, and staff to the hq app only as a demo", async () => {
  const [u] = await t.db.select().from(users).where(eq(users.id, hqId));
  assert.deepEqual(await actorOf(t.db, u!, t.now()), { id: hqId, owner: false, pages: [] });
  assert.equal((await rolesOf(t.db, u!, t.now())).staff?.demo, true);
  for (const p of STAFF_PAGES) assert.ok(!(await holdersOf(t.db, [p], new Date(t.now()))).includes(hqId), p);
  assert.ok((await holdersOf(t.db, ["users"], new Date(t.now()))).includes(staffId)); // the check can see a holder
});

test("whatever it holds: HQ's with all six roles, and Orbit's as the platform owner, still get only the sample, demo or 404", async () => {
  for (const f of STAFF_FEATURES)
    await t.db.insert(staffGrants).values({ userId: hqId, roleId: t.roles[f], addedBy: staffId, addedAt: new Date(t.now() - 2 * 86_400_000), startsAt: new Date(t.now() - 86_400_000) });
  const [hq] = await t.db.select().from(users).where(eq(users.id, hqId));
  assert.equal((await rolesOf(t.db, hq!, t.now())).staff?.demo, true); // never its real grants
  await galaxyWalk(hqId, true);

  const [orbit] = await t.db.update(users).set({ platformOwner: true }).where(eq(users.email, ORBIT)).returning();
  try {
    assert.equal((await rolesOf(t.db, orbit!, t.now())).staff, null);
    for (const p of STAFF_PAGES) {
      const holders = await holdersOf(t.db, [p], new Date(t.now()));
      assert.ok(!holders.includes(hqId) && !holders.includes(orbit!.id), p);
    }
    await galaxyWalk(orbit!.id, false);
  } finally {
    await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, orbit!.id));
  }
});

// A sample at a fixed moment, as requirePage would answer it.
const sampleAt = (at: number, route: string, query: Record<string, string> = {}, params: Record<string, string> = {}) =>
  JSON.parse(JSON.stringify(SAMPLES.get(`GET ${route}`)!(at, query, params)));

test("pinned money: the Late Show earns 63,406 paise, and Tara's ask refunded her 49,900", () => {
  const at = Date.parse("2026-12-24T15:00:00+05:30");
  const late = sampleAt(at, "/galaxy/money/payouts").earnings.find((e: { eventTitle: string }) => e.eventTitle === "Marigold Late Show");
  assert.equal(late.earningsPaise, 63_406);
  assert.equal(late.requestedPaise, 63_406);
  const r801 = sampleAt(at, "/galaxy/money/payments/:id", {}, { id: "00000000-0000-4000-8000-000000000603" }).refunds[0];
  assert.deepEqual([r801.id, r801.amountPaise], ["00000000-0000-4000-8000-000000000801", 49_900]);
});

test("at any clock time: starts on India's whole hours, 305 on now, and 306 over before its refund and payout ask", () => {
  const times = ["2026-12-24T00:00:00+05:30", "2026-12-24T08:59:00+05:30", "2026-12-31T23:30:00+05:30", "2027-01-31T23:30:00+05:30", "2027-02-28T23:59:00+05:30", "2027-06-15T12:10:00+05:30"];
  for (const iso of times) {
    const at = Date.parse(iso);
    const event = (id: number) => sampleAt(at, "/galaxy/events/:id", {}, { id: `00000000-0000-4000-8000-000000000${id}` }).event;
    for (const e of sampleAt(at, "/galaxy/events").events) {
      if (!e.startsAt) continue;
      const ist = new Date(Date.parse(e.startsAt) + 330 * 60_000);
      assert.deepEqual([ist.getUTCMinutes(), ist.getUTCSeconds(), ist.getUTCMilliseconds()], [0, 0, 0], `${iso} ${e.title} ${e.startsAt}`);
    }
    const on = event(305);
    assert.ok(Date.parse(on.startsAt) <= at - 3_600_000 && Date.parse(on.endsAt) > at, `${iso} 305`);
    const late = event(306);
    const r803 = sampleAt(at, "/galaxy/money/refunds").open.find((r: { id: string }) => r.id.endsWith("803"));
    const ask = sampleAt(at, "/galaxy/money/payouts").payouts.find((p: { id: string }) => p.id.endsWith("1401"));
    assert.ok(Date.parse(late.endsAt) < Date.parse(r803.createdAt) && Date.parse(r803.createdAt) < Date.parse(ask.createdAt), `${iso} 306`);
    assert.ok(sampleAt(at, "/galaxy/check-in").events.some((e: { id: string }) => e.id === late.id), `${iso} 306 at the door`);
  }
});

test("HQ's samples parse with the contract's schemas, and each list's ids open their own detail", async () => {
  const token = await fresh(hqId);
  const get = async (path: string) => {
    const r = await t.call("GET", path, undefined, token);
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.body).slice(0, 300)}`);
    return r.body;
  };
  const content = AppContent.parse((await get("/galaxy/app-content")).content);
  assert.ok(content.ads.length && content.promoted.length, "App Review sees a filled App content page");
  for (const o of (await get("/galaxy/openings")).openings) {
    Opening.parse(o);
    assert.deepEqual(await get(`/galaxy/openings/${o.id}`), o);
    for (const a of (await get(`/galaxy/openings/${o.id}/applications`)).applications) Apply.parse(a);
  }
  for (const b of (await get("/galaxy/notifications/broadcasts")).items) {
    BroadcastSegment.parse(b.segment);
    assert.deepEqual(await get(`/galaxy/notifications/broadcasts/${b.id}`), b);
  }
  for (const status of ["open", "changes", "approved"])
    for (const r of (await get(`/galaxy/event-requests?status=${status}`)).requests) {
      RequestHost.parse(r.host);
      RequestEvent.parse(r.event);
      assert.deepEqual(await get(`/galaxy/event-requests/${r.id}`), r);
    }
  for (const r of (await get("/galaxy/event-requests?kind=verify")).requests) assert.deepEqual(await get(`/galaxy/event-requests/${r.id}`), r);
  for (const e of (await get("/galaxy/events")).events) {
    const page = await get(`/galaxy/events/${e.id}`);
    TeamEvent.omit({ onlineLink: true }).strict().parse(page.event);
    for (const tt of page.tickets) TicketType.parse(tt);
    assert.equal(page.event.id, e.id);
    assert.equal(page.tickets.reduce((n: number, x: { sold: number }) => n + x.sold, 0), e.sold);
    assert.ok(Array.isArray((await get(`/galaxy/events/${e.id}/lineup`)).people));
  }
  // A list's row, opened: the same thing, never another's.
  const same = async (list: { id: string }[], detail: (id: string) => string, idOf: (b: any) => string) => {
    assert.ok(list.length, detail("…"));
    for (const x of list) assert.equal(idOf(await get(detail(x.id))), x.id, detail(x.id));
  };
  await same((await get("/galaxy/people")).people, (id) => `/galaxy/people/${id}`, (b) => b.id);
  await same((await get("/galaxy/staff")).map((g: { userId: string }) => ({ id: g.userId })), (id) => `/galaxy/people/${id}`, (b) => b.id);
  await same(await get("/galaxy/hosts"), (id) => `/galaxy/hosts/${id}`, (b) => b.id);
  for (const status of ["open", "answered", "closed"]) await same((await get(`/galaxy/support?status=${status}`)).threads, (id) => `/galaxy/support/${id}`, (b) => b.id);
  for (const status of ["open", "resolved"]) await same((await get(`/galaxy/reports?status=${status}`)).reports, (id) => `/galaxy/reports/${id}`, (b) => b.id);
  await same((await get("/galaxy/rooms")).rooms.map((r: { eventId: string }) => ({ id: r.eventId })), (id) => `/galaxy/rooms/${id}`, (b) => b.room.eventId);
  await same((await get("/galaxy/check-in")).events, (id) => `/galaxy/check-in/${id}`, (b) => b.event.id);
  await same((await get("/galaxy/money/payments")).payments, (id) => `/galaxy/money/payments/${id}`, (b) => b.payment.id);
  await same((await get("/galaxy/pm/board")).tasks.map((x: { key: string }) => ({ id: x.key })), (id) => `/galaxy/pm/tasks/${id}`, (b) => b.key);
  await same((await get("/galaxy/documents")).documents.map((d: { slug: string }) => ({ id: d.slug })), (id) => `/galaxy/documents/${id}`, (b) => b.versions[0].slug);
  await same((await get("/galaxy/notifications/kinds")).kinds.map((k: { kind: string }) => ({ id: k.kind })), (id) => `/galaxy/notifications/templates/${id}`, (b) => b.kind);
  // A payment's refunds add up to what it can't give back any more.
  for (const p of (await get("/galaxy/money/payments")).payments) {
    const d = await get(`/galaxy/money/payments/${p.id}`);
    if (p.status === "paid") assert.equal(d.refundablePaise + d.refunds.reduce((n: number, r: { amountPaise: number }) => n + r.amountPaise, 0), p.amountPaise);
  }
  // Every money row adds up: sales less commission, any fee included and refunds is earnings, and earnings less paid
  // out, asked for and still waiting is what's available.
  const money = await get("/galaxy/money/payouts");
  for (const e of [...money.earnings, ...money.venues]) {
    assert.equal(e.salesPaise - e.commissionPaise - e.includedPaise - e.refundedPaise, e.earningsPaise, e.eventId ?? e.hostId);
    assert.equal(e.earningsPaise - e.paidOutPaise - e.requestedPaise - (e.waitingPaise ?? 0), e.availablePaise, e.eventId ?? e.hostId);
  }
  for (const p of money.payouts.filter((x: { status: string; eventId: string | null }) => x.status === "requested" && x.eventId))
    assert.equal(money.earnings.find((e: { eventId: string }) => e.eventId === p.eventId).requestedPaise, p.amountPaise);
  // Home's waiting counts are what the lists show.
  const w = dashboardSample(t.now()).waiting!;
  assert.equal(w.requests, (await get("/galaxy/event-requests?status=open")).total);
  assert.equal(w.verifyRequests, (await get("/galaxy/event-requests?kind=verify")).total);
  assert.equal(w.ownerRequests, (await get("/galaxy/event-requests?kind=owner")).total);
  assert.equal(w.support, (await get("/galaxy/support?status=open")).threads.length);
  assert.equal(w.reports, (await get("/galaxy/reports?status=open")).reports.length);
  assert.equal(w.refunds, (await get("/galaxy/money/refunds")).failed.length);
  assert.equal(w.refundAsks, (await get("/galaxy/money/refund-requests")).length);
  assert.equal(w.payouts, money.payouts.filter((x: { status: string }) => x.status === "requested").length);
  assert.equal(w.payoutAccounts, (await get("/galaxy/money/payout-accounts")).filter((a: { state: string }) => a.state === "checking").length);
  assert.equal(w.papers, (await get("/galaxy/documents")).documents.reduce((n: number, d: { waiting: number }) => n + d.waiting, 0));
  assert.equal(dashboardSample(t.now()).tickets!.open, (await get("/galaxy/pm/board")).tasks.filter((x: { status: string }) => !["DONE", "PARKED", "DROPPED"].includes(x.status)).length);
  // The Website page's last 7 days are the Dashboard's website block.
  const site = await get("/galaxy/website/stats");
  const week = site.days.slice(23);
  assert.deepEqual(
    { visitors: week.reduce((n: number, d: { visitors: number }) => n + d.visitors, 0), views: week.reduce((n: number, d: { views: number }) => n + d.views, 0) },
    dashboardSample(t.now()).website,
  );
});

test("Event Partner's and Play Partner's review accounts get the 404 on every staff route", async () => {
  for (const email of ["launch-review@example.com", "station-review@example.com"]) {
    t.tick(30_000);
    await t.call("POST", "/auth/code", { to: email });
    const s = await t.call("POST", "/auth/code/verify", { to: email, code: CODE, device });
    assert.equal(s.body.step, "signedIn", JSON.stringify(s.body));
    for (const [method, path] of registered().filter(isGalaxy)) {
      const res = await t.app.request(fill(path, ids[0]!), {
        method,
        headers: { authorization: `Bearer ${s.body.access}`, "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
        body: method === "GET" ? undefined : "{}",
      });
      assert.equal(res.status, 404, `${email} ${method} ${path}`);
      assert.deepEqual(await res.json(), NOT_FOUND);
    }
  }
});

// Run last: the second makes the staff member the platform owner.
test("the canary person sees their own data on the routes outside /galaxy, so the walk would catch a leak there", async () => {
  const seen = new Set<string>();
  for await (const { text } of walk(registered().filter((r) => r[0] === "GET" && !isGalaxy(r)), personId))
    for (const canary of CANARIES) if (text.includes(canary)) seen.add(canary);
  assert.deepEqual([C.name, C.phone, C.email, C.payment, C.support].filter((c) => !seen.has(c)), []);
});

test("the canaries are where staff see them, so the walk would catch a leak on /galaxy", async () => {
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, staffId));
  const seen = new Set<string>();
  for await (const { text } of walk(registered().filter((r) => r[0] === "GET" && isGalaxy(r)), staffId))
    for (const canary of CANARIES) if (text.includes(canary)) seen.add(canary);
  assert.deepEqual(CANARIES.filter((c) => !seen.has(c)), []);

  // Orbit AI, asked by that same staff member with every block open: counts only, none of what the walk just saw.
  sent.length = 0;
  const r = await t.call("POST", ASSISTANT, { messages: [{ from: "you", text: "Who signed up today?" }] }, await fresh(staffId));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(systemText(sent.at(-1)!), /^Sign-ups: \d+ today/m);
  const all = JSON.stringify(sent.at(-1));
  noCanary("POST", ASSISTANT, all);
  // Nor anything one by one: no public host or event name, no row id, not even the asker's first name.
  for (const s of ["Sunday Jam", "Jam night", C.staffName.split(" ")[0]!, ...ids]) assert.ok(!all.includes(s), `the prompt carries "${s}"`);
});
