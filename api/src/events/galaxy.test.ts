import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { testApp } from "../testkit.ts";
import { auditLog, bookings, deliveries, events, inboxItems, noticeJobs, staffGrants, staffRoles } from "../db/schema.ts";

// Galaxy's Events (X1): the list, one event, unpublish and cancel; and the host's fee plan.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(7_000_000 + ++n * 11).padStart(9, "0")}`;
const HOUR = 3600_000, DAY = 24 * HOUR;

const join = async () => {
  const p = phone();
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const staff = async () => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.hosts, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
let hn = 0;
const start = async (u: P) => (await as(u)("POST", "/hosts", { name: `Punchline ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string };
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
// Typed by hand, as Event Partner sends it: no coordinates.
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad" };

// A published event with one free ticket type.
const publish = async (u: P, hostId: string) => {
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  form.set("image", new File([(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer()) as BlobPart], "p.png", { type: "image/png" }));
  const up = await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal(up.status, 200);
  const set = await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(DAY), endsAt: iso(DAY + 2 * HOUR), place });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.place.lat, null);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 0 });
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { ...e, tier: tier.body.id as string };
};
const R = { reason: "Checked with the host" };

test("Galaxy's event routes are for holders of Events only", async () => {
  const a = await join(), nobody = await join();
  const e = await publish(a, (await start(a)).id);
  for (const [m, path, body] of [
    ["GET", "/galaxy/events"],
    ["GET", `/galaxy/events/${e.id}`],
    ["POST", `/galaxy/events/${e.id}/unpublish`, R],
    ["POST", `/galaxy/events/${e.id}/cancel`, R],
  ] as [string, string, unknown?][]) {
    assert.equal((await as(nobody)(m, path, body)).status, 404, path);
    assert.equal((await as(a)(m, path, body)).status, 404, path); // the host's own Admin isn't staff
    assert.equal((await t.call(m, path, body)).status, 401, path);
  }
});

test("the list filters by status and host, newest first; one event comes with its tickets and counts", async () => {
  const a = await join(), st = await staff();
  const h = await start(a);
  const e = await publish(a, h.id);
  t.tick(1000);
  const d = (await as(a)("POST", `/hosts/${h.id}/events`, { title: "Later draft" })).body;
  const all = await as(st)("GET", `/galaxy/events?host=${h.id}`);
  assert.equal(all.status, 200);
  assert.deepEqual(all.body.events.map((x: any) => x.id), [d.id, e.id]);
  assert.equal(all.body.total, 2);
  assert.equal(all.body.events[1].host.id, h.id);
  assert.deepEqual((await as(st)("GET", `/galaxy/events?host=${h.id}&status=draft`)).body.events.map((x: any) => x.id), [d.id]);
  assert.equal((await as(st)("GET", "/galaxy/events?status=bogus")).status, 400);
  assert.equal((await as(st)("GET", "/galaxy/events?host=nope")).status, 400);

  const one = await as(st)("GET", `/galaxy/events/${e.id}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.event.slug, e.slug);
  assert.equal(one.body.tickets.length, 1);
  assert.equal(one.body.tickets[0].sold, 0);
  assert.equal(one.body.bookings, 0);
  assert.ok(!("onlineLink" in one.body.event)); // for ticket holders only
  assert.equal((await as(st)("GET", "/galaxy/events/not-a-uuid")).status, 404);
});

test("unpublish is refused once anyone has booked, and goes back to draft otherwise, logged", async () => {
  const a = await join(), b = await join(), st = await staff();
  const h = await start(a);
  const booked = await publish(a, h.id);
  assert.equal((await as(b)("POST", `/events/${booked.id}/book`, { ticketTypeId: booked.tier, quantity: 1 })).status, 201);
  const no = await as(st)("POST", `/galaxy/events/${booked.id}/unpublish`, R);
  assert.equal(no.status, 409);
  assert.equal(no.body.error, "hasBookings");
  assert.equal((await as(st)("GET", `/galaxy/events/${booked.id}`)).body.tickets[0].sold, 1);
  // A cancelled booking still counts: its holder had a ticket to a live event.
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, booked.id));
  assert.equal((await as(st)("POST", `/galaxy/events/${booked.id}/unpublish`, R)).status, 409);

  const e = await publish(a, h.id);
  assert.equal((await as(st)("POST", `/galaxy/events/${e.id}/unpublish`, {})).status, 400);
  const ok = await as(st)("POST", `/galaxy/events/${e.id}/unpublish`, R);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.status, "draft");
  assert.equal((await as(st)("POST", `/galaxy/events/${e.id}/unpublish`, R)).status, 409);
  const [log] = await t.db.select().from(auditLog).where(and(eq(auditLog.action, "events.unpublish"), eq(auditLog.targetHost, h.id)));
  assert.equal(log!.actorId, st.me.id);
  assert.equal(log!.reason, R.reason);
  assert.ok(t.notices.some((x) => x.kind === "staffRiskyAction" && x.data?.action === "events.unpublish"));
  // The host's Admins hear it too, with the reason.
  assert.ok(t.notices.some((x) => x.kind === "eventTakenDown" && "userId" in x.to && x.to.userId === a.me.id && x.data?.eventId === e.id && x.data?.reason === R.reason));
  // Staff on the host's team never act on it.
  const own = await start(st);
  const mine = await publish(st, own.id);
  assert.equal((await as(st)("POST", `/galaxy/events/${mine.id}/unpublish`, R)).status, 403);
});

// A move is told to its own page's holders: an unpublish reaches Events, never a role with only Hosts, which can't make it either.
test("an unpublish is told to Events holders, not to a Hosts-only role", async () => {
  const a = await join();
  const [ev, ho] = await t.db.insert(staffRoles).values([{ name: "Events desk", permissions: ["events"] }, { name: "Hosts desk", permissions: ["hosts"] }]).returning();
  const grant = async (roleId: string) => {
    const s = await join();
    await t.db.insert(staffGrants).values({ userId: s.me.id, roleId, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
    return s;
  };
  const doer = await grant(ev!.id), peer = await grant(ev!.id), hostsOnly = await grant(ho!.id);
  const e = await publish(a, (await start(a)).id);
  assert.equal((await as(hostsOnly)("POST", `/galaxy/events/${e.id}/unpublish`, R)).status, 404);
  assert.equal((await as(doer)("POST", `/galaxy/events/${e.id}/unpublish`, R)).status, 200);
  const told = (u: P) => t.notices.some((x) => x.kind === "staffRiskyAction" && x.data?.action === "events.unpublish" && "userId" in x.to && x.to.userId === u.me.id);
  assert.ok(told(peer));
  assert.ok(!told(hostsOnly));
});

test("Galaxy cancels as the host does: its bookings with it", async () => {
  const a = await join(), b = await join(), st = await staff();
  const e = await publish(a, (await start(a)).id);
  assert.equal((await as(b)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 2 })).status, 201);
  // API27: numbers other than what's true (free: nothing back, no charge) refuse, and nothing is written or logged.
  const inbox = () => t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, b.me.id), eq(inboxItems.kind, "eventCancelled")));
  const stale = await as(st)("POST", `/galaxy/events/${e.id}/cancel`, { reason: "The venue closed", backPaise: 0, chargePaise: 500 });
  assert.deepEqual([stale.status, stale.body.error, stale.body.backPaise, stale.body.chargePaise], [409, "changed", 0, 0]);
  assert.equal((await t.db.select().from(events).where(eq(events.id, e.id)))[0]!.status, "published");
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.action, "events.cancel"))).length, 0);
  assert.equal((await inbox()).length, 0); // API30: nobody told of a cancel that didn't happen
  assert.equal((await t.db.select().from(deliveries).where(eq(deliveries.kind, "eventCancelled"))).length, 0);
  assert.equal((await t.db.select().from(noticeJobs).where(eq(noticeJobs.eventId, e.id))).length, 0);
  const r = await as(st)("POST", `/galaxy/events/${e.id}/cancel`, { reason: "The venue closed", backPaise: 0, chargePaise: 0 });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, "cancelled");
  assert.equal(r.body.cancelReason, "The venue closed");
  const [bk] = await t.db.select().from(bookings).where(eq(bookings.eventId, e.id));
  assert.equal(bk!.status, "cancelledByHost");
  assert.equal((await as(st)("POST", `/galaxy/events/${e.id}/cancel`, R)).body.error, "notNow");
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.action, "events.cancel"))).length, 1);
  // Its holder is told once, from Orbit: staff cancelled it, not the host. By the notice job written with the cancel
  // (API30), one, run after the answer: a worker pass waits for that run.
  assert.equal((await t.db.select().from(noticeJobs).where(eq(noticeJobs.eventId, e.id))).length, 1);
  await t.deliver();
  const got = t.notices.filter((x) => x.kind === "eventCancelled" && "userId" in x.to && x.to.userId === b.me.id);
  assert.equal(got.length, 1);
  assert.deepEqual(got[0]!.data, { eventId: e.id, title: "Open Mic Night", reason: "The venue closed" });
  const items = await inbox();
  assert.equal(items.length, 1);
  assert.equal(items[0]!.fromName, "Orbit");
});

test("a host's Admins pick its fee plan; 3% + 2% until they do", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  assert.equal((await as(a)("GET", `/hosts/${h.id}`)).body.feePlan, "3+2");
  const r = await as(a)("PATCH", `/hosts/${h.id}`, { feePlan: "5+0" });
  assert.equal(r.status, 200);
  assert.equal(r.body.feePlan, "5+0");
  const logged = await t.db.select().from(auditLog).where(and(eq(auditLog.action, "hosts.feePlan"), eq(auditLog.targetHost, h.id)));
  assert.deepEqual(logged.map((l) => [l.actorId, l.data]), [[a.me.id, { from: "3+2", to: "5+0" }]]);
  await as(a)("PATCH", `/hosts/${h.id}`, { feePlan: "5+0", about: "Same plan" });
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.action, "hosts.feePlan"))).length, 1); // unchanged: not logged
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { feePlan: "4+1" })).status, 400);
  assert.equal((await as(out)("PATCH", `/hosts/${h.id}`, { feePlan: "3+2" })).status, 404);
});

test("kind details read publicly by category; staff edit them in Galaxy, logged, never on their own host", async () => {
  const a = await join(), b = await join(), st = await staff(), nobody = await join();
  const h = await start(a);
  const e = await publish(a, h.id);
  const body = { details: { language: "Hindi", teamMin: 2 }, inRoom: true, minAge: 21 };
  const path = `/galaxy/events/${e.id}/details`;
  assert.equal((await as(nobody)("PATCH", path, body)).status, 404);
  assert.equal((await as(a)("PATCH", path, body)).status, 404); // the host's own Admin isn't staff
  assert.equal((await t.call("PATCH", path, body)).status, 401);
  // Staff without Hosts are refused too.
  const other = await join();
  await t.db.insert(staffGrants).values({ userId: other.me.id, roleId: t.roles.people, addedBy: other.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await as(other)("PATCH", path, body)).status, 404);
  for (const bad of [{}, { minAge: 16 }, { details: { criteria: [{ name: "Idea", weight: 50 }] } }]) assert.equal((await as(st)("PATCH", path, bad)).status, 400);
  assert.equal((await as(st)("PATCH", `/galaxy/events/${crypto.randomUUID()}/details`, body)).status, 404);
  // A comedy show keeps comedy's keys only, and no room.
  const r = await as(st)("PATCH", path, body);
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.details, r.body.inRoom, r.body.minAge], [{ language: "Hindi" }, false, 21]);
  const [log] = await t.db.select().from(auditLog).where(eq(auditLog.action, "events.details"));
  assert.equal(log!.actorId, st.me.id);
  assert.deepEqual(log!.data, { eventId: e.id, ...body, languages: ["hindi"] }); // read off the typed line (APP22)

  // A save for the category it's in now keeps another category's keys, whatever a stale form thought it was.
  await as(a)("PATCH", `/events/${e.id}`, { category: "jams" });
  const jams = await as(st)("PATCH", path, { details: { style: "Blues", language: "English" } });
  assert.deepEqual(jams.body.details, { language: "Hindi", style: "Blues" });
  const pub = await t.call("GET", `/public/events/${e.slug}`);
  assert.deepEqual([pub.body.details, pub.body.inRoom, pub.body.minAge, pub.body.teams], [{ style: "Blues" }, false, 21, null]);
  // A stored switch on a non-meetup never shows on a card.
  await t.db.update(events).set({ inRoom: true }).where(eq(events.id, e.id));
  assert.equal((await t.call("GET", "/public/discover")).body.elsewhere.find((x: any) => x.id === e.id).inRoom, false);
  assert.equal((await t.call("GET", "/public/search?q=open+mic")).body.events.find((x: any) => x.id === e.id).inRoom, false);
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.inRoom, false);
  // A hackathon counts its confirmed bookings as teams; a meetup shows its room.
  assert.equal((await as(b)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 1 })).status, 201);
  await as(a)("PATCH", `/events/${e.id}`, { category: "hackathons", details: { teamMin: 2 } });
  const hack = (await t.call("GET", `/public/events/${e.slug}`)).body;
  assert.deepEqual([hack.details, hack.teams], [{ teamMin: 2 }, 1]);
  await as(a)("PATCH", `/events/${e.id}`, { category: "meetups", inRoom: true });
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.inRoom, true);
  assert.equal((await as(b)("GET", "/me/tickets")).body.upcoming[0].event.inRoom, true); // the ticket's card carries it

  // Started: the host can't flip the room, by the switch or by leaving meetups; staff can.
  t.tick(DAY + HOUR);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { inRoom: false })).body.error, "started");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "comedy" })).body.error, "started");
  assert.equal((await as(st)("PATCH", path, { inRoom: false })).body.inRoom, false);

  // A draft's details and age never show on a public path; staff on the host never edit it.
  const d = (await as(a)("POST", `/hosts/${h.id}/events`, { title: "Zebra draft" })).body as { id: string; slug: string };
  await as(a)("PATCH", `/events/${d.id}`, { category: "comedy", startsAt: iso(2 * DAY), endsAt: iso(2 * DAY + HOUR), place, details: { language: "Klingon" }, minAge: 18 });
  assert.equal((await t.call("GET", `/public/events/${d.slug}`)).status, 404);
  const hostSlug = (await as(a)("GET", `/hosts/${h.id}`)).body.slug;
  for (const p of ["/public/discover", "/public/search?q=zebra", "/public/search?category=comedy", `/public/hosts/${hostSlug}/events`]) {
    const got = await t.call("GET", p);
    assert.ok(!JSON.stringify(got.body).includes("Klingon") && !JSON.stringify(got.body).includes(d.id), p);
  }
  const own = await start(st);
  const mine = (await as(st)("POST", `/hosts/${own.id}/events`, { title: "Draft" })).body as { id: string };
  const refused = await as(st)("PATCH", `/galaxy/events/${mine.id}/details`, body);
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error, "ownHost");
});

test("?q= finds by part of a title in any case or by exact slug, narrowed by status and host; no match is empty", async () => {
  const a = await join(), st = await staff();
  const h = await start(a), h2 = await start(a);
  const mk = async (host: string, title: string) => (await as(a)("POST", `/hosts/${host}/events`, { title })).body as { id: string; slug: string };
  const m1 = await mk(h.id, "Zyxwv Lantern Quiz"), m2 = await mk(h2.id, "Zyxwv Lantern Slam");
  await mk(h.id, "50%_off Zyxwv");
  const ids = async (qs: string) => {
    const r = await as(st)("GET", `/galaxy/events?${qs}`);
    assert.equal(r.status, 200, qs);
    return { ids: r.body.events.map((x: any) => x.id).sort(), total: r.body.total as number };
  };
  assert.deepEqual((await ids("q=zYXWV%20lantern")).ids, [m1.id, m2.id].sort());
  assert.deepEqual(await ids(`q=${encodeURIComponent(m1.slug.toUpperCase())}`), { ids: [m1.id], total: 1 });
  assert.deepEqual(await ids("q=qqqqnomatch"), { ids: [], total: 0 });
  assert.deepEqual((await ids(`q=lantern&host=${h2.id}`)).ids, [m2.id]);
  assert.deepEqual(await ids("q=lantern&status=published"), { ids: [], total: 0 });
  assert.equal((await ids("q=lantern&status=draft")).total, 2);
  // % and _ are literal.
  assert.deepEqual(await ids("q=%25%25"), { ids: [], total: 0 });
  assert.equal((await ids("q=0%25_o")).total, 1);
  // 1 char is refused; whitespace only is no q.
  const one = await as(st)("GET", "/galaxy/events?q=z");
  assert.equal(one.status, 400);
  assert.equal(one.body.error, "invalid");
  assert.equal((await as(st)("GET", "/galaxy/events?q=%20%20")).status, 200);
  assert.equal((await ids("q=%20%20")).total, (await ids("")).total);
  assert.equal((await as(st)("GET", "/galaxy/events?q=%20z%20")).status, 400);
  // Not logged.
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.actorId, st.me.id))).length, 0);
});

test("?q= is for holders of Hosts only", async () => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.queues, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await as(s)("GET", "/galaxy/events?q=open")).status, 404);
  const m = await join();
  await t.db.insert(staffGrants).values({ userId: m.me.id, roleId: t.roles.money, addedBy: m.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await as(m)("GET", "/galaxy/events?q=open")).status, 404);
});
