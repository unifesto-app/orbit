import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, asc, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { AFTER_DAYS, type EventAfter, type EventCategory, type HostPhoto, PHOTOS_MAX, type PublicEvent, type StaffReportDetail } from "@orbit/contract";
import { createApp } from "../app.ts";
import type { Tx } from "../http.ts";
import { testApp } from "../testkit.ts";
import { hidePhoto, sweepPhotos } from "./after.ts";
import { auditLog, deliveries, eventPhotos, events, eventSeries, eventSlugs, hosts, inboxItems, reports, staffGrants, teamRoles } from "../db/schema.ts";

// After the show (EVENT26): photos, setlist, winners and the next date on an ended event's page, reports on its photos, and
// staff taking them down. Events are written straight to the database, so an ended one needs no clock moved past a session.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ photos: true })));
after(() => t.close());

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(7_900_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device })).body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const staff = async (feature: "hosts" | "queues") => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[feature], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
let hn = 0;
const start = async (u: P) => ((await as(u)("POST", "/hosts", { name: `After Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
type O = Partial<typeof events.$inferInsert> & { category?: EventCategory };
// A published event of the host that ended an hour ago, unless `o` says when.
const event = async (u: P, hostId: string, o: O = {}) => {
  const slug = `after-show-${++hn}`;
  const [e] = await t.db
    .insert(events)
    .values({ hostId, slug, title: "Jam Night", category: "jams", status: "published", startsAt: new Date(t.now() - 3 * HOUR), endsAt: new Date(t.now() - HOUR), createdBy: u.me.id, publishedAt: new Date(t.now() - DAY), ...o })
    .returning();
  await t.db.insert(eventSlugs).values({ slug, eventId: e!.id });
  return e!;
};
const at = (ms: number, long = 2 * HOUR) => ({ startsAt: new Date(t.now() + ms), endsAt: new Date(t.now() + ms + long) });
const ended = async (o: O = {}) => {
  const host = await join();
  const hostId = await start(host);
  return { host, hostId, e: await event(host, hostId, o) };
};
const endsAt = (id: string, ms: number) => t.db.update(events).set({ startsAt: new Date(ms - HOUR), endsAt: new Date(ms) }).where(eq(events.id, id));
const image = (w = 800, h = 600) => sharp({ create: { width: w, height: h, channels: 3, background: "#5D372A" } }).jpeg();
let small: Buffer;
before(async () => void (small = await image().toBuffer()));
const send = async (u: P, id: string, file: Buffer = small, agreed: string | null = "true") => {
  const form = new FormData();
  form.set("image", new File([file as BlobPart], "DSC_0042.jpg", { type: "image/jpeg" }));
  if (agreed !== null) form.set("agreed", agreed);
  const r = await t.app.request(`/events/${id}/photos`, { method: "POST", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  return { status: r.status, body: (await r.json()) as HostPhoto & { error?: string } };
};
const add = async (u: P, id: string) => {
  t.tick(1000);
  const r = await send(u, id);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
};
const page = async (slug: string) => (await t.call("GET", `/public/events/${slug}`)).body as PublicEvent;
const view = async (u: P, id: string) => (await as(u)("GET", `/events/${id}/after`)).body as EventAfter;
const put = (u: P, id: string, body: object) => as(u)("PUT", `/events/${id}/after`, body);
const get = (url: string) => t.app.request(url.replace("https://api.test", ""));
const row = async (id: string) => (await t.db.select().from(eventPhotos).where(eq(eventPhotos.id, id)))[0]!;
const filesOf = (eventId: string) => t.media.files.keys().filter((k) => k.startsWith(`photos/${eventId}/`));
const report = (u: P, e: { id: string }, photoId: string, reason = "inPhoto") => as(u)("POST", "/reports", { eventId: e.id, photoId, reason });
const reportRow = async (id: string) => (await t.db.select().from(reports).where(eq(reports.id, id)))[0]!;
const seat = async (e: { id: string; hostId: string }, by: P, role: "lead" | "crew") => {
  const u = await join();
  await t.db.insert(teamRoles).values({ hostId: e.hostId, role, eventId: e.id, contact: `+91${++n}`, userId: u.me.id, addedBy: by.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
  return u;
};
// Decides as HQ does: Keep says the reasons on the report as staff read them now, unless given.
const decide = async (u: P, id: string, action: "resolve" | "dismiss", seen?: string[]) =>
  as(u)("POST", `/galaxy/reports/${id}/${action}`, action === "resolve" ? { photo: "remove" } : { photo: "keep", seen: seen ?? (await as(u)("GET", `/galaxy/reports/${id}`)).body.photo.reasons });
// Until this many queries wait on a lock.
const waiting = async (want: number) => {
  for (let i = 0; i < 200; i++) {
    const [r] = (await t.db.execute(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`)) as unknown as { n: number }[];
    if (r!.n >= want) return;
    await new Promise((ok) => setTimeout(ok, 20));
  }
  assert.fail(`${want} never waited`);
};
// Every run is let go at the same moment: all of them got as far as the row `hold` locks.
const overlap = async <T,>(hold: (tx: Tx) => Promise<unknown>, runs: (() => Promise<T>)[]) => {
  let all!: Promise<T[]>;
  await t.db.transaction(async (tx) => {
    await hold(tx);
    all = Promise.all(runs.map((run) => run()));
    await waiting(runs.length);
  });
  return all;
};
const code = (r: { status: number; body: { error?: string } | null }) => [r.status, r.body?.error];

test("opens at the end and closes to adding 30 days on; removing never closes; moved back to the future, it all hides", async () => {
  const { host, e } = await ended();
  await endsAt(e.id, t.now() + MIN);
  assert.deepEqual(code(await put(host, e.id, { setlist: ["One"] })), [409, "notEnded"]);
  assert.deepEqual(code(await send(host, e.id)), [409, "notEnded"]);
  assert.deepEqual(code(await as(host)("GET", `/events/${e.id}/after`)), [409, "notEnded"]);

  t.tick(MIN); // ends exactly now
  const { id } = await add(host, e.id);
  const saved = await put(host, e.id, { setlist: ["Riff, Arjun on bass", "Two"] });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const open = await page(e.slug);
  assert.deepEqual([open.photos?.map((p) => p.id), open.setlist, open.winners, open.next], [[id], ["Riff, Arjun on bass", "Two"], undefined, undefined]);

  await endsAt(e.id, t.now() + DAY);
  const early = await page(e.slug);
  assert.deepEqual([early.photos, early.setlist], [undefined, undefined]);

  await endsAt(e.id, t.now() - AFTER_DAYS * DAY + MIN);
  assert.equal((await put(host, e.id, { setlist: ["Still open"] })).status, 200);
  await endsAt(e.id, t.now() - AFTER_DAYS * DAY);
  assert.deepEqual(code(await put(host, e.id, { setlist: ["Late"] })), [409, "tooLate"]);
  assert.deepEqual(code(await put(host, e.id, { setlist: [], nextEventId: e.id })), [409, "tooLate"]);
  assert.deepEqual(code(await send(host, e.id)), [409, "tooLate"]);
  assert.equal((await put(host, e.id, { setlist: [], nextEventId: null })).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await as(host)("DELETE", `/events/${e.id}/photos/${id}`)).status, 204); // again is the same
  const bare = await page(e.slug);
  for (const k of ["photos", "setlist", "winners", "next"] as const) assert.ok(!(k in bare), k);
  assert.deepEqual(filesOf(e.id), []);
  assert.deepEqual([(await row(id)).addedBy, (await row(id)).removedBy], [host.me.id, host.me.id]); // the record of the tick stays
  for (const status of ["draft", "cancelled"] as const) {
    await t.db.update(events).set({ status }).where(eq(events.id, e.id));
    assert.deepEqual(code(await put(host, e.id, { setlist: [] })), [409, status === "draft" ? "notEnded" : "cancelled"]);
  }
});

test("who: an Admin, and the lead until the door closes; never Crew, or another host's Admin", async () => {
  const { host, e } = await ended();
  const lead = await seat(e, host, "lead"), crew = await seat(e, host, "crew"), { host: other } = await ended();
  const p = await add(lead, e.id);
  for (const u of [crew, other]) {
    assert.equal((await as(u)("GET", `/events/${e.id}/after`)).status, 404);
    assert.equal((await put(u, e.id, { setlist: ["x"] })).status, 404);
    assert.equal((await send(u, e.id)).status, 404);
    assert.equal((await as(u)("DELETE", `/events/${e.id}/photos/${p.id}`)).status, 404);
  }
  const { host: h2, e: e2 } = await ended();
  assert.equal((await as(h2)("DELETE", `/events/${e2.id}/photos/${p.id}`)).status, 404); // another event's photo
  await endsAt(e.id, t.now() - 3 * HOUR - MIN);
  assert.equal((await put(lead, e.id, { setlist: ["x"] })).status, 404);
  assert.equal((await send(lead, e.id)).status, 404);
  assert.equal((await put(host, e.id, { setlist: ["x"] })).status, 200);
});

test("a photo: the tick, its shape as it's seen, no GPS, camera or file name kept, an hour in caches", async () => {
  const { host, e } = await ended();
  for (const no of [null, "false", ""]) assert.deepEqual(code(await send(host, e.id, small, no)), [400, "notAgreed"]);
  assert.deepEqual(code(await send(host, e.id, await image(800, 800).toBuffer())), [400, "wrongShape"]);
  assert.deepEqual(code(await send(host, e.id, await image(400, 300).toBuffer())), [400, "tooSmall"]);
  assert.deepEqual(code(await send(host, e.id, Buffer.from("not an image"))), [400, "notImage"]);
  assert.deepEqual(filesOf(e.id), []);

  // A phone's upright photo, stored on its side: 800 × 600 with a tag that turns it.
  const shot = await image().withMetadata({ orientation: 6 }).withExifMerge({ IFD0: { Make: "SecretCam" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "17/1 24/1 30/1", GPSLongitudeRef: "E", GPSLongitude: "78/1 28/1 0/1" } }).toBuffer();
  const sent = (await sharp(shot).metadata()).exif!;
  const gps = [Buffer.from([0x25, 0x88]), Buffer.from([0x88, 0x25])]; // the tag that points at GPS, in either byte order
  assert.ok(sent.includes("SecretCam") && gps.some((tag) => sent.includes(tag)), "the photo sent has GPS");
  const r = await send(host, e.id, shot);
  assert.deepEqual([r.status, r.body.ratio, r.body.state], [201, "3:4", "shown"], JSON.stringify(r.body));
  assert.match(r.body.url, new RegExp(`^https://api\\.test/media/photos/${e.id}/[\\w-]{22}\\.webp$`));
  const res = await get(r.body.url);
  assert.deepEqual([res.status, res.headers.get("cache-control")], [200, "public, max-age=3600"]);
  const kept = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(kept).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height, meta.exif, meta.xmp, meta.orientation], ["webp", 600, 800, undefined, undefined, undefined]);
  assert.ok(!kept.includes("SecretCam") && !kept.includes("DSC_0042"));
});

test("12 photos: the 13th is refused, two racing for the 12th leave 12; removed ones don't count; 60 tries a day", async () => {
  const { host, e } = await ended();
  const seed = (i: number) => ({ eventId: e.id, link: `https://api.test/media/x${i}`, ratio: "4:3" as const, tone: "#000000", addedBy: host.me.id, addedAt: new Date(t.now()) });
  await t.db.insert(eventPhotos).values([...Array(PHOTOS_MAX - 1).keys()].map(seed));
  await t.db.insert(eventPhotos).values({ ...seed(99), removedAt: new Date(t.now()) });
  const send1 = () => send(host, e.id);
  const race = await overlap((tx) => tx.select().from(events).where(eq(events.id, e.id)).for("update"), [send1, send1]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  assert.equal(filesOf(e.id).length, 1); // the refused one's file is gone
  assert.deepEqual(code(await send(host, e.id)), [409, "tooManyPhotos"]);
  assert.equal((await page(e.slug)).photos!.length, PHOTOS_MAX);
  await t.store.incr(`photos:${e.id}`, DAY, 57); // 3 so far
  assert.deepEqual(code(await send(host, e.id)), [429, "tooMany"]);
});

test("each kind takes its own; a category changed later hides the rest", async () => {
  const { host, hostId, e } = await ended({ category: "fests" });
  const winners = [{ place: "1st", name: "Team Nova" }];
  const both = await put(host, e.id, { setlist: ["One"], winners });
  assert.deepEqual([both.body.takes, both.body.setlist, both.body.winners], [["setlist", "winners"], ["One"], winners]);
  assert.deepEqual((await put(host, e.id, { setlist: ["Two"] })).body.winners, winners); // only what's sent changes
  await t.db.update(events).set({ category: "gaming" }).where(eq(events.id, e.id));
  const p = await page(e.slug);
  assert.deepEqual([p.setlist, p.winners], [undefined, winners]);
  assert.deepEqual((await view(host, e.id)).setlist, []);
  const hack = await event(host, hostId, { category: "hackathons" });
  assert.deepEqual(code(await put(host, hack.id, { winners })), [409, "notThisKind"]);
  await t.db.update(events).set({ after: { winners } }).where(eq(events.id, hack.id));
  assert.equal((await page(hack.slug)).winners, undefined);
  for (const bad of [{}, { setlist: Array(41).fill("x") }, { setlist: ["a\nb"] }, { winners: [{ place: "1st", name: "" }] }, { winners: Array(11).fill(winners[0]) }]) assert.equal((await put(host, e.id, bad)).status, 400);
});

test("a one-off's next date: the host's own, published, to come, and open to whoever can open the page", async () => {
  const { host, hostId, e } = await ended();
  const next = await event(host, hostId, { ...at(DAY), title: "Next Jam", minAge: 21 });
  const link = await event(host, hostId, { ...at(2 * DAY), visibility: "link" });
  const draft = await event(host, hostId, { ...at(DAY), status: "draft" }), on = await event(host, hostId, at(-HOUR));
  const { e: theirs } = await ended(at(DAY));
  for (const x of [e, link, draft, on, theirs]) assert.deepEqual(code(await put(host, e.id, { nextEventId: x.id })), [409, "cantFollow"]);
  const set = (await put(host, e.id, { nextEventId: next.id })).body as EventAfter;
  assert.deepEqual([set.next?.id, set.nextAuto, set.picks.map((x) => x.id)], [next.id, false, [next.id]]);
  assert.deepEqual((await page(e.slug)).next, { id: next.id, slug: next.slug, title: "Next Jam", startsAt: next.startsAt!.toISOString(), endsAt: next.endsAt!.toISOString(), timezone: "Asia/Kolkata", minAge: 21, every: null });

  const shows = async (change: Partial<typeof events.$inferInsert>, back: Partial<typeof events.$inferInsert>) => {
    await t.db.update(events).set(change).where(eq(events.id, next.id));
    const seen = (await page(e.slug)).next;
    await t.db.update(events).set(back).where(eq(events.id, next.id));
    assert.equal((await page(e.slug)).next?.id, next.id);
    return seen;
  };
  assert.equal(await shows({ visibility: "link" }, { visibility: "public" }), undefined);
  assert.equal(await shows({ status: "cancelled" }, { status: "published" }), undefined);
  assert.equal(await shows(at(0), { startsAt: next.startsAt, endsAt: next.endsAt }), undefined);

  // A link-only page may lead to a link-only event; so may any page of a private host.
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, e.id));
  assert.equal((await put(host, e.id, { nextEventId: link.id })).status, 200);
  assert.equal((await page(e.slug)).next?.id, link.id);
  await t.db.update(events).set({ visibility: "public" }).where(eq(events.id, e.id));
  assert.equal((await page(e.slug)).next, undefined);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, hostId));
  assert.equal((await page(e.slug)).next?.id, link.id);
});

test("a series' next date comes by itself, skipping a cancelled one, then the picked one; copies and new dates carry nothing", async () => {
  const { host, hostId, e } = await ended();
  const [s] = await t.db.insert(eventSeries).values({ hostId, every: "week", count: 10, anchor: e.startsAt!, lengthMs: 2 * HOUR, createdBy: host.me.id }).returning();
  await t.db.update(events).set({ seriesId: s!.id, seriesIndex: 0 }).where(eq(events.id, e.id));
  const second = await event(host, hostId, { ...at(7 * DAY - 3 * HOUR), seriesId: s!.id, seriesIndex: 1 });
  const third = await event(host, hostId, { ...at(14 * DAY - 3 * HOUR), seriesId: s!.id, seriesIndex: 2 });
  const lone = await event(host, hostId, at(DAY));
  const { id } = await add(host, e.id);
  assert.equal((await put(host, e.id, { setlist: ["One"], nextEventId: lone.id })).status, 200);
  const next = async () => {
    const p = (await page(e.slug)).next, h = await view(host, e.id);
    assert.equal(h.next?.id, p?.id);
    return [p?.id, p?.every, h.nextAuto];
  };
  assert.deepEqual(await next(), [second.id, "week", true]);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, second.id));
  assert.deepEqual(await next(), [third.id, "week", true]);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, third.id));
  assert.deepEqual(await next(), [lone.id, null, false]);

  const copy = await as(host)("POST", `/events/${e.id}/copy`);
  assert.equal(copy.status, 201, JSON.stringify(copy.body));
  // New dates copy the last one, so it's the ended one with everything on it here.
  await t.db.delete(eventSlugs).where(sql`${eventSlugs.eventId} in (${second.id}, ${third.id})`);
  await t.db.delete(events).where(sql`${events.id} in (${second.id}, ${third.id})`);
  const more = await as(host)("POST", `/series/${s!.id}/more`);
  assert.equal(more.status, 201, JSON.stringify(more.body));
  assert.ok(more.body.length > 0);
  for (const made of [copy.body, ...more.body] as { id: string }[]) {
    const [r] = await t.db.select().from(events).where(eq(events.id, made.id));
    assert.deepEqual([r!.after, r!.nextEventId, await t.db.$count(eventPhotos, eq(eventPhotos.eventId, made.id))], [{}, null, 0]);
  }
  assert.equal((await page(e.slug)).photos![0]!.id, id);
});

test("reporting: only a photo the page shows, by its own reasons; 'I'm in this photo' hides it, its old link dead, staff and the host still see it", async () => {
  const { host, hostId, e } = await ended();
  const a = await join(), q = await staff("queues"), p = await add(host, e.id), other = await event(host, hostId);
  assert.equal((await as(a)("POST", "/reports", { eventId: e.id, reason: "under18" })).status, 400);
  assert.equal((await as(a)("POST", "/reports", { photoId: p.id, reason: "under18" })).status, 400);
  assert.equal((await as(a)("POST", "/reports", { hostId, photoId: p.id, reason: "spam" })).status, 400);
  assert.equal((await as(a)("POST", "/reports", { eventId: e.id, photoId: p.id, memberId: crypto.randomUUID(), reason: "spam" })).status, 400);
  assert.equal((await report(a, other, p.id)).status, 404);
  assert.equal((await report(a, e, crypto.randomUUID())).status, 404);

  // Another reason leaves it up. The same person's next report, which hides, is the same open one, with that reason.
  const one = await report(a, e, p.id, "spam");
  assert.equal(one.status, 201);
  assert.equal((await page(e.slug)).photos!.length, 1);
  assert.deepEqual(await report(a, e, p.id, "under18"), { status: 200, body: { id: one.body.id } });
  assert.equal((await reportRow(one.body.id)).reason, "under18");
  assert.equal((await page(e.slug)).photos, undefined);
  assert.equal((await get(p.url)).status, 404);
  const mine = (await view(host, e.id)).photos[0]!;
  assert.deepEqual([mine.id, mine.state, (await get(mine.url)).status], [p.id, "reported", 200]);
  const seen = (await as(q)("GET", `/galaxy/reports/${one.body.id}`)).body as StaffReportDetail;
  assert.deepEqual([seen.subject.kind, seen.subject.id, seen.photo, seen.openOnSubject], ["event", e.id, { id: p.id, url: mine.url, ratio: "4:3", state: "hidden", reasons: ["under18"] }, 1]);
  assert.equal((await report(await join(), e, p.id)).status, 404); // hidden, it can't be reported
  assert.equal(filesOf(e.id).length, 1);
});

test("two people at once: both reports kept, one new link; keep closes both, and it stays up after the same reason again", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), d = await join(), q = await staff("queues"), p = await add(host, e.id);
  const both = await Promise.all([report(a, e, p.id), report(b, e, p.id, "under18")]);
  assert.deepEqual(both.map((r) => r.status), [201, 201]);
  assert.equal(filesOf(e.id).length, 1);
  assert.equal((await get((await row(p.id)).link)).status, 200);
  const kept = await as(q)("POST", `/galaxy/reports/${both[0]!.body.id}/dismiss`, { note: "Nobody clear", photo: "keep", seen: ["inPhoto", "under18"] });
  assert.deepEqual([kept.status, kept.body.status, kept.body.photo.state], [200, "dismissed", "shown"]);
  assert.deepEqual([(await reportRow(both[1]!.body.id)).status, (await reportRow(both[1]!.body.id)).decidedBy], ["dismissed", q.me.id]);
  assert.deepEqual(code(await as(q)("POST", `/galaxy/reports/${both[1]!.body.id}/resolve`, { photo: "remove" })), [409, "decided"]);
  assert.equal((await page(e.slug)).photos!.length, 1);
  const again = await report(d, e, p.id);
  assert.equal(again.status, 201); // reaches staff
  assert.equal((await page(e.slug)).photos!.length, 1);
  assert.equal(t.notices.filter((x) => x.kind === "takenOff").length, 0);
});

test("hiding that fails: the report is kept, the answer says to send it again, and that hides it; a file that can't move still hides", async () => {
  const { host, e } = await ended();
  const a = await join(), p = await add(host, e.id);
  await t.db.execute(sql`create function test_no_hide() returns trigger language plpgsql as $$ begin if new.hidden_at is not null then raise exception 'no'; end if; return new; end $$`);
  await t.db.execute(sql`create trigger test_no_hide before update on event_photos for each row execute function test_no_hide()`);
  assert.deepEqual(code(await report(a, e, p.id)), [503, "notHidden"]);
  await t.db.execute(sql`drop trigger test_no_hide on event_photos`);
  assert.deepEqual([(await page(e.slug)).photos!.length, filesOf(e.id).length, await t.db.$count(reports, eq(reports.photoId, p.id))], [1, 1, 1]);
  assert.equal((await get(p.url)).status, 200);
  assert.equal((await report(a, e, p.id)).status, 200);
  assert.equal((await page(e.slug)).photos, undefined);
  assert.equal(await t.db.$count(reports, eq(reports.photoId, p.id)), 1);

  const p2 = await add(host, e.id), was = t.media.files.get;
  t.media.files.get = async () => { throw new Error("S3 is down"); };
  try {
    assert.equal((await report(a, e, p2.id)).status, 201);
  } finally {
    t.media.files.get = was;
  }
  assert.deepEqual([(await page(e.slug)).photos, (await row(p2.id)).link], [undefined, p2.url]);
});

test("the host removes it while a report is moving its file, before or after the copy lands: no file is left", async () => {
  const { host, e } = await ended();
  const a = await join(), files = t.media.files, { get: read, put: write } = files;
  for (const when of ["get", "put"] as const) {
    const p = await add(host, e.id);
    const remove = async () => {
      Object.assign(files, { get: read, put: write });
      assert.equal((await as(host)("DELETE", `/events/${e.id}/photos/${p.id}`)).status, 204);
    };
    if (when === "get") files.get = async (key) => { const file = await read(key); await remove(); return file; };
    else files.put = async (...x) => { await write(...x); await remove(); };
    assert.equal((await report(a, e, p.id)).status, 201);
    const r = await row(p.id);
    assert.deepEqual([!!r.removedAt, r.moveTo, r.trash, filesOf(e.id)], [true, null, [], []], when);
  }
});

test("a photo's report and its event's are apart; the host removing the photo leaves both for staff", async () => {
  const { host, e } = await ended();
  const a = await join(), q = await staff("queues"), p = await add(host, e.id), p2 = await add(host, e.id);
  const onEvent = await as(a)("POST", "/reports", { eventId: e.id, reason: "spam" });
  const onPhoto = await report(a, e, p.id, "offensive"), onSecond = await report(a, e, p2.id, "offensive");
  assert.deepEqual([onEvent.status, onPhoto.status, onSecond.status], [201, 201, 201]);
  assert.equal((await as(a)("POST", "/reports", { eventId: e.id, reason: "scam" })).body.id, onEvent.body.id);
  assert.equal((await report(a, e, p.id, "spam")).body.id, onPhoto.body.id);
  assert.equal((await reportRow(onPhoto.body.id)).reason, "offensive");
  const open = async (id: string) => ((await as(q)("GET", `/galaxy/reports/${id}`)).body as StaffReportDetail).openOnSubject;
  assert.deepEqual([await open(onEvent.body.id), await open(onPhoto.body.id)], [1, 1]);

  assert.equal((await as(host)("DELETE", `/events/${e.id}/photos/${p.id}`)).status, 204);
  assert.equal((await get(p.url)).status, 404);
  const done = await as(q)("POST", `/galaxy/reports/${onPhoto.body.id}/dismiss`, { photo: "keep", seen: ["offensive"] }); // nothing to keep any more: it only closes
  assert.deepEqual([done.status, done.body.photo], [200, { id: p.id, url: null, ratio: "4:3", state: "removed", reasons: [] }]);
  assert.deepEqual([(await reportRow(onEvent.body.id)).status, (await reportRow(onSecond.body.id)).status], ["open", "open"]);
  assert.deepEqual((await page(e.slug)).photos!.map((x) => x.id), [p2.id]);
  const byEvent = await as(q)("POST", `/galaxy/reports/${onEvent.body.id}/resolve`, {});
  assert.deepEqual([byEvent.body.status, byEvent.body.photo, (await page(e.slug)).photos!.length], ["resolved", undefined, 1]); // an event's report acts on nothing
  assert.equal(t.notices.filter((x) => x.kind === "takenOff").length, 0);
});

test("staff: resolving a photo's report removes it for everyone; photos and winners go with a reason and no report; Admins hear in the inbox alone", async () => {
  const { host, hostId, e } = await ended({ category: "fests" });
  const lead = await seat(e, host, "lead"), a = await join(), b = await join(), q = await staff("queues"), s = await staff("hosts");
  const p = await add(host, e.id), p2 = await add(host, e.id);
  const r1 = (await report(a, e, p.id, "spam")).body.id, r2 = (await report(b, e, p.id)).body.id;
  const done = await as(q)("POST", `/galaxy/reports/${r2}/resolve`, { note: "Riya says it's her", photo: "remove" });
  assert.deepEqual([done.status, done.body.status, done.body.photo.state, (await reportRow(r1)).status], [200, "resolved", "removed", "resolved"]);
  assert.equal(filesOf(e.id).length, 1);

  await put(host, e.id, { setlist: ["One"], winners: [{ place: "1st", name: "Nova" }] });
  const seen = (await as(s)("GET", `/galaxy/events/${e.id}`)).body;
  assert.deepEqual([seen.photos, seen.winners], [[{ id: p2.id, url: p2.url, ratio: "4:3", state: "shown" }], [{ place: "1st", name: "Nova" }]]);
  const off = `/galaxy/events/${e.id}/photos/${p2.id}/remove`, wins = `/galaxy/events/${e.id}/winners/remove`, why = { reason: "A child is clearly shown" };
  assert.equal((await as(q)("POST", off, why)).status, 404); // Queues alone don't act on events
  assert.equal((await as(s)("POST", off, {})).status, 400);
  for (let i = 0; i < 2; i++) assert.deepEqual(await as(s)("POST", off, why), { status: 200, body: { photos: [] } });
  assert.deepEqual(await as(s)("POST", wins, why), { status: 200, body: { winners: [] } });
  assert.equal((await as(s)("POST", wins, why)).status, 404);
  assert.deepEqual([(await page(e.slug)).setlist, (await page(e.slug)).winners, filesOf(e.id)], [["One"], undefined, []]);
  assert.deepEqual((await t.db.select({ a: auditLog.action }).from(auditLog).where(eq(auditLog.actorId, s.me.id))).map((x) => x.a).sort(), ["events.photo", "events.winners"]);

  const inbox = await t.db.select().from(inboxItems).where(eq(inboxItems.kind, "takenOff")).orderBy(asc(inboxItems.createdAt));
  assert.deepEqual(inbox.map((i) => [i.userId, i.app, i.fromName]), Array(3).fill([host.me.id, "launch", "Orbit"]));
  assert.deepEqual(inbox.map((i) => i.text).sort(), ["Orbit took a photo off Jam Night. Reason: A child is clearly shown.", "Orbit took a photo off Jam Night. Reason: Someone in it asked.", "Orbit took the winners off Jam Night. Reason: A child is clearly shown."]);
  assert.deepEqual(inbox[0]!.opens, { to: "event", host: hostId, event: e.id });
  assert.equal(await t.db.$count(deliveries, eq(deliveries.kind, "takenOff")), 0); // no push, no email
  assert.equal(await t.db.$count(inboxItems, and(eq(inboxItems.userId, lead.me.id), eq(inboxItems.kind, "takenOff"))), 0);

  // Staff on the host act on none of it.
  const p3 = await add(host, e.id), r3 = (await report(a, e, p3.id)).body.id;
  for (const [u, path, body] of [[s, `/galaxy/events/${e.id}/photos/${p3.id}/remove`, why], [q, `/galaxy/reports/${r3}/dismiss`, {}]] as const) {
    await t.db.insert(teamRoles).values({ hostId, role: "admin", contact: `+91${++n}`, userId: u.me.id, addedBy: host.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
    assert.deepEqual(code(await as(u)("POST", path, body)), [403, "ownHost"]);
  }
});

test("resolve against dismiss, both waiting on the photo: one decision stands, and the photo agrees with it", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), q1 = await staff("queues"), q2 = await staff("queues"), p = await add(host, e.id);
  const [r1, r2] = await Promise.all([report(a, e, p.id), report(b, e, p.id)]);
  const both = await overlap((tx) => tx.select().from(eventPhotos).where(eq(eventPhotos.id, p.id)).for("update"), [
    () => decide(q1, r1!.body.id, "resolve"), () => decide(q2, r2!.body.id, "dismiss"),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  const won = both[0]!.status === 200;
  assert.deepEqual([(await reportRow(r1!.body.id)).status, (await reportRow(r2!.body.id)).status], Array(2).fill(won ? "resolved" : "dismissed"));
  assert.deepEqual([!!(await row(p.id)).removedAt, (await row(p.id)).hiddenAt, filesOf(e.id).length], [won, won ? (await row(p.id)).hiddenAt : null, won ? 0 : 1]);
});

test("a report waiting on a keep for the same reason doesn't hide the photo again", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), q = await staff("queues"), p = await add(host, e.id);
  const first = (await report(a, e, p.id, "spam")).body.id;
  let hiding!: Promise<unknown>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(eventPhotos).where(eq(eventPhotos.id, p.id)).for("no key update"); // a decision under way: the report still files
    hiding = report(b, e, p.id);
    await waiting(1);
    await tx.update(reports).set({ status: "dismissed", decidedBy: q.me.id, decidedAt: new Date(t.now()) }).where(eq(reports.photoId, p.id)); // both closed
    await tx.update(eventPhotos).set({ hiddenAt: null }).where(eq(eventPhotos.id, p.id));
  });
  await hiding;
  assert.equal((await reportRow(first)).status, "dismissed");
  assert.equal((await page(e.slug)).photos!.length, 1);
});

test("keep is by reason: spam dismissed, under18 still hides; one dismissed can't hide it again, the other still does", async () => {
  const { host, e } = await ended();
  const q = await staff("queues"), p = await add(host, e.id), up = async () => (await page(e.slug)).photos?.length ?? 0;
  const says = async (reason: string, u?: P) => (await report(u ?? (await join()), e, p.id, reason)).body.id as string;
  await decide(q, await says("spam"), "dismiss");
  const child = await says("under18");
  assert.equal(await up(), 0);
  await decide(q, child, "dismiss");
  assert.equal(await up(), 1);
  const d = await join(), again = await says("under18", d);
  assert.equal(await up(), 1);
  // The one whose open report couldn't hide it says another reason: that one does, and staff read it.
  assert.equal(await says("inPhoto", d), again);
  assert.deepEqual([await up(), (await reportRow(again)).reason], [0, "inPhoto"]);
  await decide(q, again, "dismiss");
  await says("inPhoto");
  assert.equal(await up(), 1);

  const p2 = await add(host, e.id), on = async (reason: string) => (await report(await join(), e, p2.id, reason)).body.id as string;
  await decide(q, await on("inPhoto"), "dismiss");
  await on("inPhoto");
  assert.equal(await up(), 2);
  await on("under18");
  assert.equal(await up(), 1);
});

test("a decision on a photo's report must say so: an older HQ's changes nothing, and `photo` is refused on any other", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), q = await staff("queues"), p = await add(host, e.id);
  await report(b, e, p.id, "spam");
  const id = (await report(a, e, p.id)).body.id;
  for (const [action, body] of [["resolve", {}], ["dismiss", {}], ["resolve", { photo: "keep", seen: ["inPhoto", "spam"] }], ["dismiss", { photo: "remove" }], ["dismiss", { photo: "keep" }]] as const)
    assert.deepEqual(code(await as(q)("POST", `/galaxy/reports/${id}/${action}`, body)), [409, "choosePhoto"]);
  const seen = (await as(q)("GET", `/galaxy/reports/${id}`)).body as StaffReportDetail;
  assert.deepEqual([seen.status, seen.photo?.state, seen.photo?.reasons], ["open", "hidden", ["inPhoto", "spam"]]);
  const other = (await as(a)("POST", "/reports", { eventId: e.id, reason: "spam" })).body.id;
  assert.deepEqual(code(await as(q)("POST", `/galaxy/reports/${other}/resolve`, { photo: "remove" })), [409, "notPhoto"]);
  assert.equal((await reportRow(other)).status, "open");
  assert.equal((await as(q)("POST", `/galaxy/reports/${other}/resolve`, {})).status, 200);
});

test("Keep with a reason staff haven't read changes nothing, even one that lands while it's deciding; Remove needs none", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), d = await join(), q = await staff("queues"), p = await add(host, e.id);
  const spam = (await report(a, e, p.id, "spam")).body.id, mine = (await report(b, e, p.id)).body.id;
  const same = async () => assert.deepEqual([(await reportRow(spam)).status, (await reportRow(mine)).status, !!(await row(p.id)).hiddenAt, (await page(e.slug)).photos], ["open", "open", true, undefined]);
  for (const seen of [[], ["spam"], ["inPhoto"]]) {
    assert.deepEqual(code(await decide(q, spam, "dismiss", seen)), [409, "newReason"]);
    await same();
  }
  // Keep waits for the photo, and another report is there by the time it has it.
  let keep!: ReturnType<typeof decide>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(eventPhotos).where(eq(eventPhotos.id, p.id)).for("update");
    keep = decide(q, spam, "dismiss", ["spam", "inPhoto"]);
    await waiting(1);
    await tx.insert(reports).values({ userId: d.me.id, eventId: e.id, photoId: p.id, reason: "under18" });
  });
  assert.deepEqual(code(await keep), [409, "newReason"]);
  await same();
  // Keep waits for a report that is taking another reason.
  await t.db.transaction(async (tx) => {
    await tx.update(reports).set({ reason: "offensive" }).where(eq(reports.id, spam));
    keep = decide(q, mine, "dismiss", ["spam", "inPhoto", "under18"]);
    await waiting(1);
  });
  assert.deepEqual(code(await keep), [409, "newReason"]);
  await same();
  assert.equal(await t.db.$count(auditLog, eq(auditLog.actorId, q.me.id)), 0);
  assert.equal((await decide(q, mine, "resolve")).status, 200);
  assert.equal(await t.db.$count(reports, and(eq(reports.photoId, p.id), eq(reports.status, "resolved"))), 3);
});

test("a report taking a reason that hides, closed by a Keep just before: a fresh one is open behind the hidden photo", async () => {
  const { host, e } = await ended();
  const a = await join(), q = await staff("queues"), p = await add(host, e.id);
  const old = (await as(a)("POST", "/reports", { eventId: e.id, photoId: p.id, reason: "spam", note: "Seen it elsewhere" })).body.id;
  let again!: ReturnType<typeof report>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(reports).where(eq(reports.id, old)).for("update"); // the later report finds it open, and waits to change it
    again = report(a, e, p.id);
    await waiting(1);
    await tx.update(reports).set({ status: "dismissed", decidedBy: q.me.id, decidedAt: new Date(t.now()) }).where(eq(reports.id, old));
  });
  const r = await again;
  assert.equal(r.status, 201);
  assert.notEqual(r.body.id, old);
  const was = await reportRow(old), now = await reportRow(r.body.id);
  assert.deepEqual([was.status, was.reason, was.note, now.status, now.reason], ["dismissed", "spam", "Seen it elsewhere", "open", "inPhoto"]);
  assert.ok((await row(p.id)).hiddenAt);
});

test("nothing is hidden with no open report behind it", async () => {
  const { host, e } = await ended();
  const a = await join(), p = await add(host, e.id);
  await hidePhoto(t.db, t.media, p.id, "inPhoto", new Date(t.now()));
  await report(a, e, p.id, "spam");
  await hidePhoto(t.db, t.media, p.id, "inPhoto", new Date(t.now()));
  assert.equal((await page(e.slug)).photos!.length, 1);
});

test("on a hidden photo, an ordinary report takes a reason that hides, its note kept unless there's a new one; one that hides never changes", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), d = await join(), p = await add(host, e.id);
  const send = (u: P, reason: string, note?: string) => as(u)("POST", "/reports", { eventId: e.id, photoId: p.id, reason, note });
  const ids = [(await send(a, "spam", "Seen it elsewhere")).body.id, (await send(b, "offensive", "Rude sign")).body.id, (await send(d, "inPhoto", "In red")).body.id];
  const says = async (i: number) => { const r = await reportRow(ids[i]!); return [r.reason, r.note]; };
  assert.deepEqual(await send(a, "inPhoto"), { status: 200, body: { id: ids[0] } });
  assert.deepEqual(await says(0), ["inPhoto", "Seen it elsewhere"]);
  await send(b, "under18", "My son, on the left");
  assert.deepEqual(await says(1), ["under18", "My son, on the left"]);
  assert.equal((await send(d, "under18", "Changed")).status, 200);
  assert.equal((await send(a, "spam", "Changed")).status, 200);
  assert.deepEqual([await says(2), await says(0)], [["inPhoto", "In red"], ["inPhoto", "Seen it elsewhere"]]);
});

test("a file that couldn't be deleted goes with the sweep: the host's removal, staff's, a resolve and a hide", async () => {
  const { host, e } = await ended();
  const a = await join(), q = await staff("queues"), s = await staff("hosts");
  const ps = [await add(host, e.id), await add(host, e.id), await add(host, e.id), await add(host, e.id)] as const;
  const was = t.media.files.remove;
  t.media.files.remove = async () => { throw new Error("S3 is down"); };
  try {
    assert.equal((await as(host)("DELETE", `/events/${e.id}/photos/${ps[0].id}`)).status, 204);
    assert.equal((await as(s)("POST", `/galaxy/events/${e.id}/photos/${ps[1].id}/remove`, { reason: "Not theirs to post" })).status, 200);
    assert.equal((await decide(q, (await report(a, e, ps[2].id, "spam")).body.id, "resolve")).status, 200);
    assert.equal((await report(a, e, ps[3].id)).status, 201);
    await sweepPhotos(t.db, t.media); // still down
  } finally {
    t.media.files.remove = was;
  }
  for (const p of ps) assert.deepEqual([(await row(p.id)).trash, (await get(p.url)).status], [[p.url], 200]);
  await Promise.all([sweepPhotos(t.db, t.media), sweepPhotos(t.db, t.media)]); // two boxes
  for (const p of ps) assert.deepEqual([(await row(p.id)).trash, (await get(p.url)).status], [[], 404]);
  assert.deepEqual(filesOf(e.id).map((k) => `https://api.test/media/${k}`), [(await row(ps[3].id)).link]); // the hidden one, where staff see it
});

test("a file that couldn't move is hidden at once and moved by the sweep; kept or removed first, it isn't", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), q = await staff("queues"), p = await add(host, e.id), kept = await add(host, e.id), gone = await add(host, e.id);
  const was = t.media.files.put;
  t.media.files.put = async () => { throw new Error("S3 is down"); };
  const ids: string[] = [];
  try {
    for (const x of [p, kept, gone]) ids.push((await report(a, e, x.id)).body.id);
  } finally {
    t.media.files.put = was;
  }
  assert.equal((await page(e.slug)).photos, undefined);
  assert.deepEqual([(await row(p.id)).link, !!(await row(p.id)).moveTo], [p.url, true]);
  await decide(q, ids[1]!, "dismiss");
  await as(host)("DELETE", `/events/${e.id}/photos/${gone.id}`);
  await Promise.all([sweepPhotos(t.db, t.media), sweepPhotos(t.db, t.media)]);
  const r = await row(p.id);
  assert.deepEqual([(await get(p.url)).status, (await get(r.link)).status, r.moveTo, r.trash], [404, 200, null, []]);
  assert.deepEqual([(await row(kept.id)).link, (await get(kept.url)).status, (await get(gone.url)).status, filesOf(e.id).length], [kept.url, 200, 404, 2]);
  assert.equal((await report(b, e, kept.id, "under18")).status, 201); // hidden again for another reason, it moves
  assert.equal((await get(kept.url)).status, 404);
});

test("the same person's report again, once it's hidden: the same answer, uncounted; anyone else 404", async () => {
  const { host, e } = await ended();
  const a = await join(), b = await join(), p = await add(host, e.id);
  const one = await report(a, e, p.id);
  for (let i = 0; i < 12; i++) assert.deepEqual(await report(a, e, p.id), { status: 200, body: one.body });
  assert.equal(await t.store.get(`report:${a.me.id}`), "1");
  assert.equal((await report(b, e, p.id)).status, 404);
  await as(host)("DELETE", `/events/${e.id}/photos/${p.id}`);
  assert.equal((await report(a, e, p.id)).status, 404);
});

test("the host can remove a photo whatever becomes of the event", async () => {
  const { host, hostId } = await ended();
  for (const o of [at(DAY), { status: "draft" as const }, { status: "cancelled" as const }]) {
    const e = await event(host, hostId), p = await add(host, e.id);
    await t.db.update(events).set(o).where(eq(events.id, e.id));
    assert.equal((await as(host)("DELETE", `/events/${e.id}/photos/${p.id}`)).status, 204);
    assert.equal((await get(p.url)).status, 404);
  }
  const e = await event(host, hostId), p = await add(host, e.id);
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, hostId));
  assert.deepEqual(code(await as(host)("DELETE", `/events/${e.id}/photos/${p.id}`)), [409, "hostClosed"]);
});

test("an Event lead picks public events alone; an Admin link-only ones too, from a link-only page", async () => {
  const { host, hostId, e } = await ended({ visibility: "link" });
  const lead = await seat(e, host, "lead"), open = await event(host, hostId, at(DAY)), secret = await event(host, hostId, { ...at(2 * DAY), visibility: "link" });
  const picks = async (u: P) => (await view(u, e.id)).picks.map((x) => x.id);
  assert.deepEqual([await picks(host), await picks(lead)], [[open.id, secret.id], [open.id]]);
  assert.deepEqual(code(await put(lead, e.id, { nextEventId: secret.id })), [409, "cantFollow"]);
  const set = (await put(lead, e.id, { nextEventId: open.id })).body as EventAfter;
  assert.deepEqual([set.next?.id, set.picks.map((x) => x.id)], [open.id, [open.id]]);
  assert.equal((await put(host, e.id, { nextEventId: secret.id })).status, 200);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, hostId)); // every event of it is link-only now
  assert.deepEqual([await picks(host), await picks(lead)], [[open.id, secret.id], []]);
  assert.deepEqual(code(await put(lead, e.id, { nextEventId: open.id })), [409, "cantFollow"]);
});

test("staff's removal stands, file gone and answered, when its Admins can't be told", async () => {
  const { host, e } = await ended();
  const a = await join(), q = await staff("queues"), s = await staff("hosts"), p = await add(host, e.id), p2 = await add(host, e.id);
  const id = (await report(a, e, p.id)).body.id, on = t.app;
  let left = 0;
  const notify = async () => {
    left = filesOf(e.id).length;
    throw new Error("no notices");
  };
  t.app = createApp({ db: t.db, store: t.store, secret: t.secret, now: t.now, send: async () => {}, notify, media: t.media, photos: true });
  const post = (u: P, path: string, body: object) => t.app.request(path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", authorization: `Bearer ${u.access}` }, body: JSON.stringify(body) });
  try {
    assert.equal((await post(q, `/galaxy/reports/${id}/resolve`, { photo: "remove" })).status, 200);
    assert.equal(left, 1); // its file went before the telling
    assert.equal((await post(s, `/galaxy/events/${e.id}/photos/${p2.id}/remove`, { reason: "Not theirs to post" })).status, 200);
    assert.equal(left, 0);
  } finally {
    t.app = on;
  }
});

test("PHOTOS off: none added, shown or reported; removing, the setlist and staff still work", async () => {
  const { host, e } = await ended();
  const a = await join(), s = await staff("hosts"), p = await add(host, e.id), p2 = await add(host, e.id);
  const on = t.app;
  t.app = createApp({ db: t.db, store: t.store, secret: t.secret, now: t.now, send: async () => {}, notify: t.notify, media: t.media });
  const off = (u: P, m: string, path: string, body?: unknown) =>
    t.app.request(path, { method: m, headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", authorization: `Bearer ${u.access}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    assert.deepEqual(code(await send(host, e.id)), [409, "photosOff"]);
    assert.equal((await off(host, "PUT", `/events/${e.id}/after`, { setlist: ["One"] })).status, 200);
    const shown = (await (await t.app.request(`/public/events/${e.slug}`)).json()) as PublicEvent;
    assert.deepEqual([shown.photos, shown.setlist], [undefined, ["One"]]);
    assert.equal((await off(a, "POST", "/reports", { eventId: e.id, photoId: p.id, reason: "inPhoto" })).status, 404);
    const mine = (await (await off(host, "GET", `/events/${e.id}/after`)).json()) as EventAfter;
    assert.deepEqual([mine.photosOn, mine.photos.length], [false, 2]);
    assert.equal((await off(host, "DELETE", `/events/${e.id}/photos/${p.id}`)).status, 204);
    assert.equal((await off(s, "POST", `/galaxy/events/${e.id}/photos/${p2.id}/remove`, { reason: "Not theirs to post" })).status, 200);
  } finally {
    t.app = on;
  }
  assert.deepEqual(filesOf(e.id), []);
});

// A series' other dates to come, on the page of a date that hasn't ended.
const weekly = async (u: P, hostId: string, days: number[], o: O = {}) => {
  const [s] = await t.db.insert(eventSeries).values({ hostId, every: "week", count: 10, anchor: at(days[0]! * DAY).startsAt, lengthMs: 2 * HOUR, createdBy: u.me.id }).returning();
  const made = [];
  for (const [i, d] of days.entries()) made.push(await event(u, hostId, { ...o, ...at(d * DAY), seriesId: s!.id, seriesIndex: i }));
  return { seriesId: s!.id, dates: made };
};
type E = Awaited<ReturnType<typeof event>>;
const datesOn = async (e: E) => (await page(e.slug)).dates?.map((d) => d.id);
const move = (e: E, ms: number) => t.db.update(events).set(at(ms)).where(eq(events.id, e.id));
const ids = (...es: E[]) => es.map((e) => e.id);

test("a series date that hasn't ended sends the next three still to start; one that has, or a single event, none", async () => {
  const host = await join();
  const hostId = await start(host);
  const { dates: [a, b, c, d, e] } = await weekly(host, hostId, [1, 8, 15, 22, 29], { title: "Quokka Weekly" });
  const lone = await event(host, hostId, at(DAY));

  const first = await page(a!.slug);
  assert.deepEqual(first.dates?.map((x) => x.id), ids(b!, c!, d!));
  // Each as the lists have it, so the page has its own place and price.
  const card = first.dates![0]!;
  assert.deepEqual([card.slug, card.title, card.startsAt, card.series], [b!.slug, "Quokka Weekly", b!.startsAt!.toISOString(), { every: "week", id: b!.seriesId }]);
  assert.ok("place" in card && "tiers" in card && !("dates" in card) && !("about" in card));
  assert.equal(first.next, undefined);
  // Earlier dates still to come are among them, never the page's own.
  assert.deepEqual(await datesOn(c!), ids(a!, b!, d!));
  assert.deepEqual(await datesOn(e!), ids(a!, b!, c!));
  assert.ok(!("dates" in (await page(lone.slug))));

  // The lists never carry them.
  const [h] = await t.db.select().from(hosts).where(eq(hosts.id, hostId));
  const found = ((await t.call("GET", "/public/search?q=quokka")).body.events as { id: string }[]).filter((x) => x.id === a!.id);
  const mine = ((await t.call("GET", `/public/hosts/${h!.slug}/events`)).body.upcoming as { id: string }[]).filter((x) => x.id === a!.id);
  assert.deepEqual([found.length, mine.length], [1, 1]);
  for (const card of [...found, ...mine]) assert.ok(!("dates" in card));

  // The last one left sends none.
  for (const x of [a!, b!, c!, d!]) await move(x, -DAY);
  assert.ok(!("dates" in (await page(e!.slug))));
  // Ended: `next`, and no `dates`.
  const over = await page(a!.slug);
  assert.deepEqual([over.next?.id, "dates" in over], [e!.id, false]);
});

test("a series' other dates leave out cancelled, draft, ended and started ones, and follow a moved date's new start", async () => {
  const host = await join();
  const hostId = await start(host);
  const { dates: [a, b, c, d, e, f, g] } = await weekly(host, hostId, [1, 8, 15, 22, 29, 36, 43]);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, b!.id));
  await t.db.update(events).set({ status: "draft" }).where(eq(events.id, c!.id));
  await move(d!, -DAY); // ended
  await move(e!, -HOUR); // on now
  assert.deepEqual(await datesOn(a!), ids(f!, g!));
  await move(g!, 2 * DAY);
  assert.deepEqual(await datesOn(a!), ids(g!, f!));
  // A date under way still sends them, and so does a cancelled one until its end.
  assert.deepEqual(await datesOn(e!), ids(a!, g!, f!));
  assert.deepEqual(await datesOn(b!), ids(a!, g!, f!));
  await move(b!, -DAY);
  assert.equal(await datesOn(b!), undefined);
});

test("a series' other dates are public ones only, whichever page they're on, and a private host sends none", async () => {
  const host = await join();
  const hostId = await start(host);
  const { dates: [a, b, c] } = await weekly(host, hostId, [1, 8, 15]);
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, b!.id));
  assert.deepEqual(await datesOn(a!), ids(c!));
  assert.deepEqual(await datesOn(b!), ids(a!, c!));
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, c!.id));
  assert.ok(!("dates" in (await page(a!.slug))));
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, hostId));
  for (const x of [a!, b!, c!]) assert.ok(!("dates" in (await page(x.slug))));
});
