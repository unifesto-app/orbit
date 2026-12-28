import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { bookings, coBookings, deliveries, eventActs, eventLoves, events, eventSeries, eventWaitlist, follows, hiddenHosts, hosts, inboxItems, notForMe, notificationPrefs, saves, stationClaims, stations, teamRoles, ticketTypes, users, venues } from "./db/schema.ts";
import { sendNearYou, sendSavedOpens } from "./event-pushes.ts";
import { emailFor, pushFor } from "./notification-emails.ts";
import { releaseHeld } from "./notifications.ts";
import { testApp } from "./testkit.ts";

// "Booking is open" on a saved event and the one near-you push a day (APP21), against a real database. People and events
// are written straight to the tables; each near-you test has its own city, so no test sees another's.

let t: Awaited<ReturnType<typeof testApp>>;
let owner: string;
before(async () => {
  t = await testApp();
  goTo(12);
  owner = await person();
});
after(() => t.close());

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, IST = 330 * MIN;
const goTo = (hour: number) => t.tick((hour * HOUR - ((t.now() + IST) % DAY) + DAY) % DAY || DAY);
const at = (ms: number) => new Date(t.now() + ms);
let n = 0;
const person = async (o: Partial<typeof users.$inferInsert> = {}) =>
  (await t.db.insert(users).values({ name: "Riya", phone: `+918${String(9_300_000 + ++n).padStart(9, "0")}`, dob: "2000-05-01", ...o }).returning())[0]!.id;
const host = async (o: Partial<typeof hosts.$inferInsert> = {}) =>
  (await t.db.insert(hosts).values({ name: `Club ${++n}`, slug: `club-${n}`, kind: "other", city: "Hyderabad", ownerId: owner, createdBy: owner, verifiedAt: at(0), ...o }).returning())[0]!.id;
type Tier = Partial<typeof ticketTypes.$inferInsert>;
const event = async (o: Partial<typeof events.$inferInsert> & { tiers?: Tier[] } = {}) => {
  const { tiers = [{}], startsAt = at(3 * DAY), ...more } = o;
  const [e] = await t.db
    .insert(events)
    .values({
      hostId: more.hostId ?? (await host()), slug: `e-${++n}`, status: "published", title: "Open Mic Night", category: "comedy", startsAt, endsAt: new Date(startsAt!.getTime() + 2 * HOUR), publishedAt: at(-HOUR),
      venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4, createdBy: owner, ...more,
    })
    .returning();
  const made = await t.db.insert(ticketTypes).values(tiers.map((k, i) => ({ eventId: e!.id, name: "General", sortOrder: i, createdAt: at(-2 * HOUR), ...k }))).returning();
  return { ...e!, tier: made[0]!.id };
};
type E = Awaited<ReturnType<typeof event>>;
const save = (userId: string, e: { id: string }, savedAt = at(0)) => t.db.insert(saves).values({ userId, eventId: e.id, savedAt });
const book = async (userId: string, e: E, o: Partial<typeof bookings.$inferInsert> = {}) =>
  void (await t.db.insert(bookings).values({ userId, eventId: e.id, ticketTypeId: e.tier, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt: at(-DAY), ...o }));
const seat = (hostId: string, userId: string, o: Partial<typeof teamRoles.$inferInsert> = {}) =>
  t.db.insert(teamRoles).values({ hostId, role: "admin", contact: `${userId}@x.test`, userId, addedBy: owner, addedAt: at(0), startedAt: at(0), ...o });
const items = (userId: string, kind: string) => t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, userId), eq(inboxItems.kind, kind)));
const opensOf = async (userId: string, kind: string) => (await items(userId, kind)).map((i) => (i.opens as { event: string }).event).sort();
const signUp = async (p: string) => {
  const device = { name: "iPhone", client: "app" as const };
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Boss", dob: "1990-05-01", device })).body as { access: string; me: { id: string } };
};

// ---------- Booking is open ----------

const tick = () => sendSavedOpens({ db: t.db, notify: t.notify, now: t.now });
const heard = async (userId: string, e: { id: string }) => (await opensOf(userId, "savedEventOpens")).filter((x) => x === e.id).length;
let phones = 0;
// Someone signed up, so their saves go through the API, which says whether they wait.
const saver = async (o: Partial<typeof users.$inferInsert> = {}) => {
  t.tick(30_000);
  const u = await signUp(`80095${String(++phones).padStart(5, "0")}`);
  if (Object.keys(o).length) await t.db.update(users).set(o).where(eq(users.id, u.me.id));
  const put = async (e: { id: string }) => assert.equal((await t.call("PUT", `/me/saves/${e.id}`, undefined, u.access)).status, 204);
  return { id: u.me.id, access: u.access, save: put };
};
const waits = async (userId: string) => (await t.db.select().from(saves).where(and(eq(saves.userId, userId), eq(saves.waits, true)))).map((s) => s.eventId);
const sell = (e: E, set: Tier) => t.db.update(ticketTypes).set(set).where(eq(ticketTypes.eventId, e.id));

test("booking opens on a saved event: once, ever, to who saved it before", async () => {
  goTo(10);
  const early = await saver(), late = await saver();
  const e = await event({ tiers: [{ salesStartAt: at(HOUR) }, { salesStartAt: at(3 * HOUR) }] });
  await early.save(e);
  await tick();
  assert.deepEqual([await heard(early.id, e), await waits(early.id)], [0, [e.id]]); // not yet
  t.tick(HOUR);
  await late.save(e); // on sale already
  await Promise.all([tick(), tick()]); // two boxes
  const [item] = await items(early.id, "savedEventOpens");
  assert.deepEqual([item!.text, item!.opens, item!.type], ["You saved Open Mic Night. Booking is open now.", { to: "event", event: e.id }, "reminder"]);
  t.tick(2 * HOUR); // the second type opens
  await tick();
  assert.deepEqual([await heard(early.id, e), await heard(late.id, e), await waits(early.id)], [1, 0, []]);
  // Closed, saved again and opened again: still once, ever.
  await sell(e, { salesStartAt: at(HOUR) });
  assert.equal((await t.call("POST", "/me/saves/remove", { eventIds: [e.id] }, early.access)).status, 204);
  await early.save(e);
  assert.deepEqual(await waits(early.id), [e.id]);
  t.tick(HOUR);
  await tick();
  assert.equal(await heard(early.id, e), 1);
  const mail = emailFor("savedEventOpens", { title: "Open Mic Night" });
  assert.equal(mail.subject, "Booking is open for Open Mic Night");
  assert.doesNotMatch(mail.text, /₹|free/i);
});

test("between two rounds of tickets, a save waits for the next; already on sale, nothing a host does later says it opened", async () => {
  goTo(10);
  const u = await saver(), v = await saver();
  const closed = await event({ tiers: [{ salesEndAt: at(-MIN) }, { salesStartAt: at(HOUR) }] });
  const sold = await event({ tiers: [{ quantity: 1 }, { salesStartAt: at(HOUR) }] });
  await book(await person(), sold);
  for (const e of [closed, sold]) await u.save(e);
  const open = await event();
  await v.save(open);
  await t.db.insert(ticketTypes).values({ eventId: open.id, name: "Regular", sortOrder: 1, createdAt: at(MIN) });
  await t.db.delete(ticketTypes).where(eq(ticketTypes.id, open.tier));
  t.tick(HOUR);
  await tick();
  assert.deepEqual([await heard(u.id, closed), await heard(u.id, sold), await heard(v.id, open)], [1, 1, 0]);
});

test("however the host opens it: the start cleared, moved back, or a new type; not while there's nothing to buy", async () => {
  goTo(10);
  const u = await saver();
  const made = async () => event({ startsAt: at(9 * DAY), tiers: [{ salesStartAt: at(5 * DAY) }] });
  const cleared = await made(), back = await made(), added = await made(), full = await event({ tiers: [{ salesStartAt: at(HOUR), quantity: 1 }] });
  for (const e of [cleared, back, added, full]) await u.save(e);
  await sell(cleared, { salesStartAt: null });
  await sell(back, { salesStartAt: at(-3 * DAY) });
  await t.db.insert(ticketTypes).values({ eventId: added.id, name: "Early", sortOrder: 1 });
  await book(await person(), full);
  t.tick(HOUR);
  await tick();
  for (const e of [cleared, back, added]) assert.equal(await heard(u.id, e), 1);
  assert.deepEqual([await heard(u.id, full), await waits(u.id)], [0, [full.id]]);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, full.id)); // a seat after all
  await tick();
  assert.equal(await heard(u.id, full), 1);
});

test("nobody is woken: one that opens at midnight is told at 7, if it's still saved and on sale", async () => {
  goTo(21);
  const u = await saver(), gone = await saver();
  const e = await event({ tiers: [{ salesStartAt: at(3 * HOUR) }] }), shut = await event({ tiers: [{ salesStartAt: at(3 * HOUR), salesEndAt: at(5 * HOUR) }] });
  for (const x of [u, gone]) await x.save(e);
  await u.save(shut);
  t.tick(4 * HOUR);
  await tick();
  assert.equal(await heard(u.id, e), 0);
  await t.call("POST", "/me/saves/remove", { eventIds: [e.id] }, gone.access);
  goTo(7);
  await tick();
  assert.deepEqual([await heard(u.id, e), await heard(gone.id, e), await heard(u.id, shut)], [1, 0, 0]);
});

test("Undo brings the wait back; an event that starts or is cancelled ends it", async () => {
  goTo(10);
  const u = await saver();
  const [e, off, soon] = [await event({ tiers: [{ salesStartAt: at(HOUR) }] }), await event({ tiers: [{ salesStartAt: at(HOUR) }] }), await event({ startsAt: at(HOUR), tiers: [{ salesStartAt: at(2 * HOUR) }] })];
  for (const x of [e, off, soon]) await u.save(x);
  await t.call("POST", "/me/saves/remove", { eventIds: [e.id] }, u.access);
  assert.equal((await t.call("POST", "/me/saves/restore", { saves: [{ eventId: e.id, at: at(-MIN).toISOString() }], lists: {} }, u.access)).status, 204);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, off.id));
  t.tick(HOUR);
  await tick();
  assert.deepEqual([await heard(u.id, e), await heard(u.id, off), await heard(u.id, soon), await waits(u.id)], [1, 0, 0, []]);
});

test("who isn't told: a ticket, the team, under 21, suspended or leaving; and only events that open", async () => {
  goTo(10);
  const wait = (userId: string, e: { id: string }) => t.db.insert(saves).values({ userId, eventId: e.id, savedAt: at(0), waits: true });
  const soon = { tiers: [{ salesStartAt: at(HOUR) }] };
  const h = await host(), e = await event({ hostId: h, minAge: 21, ...soon }), other = await event({ hostId: h });
  const ok = await person(), left = await person(), elsewhere = await person();
  const no: Record<string, string> = {
    holds: await person(), admin: await person(), crew: await person(), owner, young: await person({ dob: "2008-01-01" }), noDob: await person({ dob: null }),
    suspended: await person({ suspendedAt: at(0) }), leaving: await person({ deletionRequestedAt: at(0) }),
  };
  await seat(h, no.admin!);
  await seat(h, no.crew!, { role: "crew", eventId: e.id });
  await seat(h, left, { endedAt: at(0), endReason: "left" });
  await seat(h, elsewhere, { role: "crew", eventId: other.id });
  await book(no.holds!, e);
  for (const u of [ok, left, elsewhere, ...Object.values(no)]) await wait(u, e);
  const link = await event({ visibility: "link", ...soon }), paused = await event({ hostId: await host({ status: "paused" }), ...soon });
  for (const x of [link, paused]) await wait(ok, x);
  t.tick(HOUR);
  await tick();
  for (const u of [ok, left, elsewhere]) assert.equal(await heard(u, e), 1);
  for (const [why, u] of Object.entries(no)) assert.equal(await heard(u, e), 0, why);
  assert.deepEqual([await heard(ok, link), await heard(ok, paused), await waits(ok)], [1, 0, [paused.id]]);
});

test("someone who books while the others are being told isn't told", async () => {
  goTo(10);
  const e = await event(), two = [await person(), await person()];
  for (const u of two) await t.db.insert(saves).values({ userId: u, eventId: e.id, savedAt: at(0), waits: true });
  const told: string[] = [];
  await sendSavedOpens({ db: t.db, now: t.now, notify: async (x) => {
    const u = (x.to as { userId: string }).userId;
    told.push(u);
    if (told.length === 1) await book(two.find((y) => y !== u)!, e);
  } });
  assert.equal(told.length, 1);
});

test("one that can't be told keeps waiting, and never stops the rest", async () => {
  goTo(10);
  const e = await event(), a = await person(), b = await person();
  for (const u of [a, b]) await t.db.insert(saves).values({ userId: u, eventId: e.id, savedAt: at(0), waits: true });
  await sendSavedOpens({ db: t.db, now: t.now, notify: async (x, tx) => { if ("userId" in x.to && x.to.userId === a) throw new Error("x"); await t.notify(x, tx); } });
  assert.deepEqual([await heard(a, e), await heard(b, e), await waits(a)], [0, 1, [e.id]]);
  await tick();
  assert.equal(await heard(a, e), 1);
});

// ---------- Near you ----------

let cities = 0;
const city = () => `Town ${++cities}`;
const near = (picks = true) => sendNearYou({ db: t.db, notify: t.notify, now: t.now, picks });
const told = (userId: string) => opensOf(userId, "nearYou");
// The next 18:05 in India, in a fresh city: an event made then was published an hour before.
const evening = () => (goTo(18), t.tick(5 * MIN), city());
// Something over, nowhere on the map, so whoever went has their whole city as near.
const past = (o: Parameters<typeof event>[0] = {}) => event({ city: "Far off", lat: null, lng: null, startsAt: at(-20 * DAY), publishedAt: at(-30 * DAY), ...o });
// Someone in the city who goes to comedy.
const fan = async (c: string, o: Partial<typeof users.$inferInsert> = {}) => {
  const u = await person({ city: c, ...o });
  await book(u, await past(), { createdAt: at(-25 * DAY) });
  return u;
};

test("near you: one push that says what, where and when, once a day, only while picks are on", async () => {
  const c = evening();
  const u = await fan(c), e = await event({ city: c });
  assert.equal(await near(false), false);
  assert.deepEqual(await told(u), []);
  assert.deepEqual(await Promise.all([near(), near()]), [true, true]); // two boxes
  assert.deepEqual(await told(u), [e.id]);
  const day = e.startsAt!.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const [item] = await items(u, "nearYou");
  assert.deepEqual([item!.text, item!.fromName, item!.type], [`Open Mic Night, Jubilee Hills, ${day}`, "Orbit", "near"]);
  assert.deepEqual(pushFor("nearYou", { eventId: e.id, title: e.title, area: e.area, startsAt: e.startsAt!.toISOString() }), {
    title: "Orbit", body: `Open Mic Night, Jubilee Hills, ${day}`, opens: { to: "event", event: e.id },
  });
  assert.deepEqual((await t.db.select().from(deliveries).where(eq(deliveries.userId, u))).map((d) => d.channel), ["push"]); // never an email
  await event({ city: c, startsAt: at(DAY) }); // a better one the same evening
  await near();
  assert.equal((await told(u)).length, 1);
  t.tick(DAY); // neither is new
  await near();
  assert.equal((await told(u)).length, 1);
  t.tick(DAY);
  const f = await event({ city: c });
  await near();
  assert.deepEqual(await told(u), [e.id, f.id].sort());
});

test("near you runs from 18:00 to 19:00 India time only", async () => {
  goTo(17);
  const c = city(), u = await fan(c);
  await event({ city: c });
  t.tick(59 * MIN);
  assert.equal(await near(), false); // 17:59
  t.tick(61 * MIN);
  assert.equal(await near(), false); // 19:00
  t.tick(23 * HOUR);
  assert.equal(await near(), true); // 18:00 the next day: too old by then
  assert.deepEqual(await told(u), []);
});

test("near you: which events", async () => {
  const c = evening();
  // Each alone in a city of its own, with someone who'd like it.
  const only = async (o: Parameters<typeof event>[0] = {}) => {
    const mine = `${c} ${++n}`;
    return { u: await fan(mine), e: await event({ city: mine, ...o }) };
  };
  const yes = [await only(), await only({ tiers: [{ salesStartAt: at(DAY) }] }), await only({ startsAt: at(14 * DAY - MIN) }), await only({ publishedAt: at(-DAY) })];
  const no = [
    await only({ hostId: await host({ verifiedAt: null }) }), await only({ hostId: await host({ visibility: "private" }) }), await only({ hostId: await host({ status: "paused" }) }),
    await only({ visibility: "link" }), await only({ status: "cancelled" }), await only({ startsAt: at(14 * DAY + MIN) }), await only({ startsAt: at(-MIN) }),
    await only({ publishedAt: at(-DAY - 6 * MIN) }), await only({ publishedAt: at(-MIN) }), // before yesterday's 18:00; after today's
    await only({ tiers: [{ salesEndAt: at(-MIN) }] }), await only({ online: true, venue: null, address: null, area: null, city: null, lat: null, lng: null }),
    await only({ tiers: [{ quantity: 1 }] }),
  ];
  await book(await person(), no.at(-1)!.e); // sold out
  await near();
  for (const [i, x] of yes.entries()) assert.deepEqual(await told(x.u), [x.e.id], `yes ${i}`);
  for (const [i, x] of no.entries()) assert.deepEqual(await told(x.u), [], `no ${i}`);
});

test("near you: who, and never an event that's theirs, held, saved, waitlisted, followed, hidden or for older people", async () => {
  const c = evening();
  const h = await host(), e = await event({ city: c, hostId: h, minAge: 21 });
  const ok = await fan(c), shout = await fan(c.toUpperCase());
  await t.db.insert(notificationPrefs).values({ userId: ok, switches: { "push.reminders": false } });
  const no: Record<string, string> = {
    elsewhere: await fan(city()), noCity: await person(), off: await fan(c, { personalise: false }), suspended: await fan(c, { suspendedAt: at(0) }), leaving: await fan(c, { deletionRequestedAt: at(0) }),
    gone: await fan(c, { deletedAt: at(0) }), review: await fan(c, { review: "guest5" }), young: await fan(c, { dob: "2008-01-01" }), reset: await fan(c, { picksSince: at(-HOUR) }), newcomer: await person({ city: c, interests: ["comedy"] }),
    switchOff: await fan(c), holds: await fan(c), saved: await fan(c), waits: await fan(c), follows: await fan(c), followsOff: await fan(c), notForMe: await fan(c), hid: await fan(c), admin: await fan(c), crew: await fan(c), boss: await fan(c),
  };
  await t.db.insert(notificationPrefs).values({ userId: no.switchOff!, switches: { "push.near": false } });
  await book(no.holds!, e);
  await save(no.saved!, e);
  await t.db.insert(eventWaitlist).values({ userId: no.waits!, eventId: e.id, quantity: 1 });
  await t.db.insert(follows).values([{ userId: no.follows!, hostId: h }, { userId: no.followsOff!, hostId: h, notify: "off" }]);
  await t.db.insert(notForMe).values({ userId: no.notForMe!, eventId: e.id });
  await t.db.insert(hiddenHosts).values({ userId: no.hid!, hostId: h });
  await seat(h, no.admin!);
  await seat(h, no.crew!, { role: "crew", eventId: e.id });
  await t.db.update(hosts).set({ ownerId: no.boss! }).where(eq(hosts.id, h));
  await near();
  assert.deepEqual([await told(ok), await told(shout)], [[e.id], [e.id]]);
  for (const [why, u] of Object.entries(no)) assert.deepEqual(await told(u), [], why);
});

test("near you: a booked host, a liked kind, a loved act or people like them; nothing else; and in their top 5", async () => {
  const c = evening();
  const h = await host(), act = await host(), jam = await event({ city: c, category: "jams", hostId: h, startsAt: at(9 * DAY) });
  await t.db.insert(eventActs).values({ eventId: jam.id, hostId: act, position: 0 });
  const fest = (o: object = {}) => past({ category: "fests", ...o });
  const none = await person({ city: c }), byHost = await person({ city: c }), byKind = await person({ city: c }), byAct = await person({ city: c }), byCo = await person({ city: c }), crowded = await person({ city: c });
  for (let i = 0; i < 3; i++) await book(none, await fest({ startsAt: at(-12 * DAY) })); // their usual evening and price, and no more
  await book(byHost, await fest({ hostId: h }));
  await save(byKind, await past({ category: "jams" }));
  const loved = await fest();
  await t.db.insert(eventActs).values({ eventId: loved.id, hostId: act, position: 0 });
  await book(byAct, loved, { admitted: 1 });
  await t.db.insert(eventLoves).values({ userId: byAct, eventId: loved.id });
  await book(byCo, await past({ category: "workshops" }));
  await t.db.insert(coBookings).values({ from: "c:workshops", to: "c:jams", people: 20, share: 0.4 });
  await save(crowded, await past({ category: "jams" }));
  const gym = await host();
  await book(crowded, await past({ category: "sports", hostId: gym }));
  await near();
  assert.deepEqual(await told(none), []);
  for (const [i, u] of [byHost, byKind, byAct, byCo, crowded].entries()) assert.deepEqual(await told(u), [jam.id], `${i}`);

  // Five from a host they've booked with, published days ago: they fill one person's top 5, and are never sent themselves.
  t.tick(DAY);
  const fresh = await event({ city: c, category: "jams", startsAt: at(9 * DAY) });
  for (let i = 0; i < 5; i++) await event({ city: c, category: "sports", hostId: gym, startsAt: at(8 * DAY + i * HOUR), publishedAt: at(-5 * DAY) });
  await near();
  assert.deepEqual(await told(crowded), [jam.id]);
  assert.deepEqual(await told(byKind), [jam.id, fresh.id].sort());
});

test("near you: within 10 km of somewhere they've booked, played or saved; else the city", async () => {
  const c = evening();
  const e = await event({ city: c });
  const been = (km: number) => past({ lat: 17.4 + km / 111.195, lng: 78.4 });
  const close = await person({ city: c }), far = await person({ city: c }), both = await person({ city: c }), saver = await person({ city: c }), player = await fan(c), anywhere = await fan(c), moved = await person({ city: c });
  await book(close, await been(9.9));
  await book(far, await been(10.1));
  await book(both, await been(40));
  await save(both, await been(3));
  await save(saver, await been(30));
  await book(moved, await been(500)); // another city: here, the whole of it is near enough
  const v = await host({ kind: "venue" });
  await t.db.insert(venues).values({ hostId: v, address: "Road 2", area: "Edge", lat: 17.4 + 50 / 111.195, lng: 78.4, deskPhone: "1", week: [] as never });
  const [s] = await t.db.insert(stations).values({ hostId: v, name: "Pool", unit: "table", tile: "gaming", count: 1, whole: true, step: 60, pricePaise: 100 }).returning();
  await t.db.insert(stationClaims).values({ stationId: s!.id, userId: player, kind: "booking", status: "paid", count: 1, qr: randomUUID(), startsAt: at(-5 * DAY), endsAt: at(-5 * DAY + HOUR), createdAt: at(-6 * DAY) });
  await near();
  for (const [i, u] of [close, both, anywhere, moved].entries()) assert.deepEqual(await told(u), [e.id], `yes ${i}`);
  for (const [i, u] of [far, saver, player].entries()) assert.deepEqual(await told(u), [], `no ${i}`);
  t.tick(DAY);
  const flat = await event({ city: c, lat: null, lng: null }); // no point: the city is near enough
  await near();
  assert.deepEqual(await told(far), [flat.id]);
});

test("near you: a series counts once, by its earliest date ahead, and never by dates added later", async () => {
  const c = evening();
  const series = async () => (await t.db.insert(eventSeries).values({ hostId: await host(), every: "week", count: 10, anchor: at(DAY), lengthMs: 2 * HOUR, createdBy: owner }).returning())[0]!;
  const date = (s: { id: string; hostId: string }, i: number, o: object = {}) => event({ city: c, hostId: s.hostId, seriesId: s.id, seriesIndex: i, startsAt: at((i + 1) * DAY), ...o });
  const s = await series(), two = await date(s, 1), one = await date(s, 0), u = await fan(c);
  await near();
  assert.deepEqual([await told(u), two.seriesId], [[one.id], one.seriesId]);
  t.tick(DAY); // a date added to it today
  await date(s, 2, { startsAt: at(HOUR) });
  await near();
  assert.deepEqual(await told(u), [one.id]);
  t.tick(DAY); // Not for me on one date is no to them all
  const s2 = await series(), a = await date(s2, 4), b = await date(s2, 5), v = await fan(c);
  await t.db.insert(notForMe).values({ userId: u, eventId: b.id });
  await near();
  assert.deepEqual([await told(u), await told(v)], [[one.id], [a.id]]);
});

test("near you: one person failing never stops the rest, and nothing is said of them", async () => {
  const c = evening();
  const a = await fan(c), b = await fan(c), e = await event({ city: c });
  const said: string[] = [], error = console.error;
  console.error = (...x: unknown[]) => void said.push(x.join(" "));
  try {
    await sendNearYou({
      db: t.db, now: t.now, picks: true,
      notify: async (x, tx) => {
        if ("userId" in x.to && x.to.userId === a) throw new Error(`secret ${a}`);
        await t.notify(x, tx);
      },
    });
  } finally {
    console.error = error;
  }
  assert.deepEqual([await told(a), await told(b)], [[], [e.id]]);
  assert.deepEqual(said, ["[near] one not worked out (error)"]);
});

test("a held near-you push is dropped once its event sold out, closed or was cancelled; one with seats goes", async () => {
  goTo(22);
  const u = await signUp("8009400002");
  await t.db.update(users).set({ city: "Hyderabad" }).where(eq(users.id, u.me.id));
  assert.equal((await t.call("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "sandbox", token: "tok-near" }, u.access)).status, 204);
  const made = [await event(), await event({ tiers: [{ salesStartAt: at(DAY) }] }), await event({ tiers: [{ quantity: 1 }] }), await event({ tiers: [{ salesEndAt: at(HOUR) }] }), await event()];
  for (const e of made) await t.notify({ to: { userId: u.me.id }, kind: "nearYou", key: e.id, data: { eventId: e.id, title: e.title, area: e.area, startsAt: e.startsAt!.toISOString() } });
  const rows = async () => (await t.db.select().from(deliveries).where(and(eq(deliveries.userId, u.me.id), eq(deliveries.kind, "nearYou"))));
  assert.deepEqual((await rows()).map((d) => d.status), Array(5).fill("held"));
  await book(await person(), made[2]!);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, made[4]!.id));
  t.tick(9 * HOUR);
  await releaseHeld({ db: t.db, now: t.now });
  const out = await rows();
  assert.deepEqual(made.map((e) => out.find((d) => d.payload.eventId === e.id)!).map((d) => d.reason ?? d.status), ["queued", "queued", "stale", "stale", "stale"]);
});
