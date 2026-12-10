import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Ticket } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { bookings, eventLoves, users } from "./db/schema.ts";

// Loved it (W10): only after the event is over, only by people who were checked in, once each, private to the account.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(5_000_000 + ++n * 13).padStart(9, "0")}`;
const HOUR = 3600_000;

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
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
let hn = 0;
const newHost = async (a: P) => (await as(a)("POST", "/hosts", { name: `Heart Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body.id as string;
// A published free event starting in an hour, over in three.
const publish = async (a: P, hostId: string) => {
  const e = (await as(a)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string };
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  const form = new FormData();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  const res = await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${a.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal(res.status, 200);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(HOUR), endsAt: iso(3 * HOUR), place })).status, 200);
  const tier = (await as(a)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 0 })).body.id as string;
  assert.equal((await as(a)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, hostId, tier };
};
type E = Awaited<ReturnType<typeof publish>>;
const book = async (u: P, e: E) => {
  const r = await as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 1 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as Ticket;
};
// Checked in through the real door route, by the host's owner.
const admit = async (owner: P, e: E, tk: Ticket) => {
  const r = await as(owner)("POST", `/hosts/${e.hostId}/check-in/${tk.id}/admit`, { from: 0, total: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const rows = (userId: string) => t.db.select().from(eventLoves).where(eq(eventLoves.userId, userId));
// An event a went to and was let in at; the clock is moved past its end by the caller.
const went = async () => {
  const owner = await join(), a = await join();
  const e = await publish(owner, await newHost(owner));
  await admit(owner, e, await book(a, e));
  return { owner, a, e };
};

test("signed out: 401 on all three", async () => {
  const id = randomUUID();
  assert.equal((await t.call("PUT", `/me/loves/${id}`)).status, 401);
  assert.equal((await t.call("DELETE", `/me/loves/${id}`)).status, 401);
  assert.equal((await t.call("GET", "/me/loves")).status, 401);
});

test("not over yet: 409 notEnded, no row; unknown, bad or draft ids 404", async () => {
  const { owner, a, e } = await went();
  const r = await as(a)("PUT", `/me/loves/${e.id}`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "notEnded");
  assert.equal((await rows(a.me.id)).length, 0);
  const draft = (await as(owner)("POST", `/hosts/${e.hostId}/events`, { title: "Draft" })).body.id as string;
  for (const id of [randomUUID(), "nope", draft]) assert.equal((await as(a)("PUT", `/me/loves/${id}`)).status, 404, id);
});

test("only people who were in: not checked in, someone else's booking, a cancelled one: 403 notAttended", async () => {
  const owner = await join(), a = await join(), b = await join(), c = await join(), d = await join();
  const e = await publish(owner, await newHost(owner));
  const other = await publish(owner, e.hostId); // a never books this one; being in at e doesn't open it
  await book(b, e); // booked, never let in
  await admit(owner, e, await book(a, e));
  const tc = await book(c, e);
  await admit(owner, e, tc);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, tc.id));
  t.tick(4 * HOUR);
  for (const [u, ev] of [[b, e], [c, e], [d, e], [a, other]] as const) {
    const r = await as(u)("PUT", `/me/loves/${ev.id}`);
    assert.equal(r.status, 403);
    assert.equal(r.body.error, "notAttended");
    assert.equal((await rows(u.me.id)).length, 0);
  }
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
});

test("love, again, take off: one row, first time kept; DELETE idempotent", async () => {
  const { a, e } = await went();
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [e.id] });
  const [first] = await rows(a.me.id);
  t.tick(60_000);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  const again = await rows(a.me.id);
  assert.equal(again.length, 1);
  assert.equal(again[0]!.createdAt.getTime(), first!.createdAt.getTime());
  assert.equal((await as(a)("DELETE", `/me/loves/${e.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [] });
  assert.equal((await as(a)("DELETE", `/me/loves/${e.id}`)).status, 204);
  assert.equal((await as(a)("DELETE", "/me/loves/nope")).status, 204);
});

test("GET lists only your own, oldest first", async () => {
  const owner = await join(), a = await join(), b = await join();
  const hostId = await newHost(owner);
  const e1 = await publish(owner, hostId), e2 = await publish(owner, hostId);
  for (const e of [e1, e2]) for (const u of [a, b]) await admit(owner, e, await book(u, e));
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e2.id}`)).status, 204);
  t.tick(1000);
  assert.equal((await as(a)("PUT", `/me/loves/${e1.id}`)).status, 204);
  assert.equal((await as(b)("PUT", `/me/loves/${e1.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [e2.id, e1.id] });
  assert.deepEqual((await as(b)("GET", "/me/loves")).body, { events: [e1.id] });
});

// Due straight in the table, as interests.test.ts does (asking needs a fresh sign-in), then the real sweep.
test("deleting the account clears its loves", async () => {
  const { a, e } = await went();
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, a.me.id));
  const { runDeletions } = await import("./auth/deletion.ts");
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  assert.equal((await rows(a.me.id)).length, 0);
});
