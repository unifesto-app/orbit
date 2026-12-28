import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { type EventAnswers, type Question, type Ticket } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { auditLog, bookings, events, payments, staffGrants, teamRoles, users } from "./db/schema.ts";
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

type Said = { q: string; answer: string }[];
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
  assert.equal((await book(b, free, [{ q: q!.id, answer: "Chicken" }])).status, 201);
  assert.deepEqual((await answers(free.host, free)).questions, [
    { id: q!.id, ask: FOOD.ask, off: false, asked: 2, answered: 1, kind: "choice", counts: [{ answer: "Veg", n: 0 }, { answer: "Chicken", n: 1 }] },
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
  for (const u of [crew, desk, other.host, a]) assert.equal((await as(u)("GET", `/events/${e.id}/answers`)).status, 404);
  assert.equal((await as(crew)("GET", `/hosts/${e.hostId}/events/${e.id}/guests`)).status, 200); // they do work its door
  assert.equal((await patch(crew, e.id, [])).status, 404);
  assert.equal((await patch(lead, e.id, [{ ...SIZE, id: size!.id, must: true }])).status, 200);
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
  assert.deepEqual([mine.answers, said((await get(a, tk.id)).answers!)], [[], ["L", "Chicken"]]);
  assert.equal((await put(b, mine.id, [{ q: food!.id, answer: "Veg" }])).body.error, "notAsked");
  assert.deepEqual((await answers(e.host, e)).questions.map((q) => q.asked), [1, 1]);
  t.tick(2 * HOUR + 1);
  assert.equal((await put(a, tk.id, [{ q: food!.id, answer: "Veg" }])).body.error, "started");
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

test("a series: every date asks, ticked for its own tickets; editing the rest names the date that's answered, and changes none", async () => {
  const e = await publish();
  const d = (await as(e.host)("POST", `/events/${e.id}/copy`)).body as { id: string };
  const form = new FormData();
  form.set("image", new File([(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer()) as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${d.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${e.host.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(e.host)("PATCH", `/events/${d.id}`, { startsAt: iso(5 * DAY), endsAt: iso(5 * DAY + HOUR) })).status, 200);
  const vip = (await as(e.host)("POST", `/events/${d.id}/tickets`, { name: "VIP", pricePaise: 0, quantity: null })).body.id as string;
  const [food] = await ask({ id: d.id, host: e.host }, { ...FOOD, tickets: [vip] });
  assert.equal((await as(e.host)("PUT", `/events/${d.id}/repeat`, { every: "week", count: 3 })).status, 200);
  assert.equal((await as(e.host)("POST", `/events/${d.id}/publish`)).status, 200);
  const dates = await t.db.select().from(events).where(eq(events.seriesId, (await eventRow(d.id)).seriesId!)).orderBy(events.seriesIndex);
  const vipOf = async (id: string) => ((await as(e.host)("GET", `/events/${id}/tickets`)).body as { id: string; name: string }[]).find((k) => k.name === "VIP")!.id;
  const vips = [vip, await vipOf(dates[1]!.id), await vipOf(dates[2]!.id)];
  assert.equal(new Set(vips).size, 3);
  assert.deepEqual(dates.map((x) => x.questions.map((q) => [q.id, q.tickets])), vips.map((v) => [[food!.id, [v]]]));

  const a = await join();
  assert.equal((await as(a)("POST", `/events/${dates[1]!.id}/book`, { ticketTypeId: vips[1], quantity: 1, answers: [{ q: food!.id, answer: "Veg" }] })).status, 201);
  const f = { ...FOOD, id: food!.id, tickets: [vip] };
  const no = await patch(e.host, d.id, [{ ...f, ask: "Food?" }], "/rest");
  assert.deepEqual([no.status, no.body.error, no.body.eventId], [409, "questionLocked", dates[1]!.id]);
  assert.match(no.body.message, /^\w{3}, \d+ \w+: Someone has answered/);
  assert.equal((await eventRow(d.id)).questions[0]!.ask, FOOD.ask);

  assert.equal((await patch(e.host, d.id, [{ ...f, must: false }, { ...SIZE, tickets: [vip] }], "/rest")).status, 200);
  const after = await Promise.all(dates.map((x) => eventRow(x.id)));
  assert.deepEqual(after.map((x) => x.questions.map((q) => [q.must, q.tickets])), vips.map((v) => [[false, [v]], [false, [v]]]));
  assert.equal(new Set(after.map((x) => x.questions[1]!.id)).size, 1); // one question, on every date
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
  const log = await t.db.select().from(auditLog).where(eq(auditLog.action, "events.question"));
  assert.deepEqual(log.map((l) => [l.actorId, l.targetHost, l.reason, l.data]), [[s.me.id, e.hostId, "Asks too much", { eventId: e.id, ask: SIZE.ask }]]);
  // The open order still books, with what's left.
  assert.deepEqual(said((await get(b, (await pay(b, open)).bookingId)).answers!), ["Veg"]);
});
