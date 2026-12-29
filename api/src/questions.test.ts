import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { type EventAnswers, type Question, type Ticket } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { auditLog, bookings, events, eventSeries, payments, staffGrants, teamRoles, ticketTypes, users } from "./db/schema.ts";
import { pollPayments } from "./payments/routes.ts";
import { sweepNames } from "./seats.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// Booking questions (EVENT18): asked, answered, locked, copied and deleted. Razorpay is a fake fetch, as in claims.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>(), ordering: null as null | (() => Promise<unknown>) }; // `ordering` runs once, while an order is being made
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (method === "POST" && path === "/orders" && rzState.ordering) {
    const run = rzState.ordering;
    rzState.ordering = null;
    await run();
  }
  if (method === "POST" && path === "/orders") return json({ id: `order_${++rzState.orders}`, amount: body.amount, receipt: body.receipt });
  let m = path.match(/^\/orders\/([^/]+)\/payments$/);
  if (m) return json({ items: rzState.captured.get(m[1]!) ?? [] });
  m = path.match(/^\/payments\/([^/]+)$/);
  if (m) {
    const p = [...rzState.captured.values()].flat().find((x) => x.id === m![1]);
    return p ? json(p) : json({ error: { code: "BAD_REQUEST_ERROR" } }, 400);
  }
  m = path.match(/^\/payments\/([^/]+)\/refunds$/);
  if (m) return json({ items: rzState.refunds.filter((r) => r.payment_id === m![1]) });
  m = path.match(/^\/payments\/([^/]+)\/refund$/);
  if (m) {
    const r: RzRefund = { id: `rfnd_${rzState.refunds.length + 1}`, payment_id: m[1]!, amount: body.amount, status: "pending", receipt: body.receipt, notes: body.notes };
    rzState.refunds.push(r);
    return json(r);
  }
  return json({ error: { code: "NOT_FOUND" } }, 404);
}) as typeof fetch;

const rz = razorpay({ ...KEY, fetch: fakeFetch });
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: rz, questions: true })));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async (name = "Riya Kapoor", dob = "2000-05-01") => {
  const p = `8${String(7_700_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob, device })).body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
let hn = 0;
const publish = async (pricePaise = 0, startIn = 5 * DAY, quantity: number | null = null, more: object = {}, kind = "comedy") => {
  const u = await join("Hosty Host");
  const hostId = ((await as(u)("POST", "/hosts", { name: `Claim Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: kind, ...more, startsAt: iso(startIn), endsAt: iso(startIn + 2 * HOUR), place })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise, quantity });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, slug: e.slug, hostId, host: u, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;

type Said = { q: string; ask?: string; answer: string }[];
let pn = 0;
const book = (u: P, e: E, answers?: Said, quantity = 1, tier = e.tier) => as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: tier, quantity, answers });
const order = (u: P, e: E, answers?: Said, quantity = 1) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity, answers });
// The money lands on an order: the app's verify.
const pay = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const paid = { id: `pay_f${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  return (await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) })).body as { status: string; bookingId: string; reason?: string };
};
const get = async (u: P, id: string) => (await as(u)("GET", `/me/tickets/${id}`)).body as Ticket;
const stored = async (id: string) => (await t.db.select().from(bookings).where(eq(bookings.id, id)))[0]!;
const ordered = async (orderId: string) => (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, orderId)))[0]!;
const eventRow = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
const patch = (u: P, id: string, questions: object[], rest = "") => as(u)("PATCH", `/events/${id}${rest}`, { questions });
// Sets the questions and answers them as the team reads them.
const ask = async (e: { id: string; host: P }, ...questions: object[]) => {
  const r = await patch(e.host, e.id, questions);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.questions as (Question & { answered: boolean })[];
};
const FOOD = { kind: "choice", ask: "What will you eat?", choices: ["Veg", "Chicken"], must: true };
const SIZE = { kind: "text", ask: "T-shirt size" };
const STEP = { kind: "yesno", ask: "Do you need step-free entry?" };
const answers = async (u: P, e: E) => (await as(u)("GET", `/events/${e.id}/answers`)).body as EventAnswers;
const seat = async (e: E, role: "lead" | "crew" | "admin", eventId: string | null) => {
  const u = await join();
  await t.db.insert(teamRoles).values({ hostId: e.hostId, role, eventId, contact: `+91${++n}`, userId: u.me.id, addedBy: e.host.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
  return u;
};
const said = (a: { q: string; answer: string }[]) => a.map((x) => x.answer);

test("a free booking: asked on the public read, checked, kept with the question's words, and shown to nobody else", async () => {
  const e = await publish(0, 12 * HOUR);
  const [food, size, step] = await ask(e, FOOD, SIZE, STEP);
  assert.deepEqual((await t.call("GET", `/public/events/${e.slug}`)).body.questions, [{ ...FOOD, id: food!.id, tickets: null }, { ...SIZE, id: size!.id, must: false, tickets: null }, { ...STEP, id: step!.id, must: false, tickets: null }]);
  const a = await join("Aarav Mehta");
  const veg = { q: food!.id, answer: "Veg" };
  for (const bad of [[], [{ q: food!.id, answer: " " }], [{ q: food!.id, answer: "Fish" }], [{ q: size!.id, answer: "M" }], [veg, { q: step!.id, answer: "maybe" }]]) {
    const r = await book(a, e, bad);
    assert.deepEqual([r.status, r.body.error], [409, "answers"], JSON.stringify(bad));
  }
  for (const bad of ["x".repeat(201), "a\nb", "\u202eM", "fuck"]) assert.equal((await book(a, e, [veg, { q: size!.id, answer: bad }])).status, 400);
  const other = "0b8f6f0e-1111-4111-8111-111111111111";
  const tk = (await book(a, e, [{ q: other, answer: "Stray" }, veg, { q: size!.id, answer: " Zebra " }])).body as Ticket;
  assert.deepEqual(tk.answers, [{ q: food!.id, ask: FOOD.ask, answer: "Veg" }, { q: size!.id, ask: SIZE.ask, answer: "Zebra" }]);

  const s = await join("Staff Person");
  for (const f of ["hosts", "money"] as const) await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[f], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const scan = await as(e.host)("POST", `/hosts/${e.hostId}/check-in/scan`, { eventId: e.id, text: tk.qr });
  assert.equal(scan.body.result, "in");
  for (const r of [
    scan, await t.call("POST", "/public/ticket", { link: tk.link }), await as(e.host)("GET", `/hosts/${e.hostId}/events/${e.id}/guests`), await as(e.host)("GET", `/hosts/${e.hostId}/events/${e.id}/guests?q=Zebra`),
    await as(s)("GET", `/galaxy/bookings?event=${e.id}`), await as(s)("GET", `/galaxy/check-in/${e.id}`), await as(s)("GET", "/galaxy/money/payments"), await as(s)("GET", `/galaxy/events/${e.id}`),
  ]) {
    assert.equal(r.status, 200);
    assert.doesNotMatch(JSON.stringify(r.body), /Zebra|"answers"/);
  }
  assert.doesNotMatch(JSON.stringify(t.notices), /Zebra/);

  // On an order nobody has paid yet, the money pages leave them out too.
  const paid = await publish(50_000);
  const [colour] = await ask(paid, { kind: "text", ask: "Team colour" });
  const open = await ordered((await order(a, paid, [{ q: colour!.id, answer: "Zebra" }])).body.orderId);
  assert.deepEqual(said(open.answers), ["Zebra"]);
  for (const path of ["/galaxy/money/payments", `/galaxy/money/payments/${open.id}`]) {
    const r = await as(s)("GET", path);
    assert.equal(r.status, 200, path);
    assert.match(JSON.stringify(r.body), new RegExp(open.id));
    assert.doesNotMatch(JSON.stringify(r.body), /Zebra|"answers"/, path);
  }
});

test("an app from before the questions books without answers, free and paid; an empty list is a new app's", async () => {
  const free = await publish(), paid = await publish(50_000);
  const [q] = await ask(free, FOOD);
  await ask(paid, FOOD);
  const a = await join("Old App"), b = await join("New App");
  const tk = (await book(a, free)).body as Ticket;
  assert.deepEqual([tk.status, tk.answers], ["confirmed", []]);
  assert.equal((await pay(a, (await order(a, paid)).body)).status, "paid");
  for (const r of [await book(b, free, []), await order(b, paid, [])]) assert.deepEqual([r.status, r.body.error], [409, "answers"]);
  const got = await book(b, free, [{ q: q!.id, answer: "Chicken" }]);
  assert.equal(got.status, 201);
  assert.deepEqual((await answers(free.host, free)).questions, [
    { id: q!.id, ask: FOOD.ask, off: false, asked: 2, answered: 1, answers: [{ bookingId: got.body.id, name: "New App", answer: "Chicken" }], kind: "choice", counts: [{ answer: "Veg", n: 0 }, { answer: "Chicken", n: 1 }] },
  ]);
});

test("only the questions of the ticket booked are asked and kept", async () => {
  const e = await publish();
  const day = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Day pass", pricePaise: 0, quantity: null })).body.id as string;
  const spare = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Spare", pricePaise: 0, quantity: null })).body.id as string;
  const other = await publish();
  const [food, size, both, none] = await ask(e, { ...FOOD, tickets: [day] }, { ...SIZE, tickets: [spare] }, { ...STEP, tickets: [spare, e.tier] }, { kind: "text", ask: "Team colour", tickets: [other.tier] });
  assert.deepEqual(none!.tickets, []); // another event's ticket is none of this one's
  const a = await join(), b = await join();
  const veg = { q: food!.id, answer: "Veg" };
  assert.deepEqual(((await book(a, e, [veg])).body as Ticket).answers, []);
  assert.equal((await book(b, e, [], 1, day)).body.error, "answers");
  assert.deepEqual(said(((await book(b, e, [veg, { q: size!.id, answer: "M" }], 1, day)).body as Ticket).answers!), ["Veg"]);
  assert.deepEqual((await answers(e.host, e)).questions.map((q) => q.asked), [1, 0, 1, 0]);

  // Its only ticket type goes: it asks nobody, never everyone.
  assert.equal((await as(e.host)("DELETE", `/events/${e.id}/tickets/${spare}`)).status, 204);
  assert.deepEqual((await eventRow(e.id)).questions.map((q) => q.tickets), [[day], [], [e.tier], []]);
  assert.deepEqual((await t.call("GET", `/public/events/${e.slug}`)).body.questions.map((q: Question) => q.id), [food!.id, both!.id]);
});

test("a paid booking: the answers wait on the order, follow a change, and move to the ticket", async () => {
  const e = await publish(50_000);
  const [food, size] = await ask(e, FOOD, SIZE);
  const a = await join();
  assert.equal((await order(a, e, [])).body.error, "answers");
  const o = (await order(a, e, [{ q: food!.id, answer: "Veg" }])).body;
  assert.equal((await order(a, e, [{ q: food!.id, answer: "Fish" }])).body.error, "answers");
  const again = (await order(a, e, [{ q: food!.id, answer: "Chicken" }, { q: size!.id, answer: "L" }])).body;
  assert.deepEqual([again.orderId, again.already, said((await ordered(o.orderId)).answers)], [o.orderId, true, ["Chicken", "L"]]);
  const tk = await get(a, (await pay(a, o)).bookingId);
  assert.deepEqual([said(tk.answers!), (await ordered(o.orderId)).answers], [["Chicken", "L"], []]);
});

test("questions changed while someone pays: the money books, with the words they saw", async () => {
  const e = await publish(50_000);
  const [size] = await ask(e, SIZE);
  const a = await join(), b = await join();
  const o = (await order(a, e, [{ q: size!.id, answer: "L" }])).body, bare = (await order(b, e)).body;
  // An app from before the questions pays the same order again: it keeps its answers. One that asks can empty them.
  assert.deepEqual([(await order(a, e)).body.orderId, said((await ordered(o.orderId)).answers)], [o.orderId, ["L"]]);
  assert.deepEqual([(await order(a, e, [])).body.orderId, (await ordered(o.orderId)).answers], [o.orderId, []]);
  assert.equal((await order(a, e, [{ q: size!.id, answer: "L" }])).body.already, true);
  // An open order holds it: its words stay, and it can be stopped and a needed one added.
  assert.equal((await patch(e.host, e.id, [{ ...SIZE, id: size!.id, ask: "Shoe size" }])).body.error, "questionLocked");
  assert.equal((await ask(e, { ...SIZE, id: size!.id, off: true }, FOOD)).length, 2);
  assert.deepEqual(((await get(a, (await pay(a, o)).bookingId))).answers, [{ q: size!.id, ask: SIZE.ask, answer: "L" }]);
  const r = await pay(b, bare);
  assert.deepEqual([r.status, (await get(b, r.bookingId)).answers], ["paid", []]);
});

test("an edit that lands while the order is being made: no order, read the questions again", async () => {
  const e = await publish(50_000);
  let [size] = await ask(e, SIZE);
  const a = await join();
  const large = () => [{ q: size!.id, answer: "L" }];
  rzState.ordering = async () => void ([size] = await ask(e, { ...SIZE, id: size!.id, ask: "Shoe size" }));
  const r = await order(a, e, large());
  assert.deepEqual([r.status, r.body.error, (await t.db.select().from(payments).where(eq(payments.eventId, e.id))).length], [409, "answers", 0]);
  const o = await order(a, e, large());
  assert.deepEqual([o.status, (await ordered(o.body.orderId)).answers], [201, [{ q: size!.id, ask: "Shoe size", answer: "L" }]]);
});

test("a booking and an edit at once: the answer never ends up under other words", async () => {
  const e = await publish();
  for (let i = 0; i < 6; i++) {
    const [q] = await ask(e, { ...SIZE, ask: `Size ${i}` });
    const a = await join();
    const [b, p] = await Promise.all([book(a, e, [{ q: q!.id, answer: "L" }]), patch(e.host, e.id, [{ id: q!.id, kind: "text", ask: `Changed ${i}` }])]);
    assert.equal(b.status, 201);
    const now = (await eventRow(e.id)).questions.find((x) => x.id === q!.id)!;
    assert.deepEqual([(b.body as Ticket).answers![0]!.ask, p.status], [now.ask, now.ask.startsWith("Size") ? 409 : 200]);
  }
});

test("the lock: once answered, words, kind and choices stay; choices, must and tickets can be added to or changed; leaving it out stops it", async () => {
  const e = await publish();
  let [food, size] = await ask(e, FOOD, SIZE);
  assert.deepEqual([food!.answered, size!.answered], [false, false]);
  const a = await join();
  assert.equal((await book(a, e, [{ q: food!.id, answer: "Veg" }])).status, 201);
  const f = { ...FOOD, id: food!.id }, s = { ...SIZE, id: size!.id };
  for (const bad of [{ ...f, ask: "Food?" }, { ...f, choices: ["Veg", "Fish"] }, { id: f.id, kind: "text", ask: FOOD.ask }]) {
    const r = await patch(e.host, e.id, [bad, s]);
    assert.deepEqual([r.status, r.body.error], [409, "questionLocked"]);
  }
  [food, size] = await ask(e, { ...f, choices: ["Egg", "Chicken", "Veg"], must: false, tickets: [e.tier] }, { ...s, ask: "Shoe size" });
  assert.deepEqual([food!.answered, food!.choices, food!.must, size!.ask, size!.answered], [true, ["Egg", "Chicken", "Veg"], false, "Shoe size", false]);
  const left = await ask(e); // both left out: the answered one is kept, stopped
  assert.deepEqual(left.map((q) => [q.id, q.off, q.answered]), [[f.id, true, true]]);
  assert.deepEqual((await t.call("GET", `/public/events/${e.slug}`)).body.questions, []);
  assert.deepEqual((await answers(e.host, e)).questions.map((q) => [q.off, q.asked, q.answered]), [[true, 1, 1]]);
  // Stopped, it doesn't count towards the 5, and can be asked again.
  assert.equal((await ask(e, left[0]!, ...[1, 2, 3, 4, 5].map((i) => ({ kind: "text", ask: `Extra ${i}` })))).length, 6);
  assert.equal((await patch(e.host, e.id, [1, 2, 3, 4, 5, 6].map((i) => ({ kind: "text", ask: `Extra ${i}` })))).status, 400);
  assert.equal((await ask(e, { ...left[0]!, off: false }))[0]!.off, undefined);
});

test("refused: what a host can't ask, and lists that don't hold together", async () => {
  const e = await publish();
  const r = await patch(e.host, e.id, [{ kind: "text", ask: "Your WhatsApp?" }]);
  assert.deepEqual([r.status, r.body.error, r.body.message], [400, "cantAsk", "Orbit can't ask buyers for that."]);
  assert.equal((await patch(e.host, e.id, [{ ...FOOD, choices: ["Male", "Female"] }])).body.error, "cantAsk");
  assert.equal((await patch(e.host, e.id, [{ ...FOOD, choices: ["Veg", "fuck"] }])).body.error, "notAllowed");
  const id = "0b8f6f0e-1111-4111-8111-111111111111";
  for (const bad of [[{ kind: "choice", ask: "Food" }], [{ ...FOOD, choices: ["Veg"] }], [{ ...FOOD, choices: ["Veg", "veg"] }], [{ ...SIZE, choices: ["S", "M"] }], [{ ...SIZE, ask: "a\nb" }], [{ ...SIZE, id }, { ...STEP, id }], [{ ...SIZE, ask: "x".repeat(121) }]])
    assert.equal((await patch(e.host, e.id, bad)).status, 400, JSON.stringify(bad));
});

test("answers are for the host's Admins and the event's lead: never Crew, Desk, another event's lead or a stranger", async () => {
  const e = await publish(0, 12 * HOUR), other = await publish();
  const [size] = await ask(e, SIZE);
  const a = await join("Aarav Mehta");
  const tk = (await book(a, e, [{ q: size!.id, answer: "L" }])).body as Ticket;
  const lead = await seat(e, "lead", e.id);
  for (const u of [e.host, await seat(e, "admin", null), lead])
    assert.deepEqual((await answers(u, e)).questions, [{ id: size!.id, ask: SIZE.ask, off: false, asked: 1, answered: 1, kind: "text", answers: [{ bookingId: tk.id, name: "Aarav Mehta", answer: "L" }] }]);
  const crew = await seat(e, "crew", e.id), desk = await seat(e, "crew", null);
  const otherLead = await seat(other, "lead", other.id);
  for (const u of [crew, desk, other.host, otherLead, a]) assert.equal((await as(u)("GET", `/events/${e.id}/answers`)).status, 404);
  assert.equal((await as(crew)("GET", `/hosts/${e.hostId}/events/${e.id}/guests`)).status, 200); // they do work its door
  assert.equal((await patch(crew, e.id, [])).status, 404);
  assert.equal((await patch(lead, e.id, [{ ...SIZE, id: size!.id, must: true }])).status, 200);
  // Its door closes 3 hours after the end, and the lead's seat with it; the Admins still read them.
  const ended = (ms: number) => t.db.update(events).set({ startsAt: new Date(t.now() - 9 * HOUR), endsAt: new Date(t.now() - ms) }).where(eq(events.id, e.id));
  const reads = async () => Promise.all([lead, e.host].map(async (u) => (await as(u)("GET", `/events/${e.id}/answers`)).status));
  await ended(2 * HOUR);
  assert.deepEqual(await reads(), [200, 200]);
  await ended(3 * HOUR + 1000);
  assert.deepEqual(await reads(), [404, 200]);
});

test("the booker changes answers until the start; a claimed seat was never asked", async () => {
  const e = await publish(0, 2 * HOUR);
  const [food, size] = await ask(e, FOOD, SIZE);
  const a = await join(), b = await join();
  const tk = (await book(a, e, undefined, 2)).body as Ticket;
  const put = (u: P, id: string, answers: Said) => as(u)("PUT", `/me/tickets/${id}/answers`, { answers });
  assert.equal((await put(b, tk.id, [])).status, 404);
  assert.equal((await put(a, tk.id, [])).body.error, "answers");
  assert.equal((await put(a, tk.id, [{ q: food!.id, answer: "fuck" }])).body.error, "notAllowed");
  assert.deepEqual(said((await put(a, tk.id, [{ q: food!.id, answer: "Veg" }, { q: size!.id, answer: "L" }])).body.answers), ["Veg", "L"]);
  await ask(e, { ...FOOD, id: food!.id }); // the size stops being asked: its answer stays
  assert.deepEqual(said((await put(a, tk.id, [{ q: food!.id, answer: "Chicken" }])).body.answers), ["L", "Chicken"]);

  const link = (await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.claimLink;
  const mine = (await as(b)("POST", "/me/claims", { link })).body as Ticket;
  assert.deepEqual([mine.answers, said((await get(a, tk.id)).answers!)], [undefined, ["L", "Chicken"]]);
  assert.equal((await put(b, mine.id, [{ q: food!.id, answer: "Veg" }])).body.error, "notAsked");
  assert.deepEqual((await answers(e.host, e)).questions.map((q) => q.asked), [1, 1]);
  t.tick(2 * HOUR + 1);
  assert.equal((await put(a, tk.id, [{ q: food!.id, answer: "Veg" }])).body.error, "started");
});

test("a claimed seat is never asked, even once its booker has cancelled or passed on their own", async () => {
  for (const leave of ["cancel", "pass"]) {
    const e = await publish();
    const [size] = await ask(e, SIZE);
    const a = await join(), b = await join(), c = await join();
    const tk = (await book(a, e, [{ q: size!.id, answer: "L" }], 2)).body as Ticket;
    const share = async () => (await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.claimLink as string;
    const seat = (await as(b)("POST", "/me/claims", { link: await share() })).body as Ticket;
    if (leave === "cancel") assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200);
    else {
      const last = await as(c)("POST", "/me/claims", { link: await share() });
      assert.deepEqual([last.status, last.body.answers], [201, []]); // theirs whole, so theirs to answer
      assert.deepEqual(said((await as(c)("PUT", `/me/tickets/${last.body.id}/answers`, { answers: [{ q: size!.id, answer: "S" }] })).body.answers), ["S"]);
    }
    const now = await get(b, seat.id);
    assert.deepEqual([now.status, now.from, "answers" in now], ["confirmed", null, false], leave);
    assert.equal((await as(b)("PUT", `/me/tickets/${seat.id}/answers`, { answers: [] })).body.error, "notAsked");
  }
});

test("a ticket passed on whole loses its answers, and the new holder gives their own", async () => {
  const e = await publish();
  const [size] = await ask(e, SIZE);
  const a = await join(), b = await join();
  const tk = (await book(a, e, [{ q: size!.id, answer: "L" }])).body as Ticket;
  const link = (await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.claimLink;
  const mine = (await as(b)("POST", "/me/claims", { link })).body as Ticket;
  assert.deepEqual([mine.answers, (await stored(tk.id)).answers], [[], []]);
  assert.deepEqual(said((await as(b)("PUT", `/me/tickets/${mine.id}/answers`, { answers: [{ q: size!.id, answer: "S" }] })).body.answers), ["S"]);
});

test("a copy takes the questions unlocked, ticked for its own tickets; ones stopped stay behind", async () => {
  const e = await publish();
  const vip = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "VIP", pricePaise: 0, quantity: null })).body.id as string;
  const [food, , step] = await ask(e, { ...FOOD, tickets: [vip] }, SIZE, STEP);
  assert.equal((await book(await join(), e, [{ q: food!.id, answer: "Veg" }, { q: step!.id, answer: "yes" }], 1, vip)).status, 201);
  await ask(e, { ...FOOD, id: food!.id, tickets: [vip] }, SIZE); // the step-free one is stopped
  const c = (await as(e.host)("POST", `/events/${e.id}/copy`)).body;
  const tiers = (await as(e.host)("GET", `/events/${c.id}/tickets`)).body as { id: string; name: string }[];
  const mine = tiers.find((k) => k.name === "VIP")!.id;
  assert.notEqual(mine, vip);
  for (const qs of [c.questions, (await eventRow(c.id)).questions] as Question[][]) assert.deepEqual(qs.map((q) => [q.ask, q.tickets]), [[FOOD.ask, [mine]], [SIZE.ask, null]]);
  assert.deepEqual((await as(e.host)("GET", `/events/${c.id}`)).body.questions.map((q: { answered: boolean }) => q.answered), [false, false]);
  assert.equal((await patch(e.host, c.id, [{ ...c.questions[0], ask: "Food?" }])).status, 200);
});

// A draft that repeats weekly for `count` dates, with a General and a VIP ticket, asking FOOD of VIPs.
const repeating = async (count = 3) => {
  const e = await publish();
  const d = (await as(e.host)("POST", `/events/${e.id}/copy`)).body as { id: string };
  const form = new FormData();
  form.set("image", new File([(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer()) as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${d.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${e.host.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(e.host)("PATCH", `/events/${d.id}`, { startsAt: iso(5 * DAY), endsAt: iso(5 * DAY + HOUR) })).status, 200);
  const vip = (await as(e.host)("POST", `/events/${d.id}/tickets`, { name: "VIP", pricePaise: 0, quantity: null })).body.id as string;
  const [food] = await ask({ id: d.id, host: e.host }, { ...FOOD, tickets: [vip] });
  assert.equal((await as(e.host)("PUT", `/events/${d.id}/repeat`, { every: "week", count })).status, 200);
  return { host: e.host, d, vip, food: food!, seriesId: (await eventRow(d.id)).seriesId! };
};
// The same, published: its dates and each one's VIP ticket.
const series = async (count = 3) => {
  const { host, d, vip, food, seriesId } = await repeating(count);
  assert.equal((await as(host)("POST", `/events/${d.id}/publish`)).status, 200);
  const dates = await t.db.select().from(events).where(eq(events.seriesId, seriesId)).orderBy(events.seriesIndex);
  const vipOf = async (id: string) => ((await as(host)("GET", `/events/${id}/tickets`)).body as { id: string; name: string }[]).find((k) => k.name === "VIP")!.id;
  const vips = [vip, ...(await Promise.all(dates.slice(1).map((x) => vipOf(x.id))))];
  return { host, d, dates, vips, vip, food, seriesId };
};

test("a series: every date asks, ticked for its own tickets; editing the rest names the date that's answered, and changes none", async () => {
  const { host, d, dates, vips, vip, food } = await series();
  assert.equal(new Set(vips).size, 3);
  assert.deepEqual(dates.map((x) => x.questions.map((q) => [q.id, q.tickets])), vips.map((v) => [[food.id, [v]]]));

  const a = await join();
  assert.equal((await as(a)("POST", `/events/${dates[1]!.id}/book`, { ticketTypeId: vips[1], quantity: 1, answers: [{ q: food.id, answer: "Veg" }] })).status, 201);
  const f = { ...FOOD, id: food.id, tickets: [vip] };
  const no = await patch(host, d.id, [{ ...f, ask: "Food?" }], "/rest");
  assert.deepEqual([no.status, no.body.error, no.body.eventId], [409, "questionLocked", dates[1]!.id]);
  assert.match(no.body.message, /^\w{3}, \d+ \w+: Someone has answered/);
  assert.equal((await eventRow(d.id)).questions[0]!.ask, FOOD.ask);

  assert.equal((await patch(host, d.id, [{ ...f, must: false }, { ...SIZE, tickets: [vip] }], "/rest")).status, 200);
  const after = await Promise.all(dates.map((x) => eventRow(x.id)));
  assert.deepEqual(after.map((x) => x.questions.map((q) => [q.must, q.tickets])), vips.map((v) => [[false, [v]], [false, [v]]]));
  assert.equal(new Set(after.map((x) => x.questions[1]!.id)).size, 1); // one question, on every date
});

test("editing the rest: a date without the ticked ticket asks nobody, and one that never asked a stopped question doesn't get it", async () => {
  const { host, d, dates, vips, vip, food } = await series();
  assert.equal((await as(host)("PATCH", `/events/${dates[1]!.id}/tickets/${vips[1]}`, { name: "Front row" })).status, 200);
  const size = (await ask({ id: d.id, host }, { ...FOOD, id: food.id, tickets: [vip] }, SIZE))[1]!; // on the first date alone, then stopped
  assert.equal((await patch(host, d.id, [{ ...FOOD, id: food.id, tickets: [vip], must: false }, { ...SIZE, id: size.id, off: true }], "/rest")).status, 200);
  const after = await Promise.all(dates.map((x) => eventRow(x.id)));
  assert.deepEqual(after.map((x) => x.questions.map((q) => [q.id, q.tickets, !!q.off])), [[[food.id, [vip], false], [size.id, null, true]], [[food.id, [], false]], [[food.id, [vips[2]], false]]]);
  assert.deepEqual((await t.call("GET", `/public/events/${dates[1]!.slug}`)).body.questions, []);
});

test("a question reworded since it was read refuses the old sheet's answer: booking, paying and on the ticket", async () => {
  const free = await publish(), paid = await publish(50_000);
  const a = await join(), b = await join();
  const tk = (await book(b, free)).body as Ticket;
  for (const e of [free, paid]) {
    const [was] = await ask(e, { kind: "yesno", ask: "Are you eating with us?" });
    await ask(e, { kind: "yesno", id: was!.id, ask: "Are you skipping dinner?" });
    const old = [{ q: was!.id, ask: "Are you eating with us?", answer: "yes" }], now = [{ ...old[0]!, ask: "Are you skipping dinner?" }];
    const go = e === free ? [(x: Said) => as(b)("PUT", `/me/tickets/${tk.id}/answers`, { answers: x }), (x: Said) => book(a, e, x)] : [(x: Said) => order(a, e, x)];
    for (const send of go) {
      const r = await send(old);
      assert.deepEqual([r.status, r.body.error], [409, "answers"]);
      assert.ok((await send(now)).status < 300);
    }
  }
});

test("a failed or expired order's answers hold the words until they're swept, however late the money", async () => {
  const e = await publish(50_000);
  const [size] = await ask(e, SIZE);
  const reword = () => patch(e.host, e.id, [{ ...SIZE, id: size!.id, ask: "Shoe size" }]);
  const late: [P, { orderId: string; amountPaise: number }][] = [];
  for (const status of ["failed", "expired", "expired"] as const) {
    const u = await join();
    const o = (await order(u, e, [{ q: size!.id, answer: "L" }])).body;
    await t.db.update(payments).set({ status, createdAt: new Date(t.now() - 47 * HOUR) }).where(eq(payments.razorpayOrderId, o.orderId));
    late.push([u, o]);
  }
  await sweepNames(t.db, t.now());
  assert.equal((await reword()).body.error, "questionLocked");
  for (const [u, o] of late.slice(0, 2)) assert.deepEqual((await get(u, (await pay(u, o)).bookingId)).answers, [{ q: size!.id, ask: SIZE.ask, answer: "L" }]);
  // The last one is swept: the words are free once the bookings are gone too, and its money books without an answer.
  await sweepNames(t.db, t.now() + 2 * HOUR);
  await t.db.update(bookings).set({ answers: [] }).where(eq(bookings.eventId, e.id));
  assert.equal((await reword()).status, 200);
  const [u, o] = late[2]!;
  const r = await pay(u, o);
  assert.deepEqual([r.status, (await get(u, r.bookingId)).answers], ["paid", []]);
});

// Waits until `n` of this database's connections wait on a lock.
const waiting = async (n: number) => {
  for (let i = 0; i < 200; i++) {
    const [r] = (await t.db.execute(sql`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`)) as unknown as { n: number }[];
    if (r!.n >= n) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`${n} never waited`);
};

test("an edit that lands between the check and the open order taking new answers: read the questions again", async () => {
  const e = await publish(50_000);
  const [size] = await ask(e, SIZE);
  const a = await join();
  const o = (await order(a, e, [])).body;
  let again!: ReturnType<typeof order>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)).for("update");
    again = order(a, e, [{ q: size!.id, answer: "L" }]);
    await waiting(1); // checked, and waiting for the order
    await ask(e, { ...SIZE, id: size!.id, ask: "Shoe size" });
  });
  const r = await again;
  assert.deepEqual([r.status, r.body.error, (await ordered(o.orderId)).answers], [409, "answers", []]);
});

test("HQ's remove that deadlocks with money landing goes again", async () => {
  const e = await publish(50_000);
  const [size] = await ask(e, SIZE);
  const a = await join(), s = await join("Staff Person");
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.hosts, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const o = (await order(a, e, [])).body;
  const order1 = eq(payments.razorpayOrderId, o.orderId), event = eq(events.id, e.id);
  let removed!: ReturnType<typeof t.call>, settling!: Promise<unknown>;
  await t.db.transaction(async (tx) => {
    await tx.select().from(events).where(event).for("share");
    await tx.update(payments).set({ answers: [{ q: size!.id, ask: SIZE.ask, answer: "L" }] }).where(order1);
    removed = as(s)("POST", `/galaxy/events/${e.id}/questions/${size!.id}/remove`, { reason: "Asks too much" });
    await waiting(1); // past the orders, waiting for the event
    settling = t.db.transaction(async (tx) => {
      await tx.select().from(payments).where(order1).for("update");
      await waiting(1); // the remove has the event and waits for this order
      await new Promise((r) => setTimeout(r, 300)); // so its deadlock check runs first
      await tx.select().from(events).where(event).for("share");
    });
    await waiting(2);
  });
  await settling;
  assert.equal((await removed).status, 200);
  assert.deepEqual([(await ordered(o.orderId)).answers, (await eventRow(e.id)).questions], [[], []]);
});

test("answers go 30 days after the event, with a cancelled booking, an unpaid order and a deleted account", async () => {
  const e = await publish(0, HOUR), next = await publish(0, 20 * DAY), paid = await publish(50_000, 50 * DAY);
  const a = await join(), b = await join();
  const [q1] = await ask(e, SIZE), [q2] = await ask(next, SIZE), [q3] = await ask(paid, SIZE);
  const went = (await book(a, e, [{ q: q1!.id, answer: "L" }])).body as Ticket, off = (await book(a, next, [{ q: q2!.id, answer: "M" }])).body as Ticket, on = (await book(b, next, [{ q: q2!.id, answer: "S" }])).body as Ticket;
  const o = (await order(a, paid, [{ q: q3!.id, answer: "XL" }])).body, left = (await order(b, paid, [{ q: q3!.id, answer: "XS" }])).body;
  const now = async () => [said((await stored(went.id)).answers), said((await stored(off.id)).answers), said((await stored(on.id)).answers), said((await ordered(o.orderId)).answers)];
  assert.equal((await as(a)("POST", `/me/tickets/${off.id}/cancel`)).status, 200);
  await sweepNames(t.db, t.now());
  assert.deepEqual(await now(), [["L"], [], ["S"], ["XL"]]);
  await sweepNames(t.db, t.now() + 3 * DAY);
  assert.deepEqual(await now(), [["L"], [], ["S"], []]);
  await sweepNames(t.db, t.now() + 30 * DAY);
  assert.deepEqual((await now())[0], ["L"]);
  await sweepNames(t.db, t.now() + 30 * DAY + 4 * HOUR);
  assert.deepEqual(await now(), [[], [], ["S"], []]);
  await t.db.update(payments).set({ answers: [{ q: q3!.id, ask: SIZE.ask, answer: "XS" }] }).where(eq(payments.razorpayOrderId, left.orderId));
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1) } as never).where(eq(users.id, b.me.id));
  await runDeletions(t.db, async () => {}, t.now());
  assert.deepEqual((await stored(on.id)).answers, []);
  await sweepNames(t.db, t.now());
  assert.deepEqual((await ordered(left.orderId)).answers, []);
});

test("HQ removes a question with its answers, on bookings and orders; it needs Events and a reason, and is logged", async () => {
  const e = await publish(50_000);
  const [food, size] = await ask(e, FOOD, SIZE);
  const a = await join(), b = await join(), s = await join("Staff Person");
  const both = [{ q: food!.id, answer: "Veg" }, { q: size!.id, answer: "L" }];
  const { bookingId } = await pay(a, (await order(a, e, both)).body);
  const open = (await order(b, e, both)).body;
  const remove = (u: P, q: string, body: object = { reason: "Asks too much" }) => as(u)("POST", `/galaxy/events/${e.id}/questions/${q}/remove`, body);
  assert.notEqual((await remove(s, size!.id)).status, 200);
  assert.notEqual((await remove(e.host, size!.id)).status, 200);
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.hosts, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.deepEqual((await as(s)("GET", `/galaxy/events/${e.id}`)).body.questions.map((q: Question) => q.ask), [FOOD.ask, SIZE.ask]);
  assert.equal((await remove(s, size!.id, {})).status, 400);
  const r = await remove(s, size!.id);
  assert.deepEqual([r.status, r.body.questions.map((q: Question) => q.id)], [200, [food!.id]]);
  assert.deepEqual([said((await stored(bookingId)).answers), said((await ordered(open.orderId)).answers)], [["Veg"], ["Veg"]]);
  assert.equal((await remove(s, size!.id)).status, 404);
  const log = await t.db.select().from(auditLog).where(and(eq(auditLog.action, "events.question"), eq(auditLog.targetHost, e.hostId)));
  assert.deepEqual(log.map((l) => [l.actorId, l.targetHost, l.reason, l.data]), [[s.me.id, e.hostId, "Asks too much", { eventId: e.id, ask: SIZE.ask, dates: 1 }]]);
  // The open order still books, with what's left.
  assert.deepEqual(said((await get(b, (await pay(b, open)).bookingId)).answers!), ["Veg"]);
});

const hq = async () => {
  const s = await join("Staff Person");
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.hosts, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return { remove: (id: string, q: string) => as(s)("POST", `/galaxy/events/${id}/questions/${q}/remove`, { reason: "Asks too much" }), series: async (id: string) => (await as(s)("GET", `/galaxy/events/${id}`)).body.event.series };
};
const logged = async (hostId: string) => (await t.db.select().from(auditLog).where(and(eq(auditLog.action, "events.question"), eq(auditLog.targetHost, hostId)))).map((l) => l.data);

test("HQ's remove covers every date of a series, past and cancelled ones too, and nothing outside it", async () => {
  const { host, d, dates, vips, food, seriesId } = await series(4);
  // The size is asked on the last two dates only.
  const [, size] = (await patch(host, dates[2]!.id, [{ ...FOOD, id: food.id, tickets: [vips[2]] }, SIZE], "/rest")).body[0].questions as Question[];
  const copy = (await as(host)("POST", `/events/${d.id}/copy`)).body as { id: string };
  await t.db.update(ticketTypes).set({ pricePaise: 50_000 }).where(eq(ticketTypes.id, vips[3]!));
  const veg = { q: food.id, answer: "Veg" }, large = { q: size!.id, answer: "L" };
  const took: string[] = [];
  for (const i of [0, 1, 2]) {
    const r = await as(await join())("POST", `/events/${dates[i]!.id}/book`, { ticketTypeId: vips[i], quantity: 1, answers: i === 2 ? [veg, large] : [veg] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    took.push(r.body.id);
  }
  const buyer = await join();
  const o = (await as(buyer)("POST", `/events/${dates[3]!.id}/pay`, { ticketTypeId: vips[3], quantity: 1, answers: [veg, large] })).body;
  await t.db.update(events).set({ startsAt: new Date(t.now() - 5 * HOUR), endsAt: new Date(t.now() - 4 * HOUR) }).where(eq(events.id, d.id));
  assert.equal((await as(host)("POST", `/events/${dates[1]!.id}/cancel`, { reason: "Rain" })).status, 200);

  const staff = await hq();
  assert.deepEqual([(await staff.series(dates[2]!.id)).index, await staff.series(copy.id)], [2, null]);
  const asks = async () => Promise.all([...dates.map((x) => x.id), copy.id].map(async (id) => (await eventRow(id)).questions.map((q) => q.id)));
  const kept = async () => [...(await Promise.all(took.map(async (id) => said((await stored(id)).answers)))), said((await ordered(o.orderId)).answers)];
  assert.deepEqual(await asks(), [[food.id], [food.id], [food.id, size!.id], [food.id, size!.id], [food.id]]);

  // From a date that doesn't ask it: nothing goes, on any date.
  assert.equal((await staff.remove(d.id, size!.id)).status, 404);
  assert.deepEqual(await kept(), [["Veg"], ["Veg"], ["Veg", "L"], ["Veg", "L"]]);
  const one = await staff.remove(dates[3]!.id, size!.id);
  assert.deepEqual([one.status, one.body.questions.map((q: Question) => q.id)], [200, [food.id]]);
  assert.deepEqual(await kept(), [["Veg"], ["Veg"], ["Veg"], ["Veg"]]);

  const all = await staff.remove(dates[2]!.id, food.id);
  assert.deepEqual([all.status, all.body.questions], [200, []]);
  assert.deepEqual([await asks(), await kept()], [[[], [], [], [], [food.id]], [[], [], [], []]]);
  const hostId = (await eventRow(d.id)).hostId;
  assert.deepEqual(await logged(hostId), [{ eventId: dates[3]!.id, ask: SIZE.ask, dates: 2, seriesId }, { eventId: dates[2]!.id, ask: FOOD.ask, dates: 4, seriesId }]);
  assert.equal((await pay(buyer, o)).status, "paid"); // the open order still books
});

// Starts each in turn while the series' row is held, so they queue on it in that order; `then` runs with all of them waiting.
const queued = async (seriesId: string, goes: (() => ReturnType<typeof t.call>)[], then?: () => Promise<unknown>) => {
  const going: ReturnType<typeof t.call>[] = [];
  await t.db.transaction(async (tx) => {
    await tx.select().from(eventSeries).where(eq(eventSeries.id, seriesId)).for("no key update");
    for (const [i, go] of goes.entries()) {
      going.push(go());
      await waiting(i + 1);
    }
    await then?.();
  });
  return (await Promise.all(going)).map((r) => r.status);
};

test("dates added, or published from a draft, while HQ removes a question don't keep it, whichever goes first", async () => {
  const staff = await hq();
  for (const what of ["more", "publish"]) {
    for (const first of [true, false]) {
      const { host, d, food, seriesId } = await (what === "more" ? series() : repeating());
      if (what === "more") await t.db.update(eventSeries).set({ count: 5 }).where(eq(eventSeries.id, seriesId)); // two more to add
      const make = () => as(host)("POST", what === "more" ? `/series/${seriesId}/more` : `/events/${d.id}/publish`), remove = () => staff.remove(d.id, food.id);
      const made = what === "more" ? 201 : 200;
      assert.deepEqual(await queued(seriesId, first ? [make, remove] : [remove, make]), first ? [made, 200] : [200, made]);
      const now = await t.db.select().from(events).where(eq(events.seriesId, seriesId));
      const [before, after] = what === "more" ? [3, 5] : [1, 3];
      assert.deepEqual(now.map((x) => x.questions), Array(after).fill([]));
      assert.deepEqual(await logged(now[0]!.hostId), [{ eventId: d.id, ask: FOOD.ask, dates: first ? after : before, seriesId }]);
    }
  }
});

test("a host's edit of the opened date while HQ's remove waits: the question goes from every date, logged in the words it had", async () => {
  const staff = await hq();
  for (const edit of [[], [{ ...FOOD, ask: "Food?" }]]) {
    const { host, d, food, seriesId } = await series();
    const edited = async () => assert.equal((await patch(host, d.id, edit.map((q) => ({ ...q, id: food.id })))).status, 200);
    assert.deepEqual(await queued(seriesId, [() => staff.remove(d.id, food.id)], edited), [200]);
    const now = await t.db.select().from(events).where(eq(events.seriesId, seriesId));
    assert.deepEqual(now.map((x) => x.questions), [[], [], []]);
    assert.deepEqual(await logged(now[0]!.hostId), [{ eventId: d.id, ask: edit[0]?.ask ?? FOOD.ask, dates: edit.length ? 3 : 2, seriesId }]);
  }
});

test("an order made on another date while HQ's remove waits, and paid as it holds the dates: it goes again, and the money books", async () => {
  const { d, dates, vips, food, seriesId } = await series();
  await t.db.update(ticketTypes).set({ pricePaise: 50_000 }).where(eq(ticketTypes.id, vips[2]!));
  const staff = await hq(), a = await join();
  const other = eq(events.id, dates[2]!.id);
  let release!: () => void;
  const done = new Promise<void>((r) => (release = r)); // the first transaction has let go
  let removed!: ReturnType<typeof t.call>, settling!: Promise<unknown>, o!: { orderId: string; amountPaise: number };
  await t.db.transaction(async (tx) => {
    await tx.select().from(events).where(other).for("share");
    removed = staff.remove(d.id, food.id);
    await waiting(1); // past the orders, holding the first dates and waiting for the last
    const r = await as(a)("POST", `/events/${dates[2]!.id}/pay`, { ticketTypeId: vips[2], quantity: 1, answers: [{ q: food.id, answer: "Veg" }] });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    o = r.body;
    await new Promise<void>((holding, no) => {
      settling = t.db.transaction(async (tx) => {
        await tx.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)).for("update"); // as money landing does
        holding();
        await done;
        await waiting(1); // the remove holds every date and waits for this order
        await new Promise((r) => setTimeout(r, 300)); // so its deadlock check runs first
        await tx.select().from(events).where(other).for("share");
      });
      settling.catch(no);
    });
  }).finally(() => release());
  await settling;
  assert.equal((await removed).status, 200);
  assert.deepEqual([(await ordered(o.orderId)).answers, await logged(dates[0]!.hostId)], [[], [{ eventId: d.id, ask: FOOD.ask, dates: 3, seriesId }]]);
  const paid = await pay(a, o);
  assert.deepEqual([paid.status, (await get(a, paid.bookingId)).answers], ["paid", []]);
});
