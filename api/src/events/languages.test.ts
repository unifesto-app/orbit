import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eq, inArray, sql } from "drizzle-orm";
import { TeamEvent } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { auditLog, events, eventSlugs, hosts, saves, staffGrants, teamRoles, ticketTypes } from "../db/schema.ts";

// Event languages (APP22): what apps from before them write and read, the search filter, staff, copies and the backfill.

let t: Awaited<ReturnType<typeof testApp>>;
let owner: P;
let host: typeof hosts.$inferSelect;
before(async () => {
  t = await testApp();
  owner = await join();
  [host] = (await t.db.insert(hosts).values({ name: "Talk Club", slug: "talk-club", kind: "other", city: "Hyderabad", ownerId: owner.me.id, createdBy: owner.me.id }).returning()) as [typeof host];
  await t.db.insert(teamRoles).values({ hostId: host.id, role: "admin", contact: "o@example.com", userId: owner.me.id, addedBy: owner.me.id, addedAt: at(0), startedAt: at(0) });
});
after(() => t.close());

const HOUR = 3_600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
type P = { access: string; me: { id: string } };
const join = async () => {
  const p = `8${String(9_100_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device })).body as P;
};
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const at = (ms: number) => new Date(t.now() + ms);
const event = async (o: Partial<typeof events.$inferInsert> = {}) => {
  const slug = `talk-${++n}`;
  const [e] = await t.db
    .insert(events)
    .values({
      hostId: host.id, slug, status: "published", title: "A night", category: "comedy", startsAt: at(3 * DAY), endsAt: at(3 * DAY + 2 * HOUR), publishedAt: at(0),
      venue: "Hall", address: "Road 1", area: "Centre", city: "Hyderabad", lat: 17.4, lng: 78.4, createdBy: owner.me.id, ...o,
    })
    .returning();
  await t.db.insert(eventSlugs).values({ slug, eventId: e!.id });
  await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General" });
  return e!;
};
const edit = async (id: string, body: object, path = `/events/${id}`) => {
  const r = await as(owner)("PATCH", path, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const got = (e: any) => [e.languages, e.details];
const page = async (slug: string) => (await t.call("GET", `/public/events/${slug}`)).body;

// The migration's own statement, run again on rows made here.
const backfill = (starts: string) => {
  const found = readFileSync(new URL("../../drizzle/0071_pushes_languages.sql", import.meta.url), "utf8").split("--> statement-breakpoint").filter((x) => x.includes(starts));
  assert.equal(found.length, 1);
  return found[0]!;
};

test("the backfill reads whole words, any case, in Orbit's order, on comedy only, and leaves the text", async () => {
  const typed = ["Hindi and English", "ENGLISH/telugu", "urdu, hindi", "Hinglish", "Tamil", "Englishman", undefined];
  const made = [];
  for (const language of typed) made.push(await event({ details: language ? { language, seating: "Floor" } : {} }));
  const jam = await event({ category: "jams", details: { language: "Hindi" } });
  await t.db.execute(sql.raw(backfill('UPDATE "events"')));
  const rows = await t.db.select().from(events).where(inArray(events.id, [...made, jam].map((e) => e.id)));
  const of = (id: string) => rows.find((r) => r.id === id)!;
  assert.deepEqual(made.map((e) => of(e.id).languages), [["hindi", "english"], ["telugu", "english"], ["hindi", "urdu"], [], [], [], []]);
  assert.deepEqual(made.map((e) => of(e.id).details.language), typed);
  assert.deepEqual(of(jam.id).languages, []);
});

test("saves from before the migration wait for booking only where nothing has gone on sale", async () => {
  const made: Record<string, Awaited<ReturnType<typeof event>>> = { later: await event(), partly: await event(), open: await event(), started: await event({ startsAt: at(-DAY), endsAt: at(DAY) }), draft: await event({ status: "draft" }) };
  for (const k of ["later", "partly", "started", "draft"]) await t.db.update(ticketTypes).set({ salesStartAt: at(2 * DAY) }).where(eq(ticketTypes.eventId, made[k]!.id));
  await t.db.insert(ticketTypes).values({ eventId: made.partly!.id, name: "Early", salesStartAt: at(-DAY) });
  for (const e of Object.values(made)) await t.db.insert(saves).values({ userId: owner.me.id, eventId: e.id });
  await t.db.execute(sql.raw(backfill('UPDATE "saves"')));
  assert.deepEqual((await t.db.select().from(saves).where(eq(saves.waits, true))).map((s) => s.eventId), [made.later!.id]);
});

test("the database refuses an unknown language, and No words beside one", async () => {
  const e = await event();
  for (const bad of [["tamil"], ["none", "hindi"], ["none", "none"]])
    await assert.rejects(t.db.update(events).set({ languages: bad as never }).where(eq(events.id, e.id)), (x: any) => x.cause.code === "23514");
  await t.db.update(events).set({ languages: ["none"] }).where(eq(events.id, e.id));
});

test("written as sent, on any category, and read back by the team, the page and every card", async () => {
  const e = await event({ category: "jams" });
  assert.deepEqual((await edit(e.id, { languages: ["english", "telugu", "english"] })).languages, ["telugu", "english"]);
  assert.deepEqual(TeamEvent.parse((await as(owner)("GET", `/events/${e.id}`)).body).languages, ["telugu", "english"]);
  const pub = await page(e.slug);
  assert.deepEqual(got(pub), [["telugu", "english"], {}]); // only comedy's page had a language before
  const card = (await t.call("GET", "/public/discover?city=Hyderabad")).body.near.find((x: any) => x.id === e.id);
  assert.deepEqual(card.languages, ["telugu", "english"]);
  for (const bad of [["none", "hindi"], ["tamil"], "hindi"]) assert.equal((await as(owner)("PATCH", `/events/${e.id}`, { languages: bad })).status, 400);
  assert.deepEqual((await edit(e.id, { title: "Other" })).languages, ["telugu", "english"]);
  assert.deepEqual((await edit(e.id, { languages: [] })).languages, []);
});

test("an app from before: its typed line is kept and read; the same line again changes nothing", async () => {
  const e = await event();
  const old = (language: string, more = {}) => edit(e.id, { details: { language, seating: "Floor", ...more } });
  assert.deepEqual(got(await old("Hindi and english")), [["hindi", "english"], { language: "Hindi and english", seating: "Floor" }]);
  assert.deepEqual(got(await page(e.slug)), [["hindi", "english"], { language: "Hindi and English", seating: "Floor" }]);
  // A newer editor saves the seating alone, with no line: it stays.
  assert.deepEqual(got(await edit(e.id, { details: { seating: "Sofas" } })), [["hindi", "english"], { language: "Hindi and english", seating: "Sofas" }]);
  // The line as it was isn't read again. A new one is what the host says now.
  await t.db.update(events).set({ languages: ["telugu"] }).where(eq(events.id, e.id));
  assert.deepEqual(got(await old("Hindi and english")), [["telugu"], { language: "Hindi and english", seating: "Floor" }]);
  assert.deepEqual((await old("Urdu")).languages, ["urdu"]);
  // One Orbit has no word for: the page says it as typed, not the language it replaced.
  assert.deepEqual(got(await old("Tamil")), [[], { language: "Tamil", seating: "Floor" }]);
  assert.deepEqual(got(await page(e.slug)), [[], { language: "Tamil", seating: "Floor" }]);
  // Not comedy: a typed line is nothing, as it always was.
  const jam = await event({ category: "jams" });
  assert.deepEqual(got(await edit(jam.id, { details: { language: "Hindi", style: "Blues" } })), [[], { style: "Blues" }]);
});

test("languages sent, none said included, drop the typed line, stored or sent beside them; older apps still read them", async () => {
  const st = await join();
  await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: at(-2 * DAY), startsAt: at(-DAY) });
  const typed = () => event({ details: { language: "Tamil", seating: "Floor" } });
  const byHost = (id: string, b: object) => edit(id, b);
  const byStaff = async (id: string, b: object) => (await as(st)("PATCH", `/galaxy/events/${id}/details`, b)).body;
  for (const save of [byHost, byStaff]) {
    const a = await typed(), b = await typed(), c = await typed();
    assert.deepEqual(got(await save(a.id, { languages: ["telugu"] })), [["telugu"], { seating: "Floor" }]);
    assert.deepEqual(got(await page(a.slug)), [["telugu"], { seating: "Floor", language: "Telugu" }]);
    assert.deepEqual(got(await save(b.id, { languages: [] })), [[], { seating: "Floor" }]);
    assert.deepEqual(got(await page(b.slug)), [[], { seating: "Floor" }]);
    assert.deepEqual(got(await save(c.id, { languages: ["none"], details: { language: "Hindi", seating: "Sofas" } })), [["none"], { seating: "Sofas" }]);
    assert.equal((await page(c.slug)).details.language, "No words");
  }
});

test("search narrows events by language, with every other filter; an unknown one is refused", async () => {
  const both = await event({ title: "Zebra mic", languages: ["telugu", "hindi"] }), hindi = await event({ title: "Zebra talk", languages: ["hindi"] });
  const jam = await event({ title: "Zebra jam", category: "jams", languages: ["telugu"] }), quiet = await event({ title: "Zebra hush", languages: ["none"] });
  const found = async (q: string) => (await t.call("GET", `/public/search?q=zebra${q}`)).body.events.map((e: any) => e.id).sort();
  const ids = (...es: { id: string }[]) => es.map((e) => e.id).sort();
  assert.deepEqual(await found(""), ids(both, hindi, jam, quiet));
  assert.deepEqual(await found("&language=telugu"), ids(both, jam));
  assert.deepEqual(await found("&language=hindi"), ids(both, hindi));
  assert.deepEqual(await found("&language=urdu"), []);
  assert.deepEqual(await found("&language=telugu&category=jams&free=1&when=week&in=Hyderabad"), ids(jam));
  assert.deepEqual(await found("&language=telugu&in=Pune"), []);
  for (const bad of ["none", "tamil", ""]) assert.equal((await t.call("GET", `/public/search?language=${bad}`)).status, 400);
  const r = (await t.call("GET", "/public/search?q=talk&category=fests&language=urdu")).body;
  assert.deepEqual([r.events, r.hosts.map((h: any) => h.name)], [[], ["Talk Club"]]); // events only, as free does
});

test("staff set them too: sent or typed, on the event, its page and the audit", async () => {
  const st = await join(), e = await event();
  await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: at(-2 * DAY), startsAt: at(-DAY) });
  const set = await as(st)("PATCH", `/galaxy/events/${e.id}/details`, { languages: ["urdu", "hindi"] });
  assert.deepEqual([set.status, set.body.languages], [200, ["hindi", "urdu"]]);
  assert.deepEqual((await as(st)("GET", `/galaxy/events/${e.id}`)).body.event.languages, ["hindi", "urdu"]);
  assert.deepEqual((await as(st)("PATCH", `/galaxy/events/${e.id}/details`, { details: { language: "English" } })).body.languages, ["english"]);
  const logged = (await t.db.select().from(auditLog).where(eq(auditLog.actorId, st.me.id))).filter((l) => l.action === "events.details").map((l) => l.data as object);
  assert.deepEqual(logged.find((d) => !("details" in d)), { eventId: e.id, languages: ["hindi", "urdu"] });
  assert.deepEqual(logged.find((d) => "details" in d), { eventId: e.id, details: { language: "English" }, languages: ["english"] });
});

test("a copy, a series' dates, Add dates and an edit of the rest carry them", async () => {
  const src = await event({ languages: ["telugu"] });
  const copy = await as(owner)("POST", `/events/${src.id}/copy`);
  assert.deepEqual([copy.status, copy.body.languages], [201, ["telugu"]]);

  const d = await event({ status: "draft", publishedAt: null, poster: "https://x.test/p.webp", posterTone: "#111111", languages: ["hindi"] });
  assert.equal((await as(owner)("PUT", `/events/${d.id}/repeat`, { every: "week", count: 20 })).status, 200);
  const pub = await as(owner)("POST", `/events/${d.id}/publish`);
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  const dates = async () => (await t.db.select().from(events).where(eq(events.seriesId, pub.body.series.id)).orderBy(events.seriesIndex));
  let all = await dates();
  assert.equal(all.length, 12);
  assert.ok(all.every((e) => e.languages.join() === "hindi"));
  assert.equal(new Set(all.map((e) => e.publishedAt!.getTime())).size, 1); // one first publish, as the near-you push reads it
  await edit(all[2]!.id, { languages: ["english"] }, `/events/${all[2]!.id}/rest`);
  all = await dates();
  assert.deepEqual(all.map((e) => e.languages.join()), ["hindi", "hindi", ...Array(10).fill("english")]);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, d.id)); // room for one more
  const more = await as(owner)("POST", `/series/${pub.body.series.id}/more`);
  assert.ok(more.status < 300, JSON.stringify(more.body));
  assert.deepEqual((await dates()).at(-1)!.languages, ["english"]);
  assert.equal((await dates()).length, 13);
});
