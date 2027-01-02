import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { test } from "node:test";
import type { DoorPage, Me, MyTickets, PayOrder, Verified } from "@orbit/contract";
import { book, check, order, readDoor, type Want } from "./app/(flow)/door/[link]/ask.ts";
import { type Did, DOWN, GAP, GONE, goSays, keepAfter, keepOrder, keptOrder, mayHaveRead, noRefund, type On, onOf, openKept, pacer, payNow, PRICE_CHANGED, refused, shownOf, shutOf, standing, TIMES, type View, viewOf, waitOf } from "./app/(flow)/door/[link]/door.ts";
import { ALREADY, CONFIRMING, FAILED_LATE, PAY_OPEN, refunded, UNREACHED } from "./app/(new)/_book/next.ts";
import { cameFrom } from "./app/site.ts";

// The Door's QR page (EVENT15): looking never takes the QR, checkout opens only on the total shown, and while money may
// still land there's no Pay.

const LINK = "Ab3_-xAb3_-xAb3_-xAb3_-xAb3_-xAb";
const E = "e0000000-0000-4000-8000-000000000001", T = "e0000000-0000-4000-8000-000000000002", B = "e0000000-0000-4000-8000-000000000003";
const NOW = Date.parse("2026-12-11T15:00:00Z");
const page = (p: Partial<DoorPage> = {}): DoorPage => ({
  state: "open", event: { id: E, title: "Open Mic Night", startsAt: "2026-12-11T14:30:00Z", endsAt: "2026-12-11T17:00:00Z" } as DoorPage["event"],
  ticketType: { id: T, name: "General" }, quantity: 2, breakdown: { pricePaise: 59800, feePaise: 2990, feeIncluded: false, amountPaise: 62790 }, questions: [], minAge: null, askNames: false, ...p,
});
const me = { id: "me", name: "Neha", email: "n@example.com", phone: null, dob: "2008-01-01" } as Me; // 18
const ticket = (id: string, type = T, link: string | null = "L") => ({ id, status: "confirmed", link, event: { id: E }, ticketType: { id: type, name: "General" } });
const mine = (...past: object[]) => ({ upcoming: [], past }) as unknown as MyTickets;
const ok = <T,>(data: T) => ({ ok: true as const, data });
const err = (error: string, status = 409, more = {}) => ({ ok: false as const, status, error: { error, message: `It's ${error}`, ...more } });
const v = (s: Verified["status"], bookingId: string | null = null, reason?: string) => ok<Verified>({ status: s, bookingId, reason });
const o: PayOrder = { orderId: "order_A", amountPaise: 62790, keyId: "k", already: false, breakdown: page().breakdown! };
const want: Want = { link: LINK, eventId: E, ticketTypeId: T, quantity: 2, answers: [] };

/** An API answering from a table, null for anyone signed out; `asked` keeps what was sent. */
function api(answers: Record<string, unknown>) {
  const asked: [string, unknown][] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    asked.push([`${method} ${path}`, body]);
    const a = answers[`${method} ${path}`];
    return (a === undefined ? err("server", 500) : a) as never;
  };
  return { call: call as Parameters<typeof readDoor>[0], asked, did: () => asked.map(([k]) => k) };
}
const signed = { "GET /me": ok(me), "GET /me/tickets": ok(mine()) };

test("each state, signed in and out, and what it says", () => {
  const see = (p: Partial<DoorPage>, who: Me | null, t = mine()) => {
    const view = viewOf(page(p), who, t, NOW);
    const s = shutOf(view);
    return [view.screen, s?.title, s?.line, s?.go?.[0]];
  };
  for (const who of [me, null]) assert.deepEqual(see({}, who), ["open", undefined, undefined, undefined]);
  assert.deepEqual(see({ breakdown: null }, me)[0], "open");
  assert.deepEqual(see({ state: "used" }, me), ["used", "This QR has been used", "Ask at the door for a new one.", undefined]);
  assert.deepEqual(see({ state: "used" }, null), ["used", "This QR has been used", "Ask at the door for a new one. If that was you, sign in to carry on.", "Sign in"]);
  assert.deepEqual(see({ state: "ended" }, null), ["ended", "This QR has run out", "Ask at the door for a new one.", undefined]);
  assert.deepEqual(see({ state: "ended" }, me), ["ended", "This QR has run out", "Ask at the door for a new one. If you’ve paid, your ticket or your money back is on its way.", "Your account"]);
  assert.deepEqual(see({ minAge: 21 }, me), ["young", "This event is for people 21 and over.", undefined, undefined]);
  assert.equal(see({ minAge: 21 }, null)[0], "open"); // not known till they sign in
  assert.equal(see({ minAge: 18 }, me)[0], "open");
  // Theirs already: this type, or any on an event with an age. The door outlasts the event, so past tickets count.
  assert.deepEqual(see({}, me, mine(ticket("x"))), ["held", "You already have a General ticket", "One booking for each ticket type.", "See your ticket"]);
  assert.equal(see({}, me, mine(ticket("x", "other")))[0], "open");
  assert.equal(see({ minAge: 18 }, me, mine(ticket("x", "other")))[0], "held");
  assert.equal(viewOf(page({ state: "paid", bookingId: B }), me, mine(ticket(B)), NOW).ticket, "L");
  assert.equal(see({ state: "paid", bookingId: B }, me, mine(ticket(B, T, null)))[1], "That ticket has been cancelled");
  assert.deepEqual([GONE.title, GONE.line, DOWN.go![0]], ["This QR doesn’t work", "Ask at the door for a new one.", "Try again"]);
});

test("the button's words, and the refund line before and after the start", () => {
  assert.deepEqual([goSays(false, false), goSays(false, true), goSays(true, false), goSays(true, true)], ["Sign in to pay", "Pay", "Sign in to get your ticket", "Get ticket"]);
  assert.equal(viewOf(page(), null, null, NOW).started, true);
  assert.equal(viewOf(page(), null, null, Date.parse(page().event.startsAt)).started, true);
  assert.equal(viewOf(page(), null, null, Date.parse(page().event.startsAt) - 1).started, false);
  assert.equal(noRefund(true), "The event has started, so this can’t be refunded.");
  assert.equal(noRefund(false), "Once you’re in, this can’t be refunded.");
});

test("reading the page only reads, and a session the API refuses is read as nobody", async () => {
  const plain: string[] = [];
  const nobody = (async (path: string, body: { link: string }) => (plain.push(`${path} ${body.link}`), ok(page()))) as Parameters<typeof readDoor>[1];
  const a = api({ ...signed, "POST /public/door": ok(page()) });
  assert.equal(((await readDoor(a.call, nobody, LINK, NOW)) as View).me!.id, "me");
  assert.deepEqual([a.did(), plain], [["GET /me", "POST /public/door", "GET /me/tickets"], []]);
  // tell() answers null for the 401 of a session that's over: one of them, or all
  for (const out of [{ "GET /me": null, "POST /public/door": null, "GET /me/tickets": null }, { ...signed, "POST /public/door": null }, { ...signed, "GET /me": null, "POST /public/door": ok(page()) }]) {
    plain.length = 0;
    const view = (await readDoor(api(out).call, nobody, LINK, NOW)) as View;
    assert.deepEqual([view.me, view.screen, plain], [null, "open", [`/public/door ${LINK}`]]);
  }
  assert.equal(await readDoor(api({ ...signed, "POST /public/door": err("notFound", 404) }).call, nobody, LINK, NOW), "gone");
  assert.equal(await readDoor(api({ ...signed, "GET /me": err("offline", 0), "POST /public/door": ok(page()) }).call, nobody, LINK, NOW), null); // who they are isn't known
  assert.equal(await readDoor(api({ ...signed, "POST /public/door": err("server", 500) }).call, nobody, LINK, NOW), null);
  assert.equal(await readDoor(api({ ...signed, "GET /me/tickets": err("server", 500), "POST /public/door": ok(page({ state: "paid", bookingId: B })) }).call, nobody, LINK, NOW), null);
  const none = api({});
  for (const bad of ["", "x", `${LINK}/`, `${LINK}x`]) assert.equal(await readDoor(none.call, nobody, bad, NOW), "gone");
  assert.deepEqual(none.asked, []);
});

test("Pay sends the QR and the answers, [] too, only as the person the page is for", async () => {
  const a = api({ ...signed, [`POST /events/${E}/pay`]: ok(o) });
  assert.deepEqual(await order(a.call, "me", want), { order: o });
  assert.deepEqual(a.asked, [["GET /me", undefined], [`POST /events/${E}/pay`, { ticketTypeId: T, quantity: 2, names: undefined, answers: [], door: LINK }]]);
  for (const [who, did] of [[ok({ ...me, id: "else" }), { other: true }], [null, { out: true }], [err("offline", 0), { say: UNREACHED }]] as const) {
    const b = api({ "GET /me": who });
    assert.deepEqual(await order(b.call, "me", want), did);
    assert.deepEqual(await book(b.call, "me", want), did);
    assert.deepEqual(b.did(), ["GET /me", "GET /me"]);
  }
  const none = api({});
  for (const bad of [{ link: "x" }, { eventId: "../x" }, { quantity: 99 }]) assert.ok("say" in (await order(none.call, "me", { ...want, ...bad })));
  assert.deepEqual(none.asked, []);
});

test("an order open already comes back only with nothing taken on it and nobody paying it", async () => {
  const open = { ...o, already: true };
  const on = { orderId: "order_A", amountPaise: 62790, paid: false };
  const at = (s: unknown) => order(api({ ...signed, [`POST /events/${E}/pay`]: ok(open), "GET /payments/order_A": s, [`GET /me/tickets/${B}`]: ok({ link: "L" }) }).call, "me", want);
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(await at(v(s)), { order: open });
  assert.deepEqual(await at(v("pending")), { wait: ALREADY, ...on });
  for (const s of [err("tooMany", 429), err("paymentsDown", 502), err("offline", 0)]) assert.deepEqual(await at(s), { wait: UNREACHED, ...on });
  assert.deepEqual(await at(v("confirming")), { wait: CONFIRMING, ...on, paid: true });
  assert.deepEqual(await at(v("paid", B)), { go: "L" });
  assert.deepEqual(await at(v("refunded", null, "doorLate")), { say: refunded("doorLate", 62790), off: true });
});

test("checkout opens only on the total shown, for the same person, still on the page", async () => {
  const pay = async (d: Partial<Parameters<typeof payNow>[0]> = {}) => {
    let opened = 0;
    const r = await payNow({ order: async () => ({ order: o }), still: async () => null, here: () => true, shown: 62790, open: () => (opened++, null), ...d });
    return [r, opened];
  };
  assert.deepEqual(await pay(), ["open", 1]);
  for (const shown of [62789, 62791, 0]) assert.deepEqual(await pay({ shown }), [{ say: PRICE_CHANGED, reread: true }, 0]);
  assert.deepEqual(await pay({ still: async () => ({ other: true }) }), [{ other: true }, 0]);
  assert.deepEqual(await pay({ still: async () => ({ say: UNREACHED }) }), [{ say: UNREACHED }, 0]);
  assert.deepEqual(await pay({ order: async () => ({ wait: ALREADY, orderId: "order_A", paid: false }) }), [{ wait: ALREADY, orderId: "order_A", paid: false }, 0]);
  assert.deepEqual(await pay({ here: () => false }), ["left", 0]);
  let looks = 0;
  assert.deepEqual(await pay({ here: () => ++looks < 2 }), ["left", 0]); // left while who they are was asked
});

// Every code /pay and /book can answer (api/src/door.ts, bookings.ts seatCheck, payments/routes.ts).
test("each refusal: the page again, no Pay any more, or Pay still there", async () => {
  const kind = (r: Did) => ("wait" in r ? "wait" : "reread" in r ? "reread" : "off" in r ? "off" : "say" in r ? "say" : "?");
  const codes: Record<string, [string, number][]> = {
    reread: [["doorUsed", 409], ["doorEnded", 409], ["doorChanged", 409], ["notFound", 404], ["tooYoung", 403], ["booked", 409], ["answers", 409], ["free", 400], ["paidLater", 409]],
    off: [["fewLeft", 409], ["cancelled", 409], ["ended", 409], ["closed", 409], ["notOpen", 409], ["tooMany", 409], ["teamSize", 409], ["teamName", 409], ["runsIt", 409], ["onTeam", 409]],
    say: [["changed", 409], ["tooMany", 429], ["paymentsDown", 502], ["paymentsOff", 503], ["notAllowed", 400], ["invalid", 400], ["server", 500], ["offline", 0]],
  };
  for (const [to, all] of Object.entries(codes))
    for (const [code, status] of all) {
      assert.equal(kind(refused(status, err(code).error)), to, code);
      const a = api({ ...signed, [`POST /events/${E}/pay`]: err(code, status), [`POST /events/${E}/book`]: err(code, status) });
      assert.equal(kind(await order(a.call, "me", want)), to, code);
      assert.equal(kind(await book(a.call, "me", want)), to, code);
    }
  assert.deepEqual(refused(409, err("fewLeft").error), { say: "It’s fewLeft", off: true }); // the API's words, curled
  for (const code of ["free", "paidLater"]) assert.deepEqual(refused(409, err(code).error), { say: PRICE_CHANGED, reread: true });
  // Another order of theirs that may still be paid: followed, never paid beside
  assert.deepEqual(refused(409, err("payOpen", 409, { orderId: "order_B" }).error), { wait: PAY_OPEN, orderId: "order_B", paid: false });
  const gone = api({ ...signed, [`POST /events/${E}/pay`]: null, [`POST /events/${E}/book`]: ok({ link: "L" }) });
  assert.deepEqual(await order(gone.call, "me", want), { out: true });
  assert.deepEqual(await book(gone.call, "me", want), { go: "L" });
});

test("an order whose money may still land is a wait, and only the person who paid is told of it", async () => {
  const on = (paid: boolean): On => ({ orderId: "order_A", amountPaise: 62790, paid });
  const waits = (r: object | null) => r !== null && "wait" in r;
  // Checkout closed: their UPI app, a status that can't be read, or money on its way
  for (const r of [v("pending"), err("paymentsDown", 502), err("tooMany", 429), v("confirming"), v("paid")]) assert.ok(waits(standing(r, on(false))), JSON.stringify(r));
  assert.deepEqual(standing(null, on(false)), { out: true });
  for (const s of ["created", "expired", "failed"] as const) assert.ok("say" in standing(v(s), on(false)) && !("off" in standing(v(s), on(false))));
  // Razorpay said paid: only a payment that failed, or a signature that doesn't match, brings Pay back
  for (const r of [v("created"), v("pending"), v("confirming"), v("paid"), err("server", 500), err("tooMany", 429)]) assert.deepEqual(standing(r, on(true)), { wait: CONFIRMING, ...on(true) });
  assert.deepEqual(standing(v("failed"), on(true)), { say: FAILED_LATE });
  assert.deepEqual(standing(err("badSignature", 400), on(true)), { say: "It's badSignature" });
  const out = standing(null, on(true));
  assert.ok("out" in out && waits(out));
  for (const paid of [true, false]) assert.deepEqual(standing(v("refundPending", null, "fewLeft"), on(paid)), { say: refunded("fewLeft", 62790), off: true });

  const a = api({ "GET /me": ok(me), "GET /payments/order_A": v("paid", B), [`GET /me/tickets/${B}`]: err("server", 500), "POST /payments/order_A/verify": v("paid", B) });
  assert.deepEqual(await check(a.call, "me", on(false)), { wait: CONFIRMING, ...on(true) }); // booked, its link not read yet
  assert.deepEqual(await check(a.call, "me", on(true), { paymentId: "pay_1", signature: "a".repeat(64) }), { wait: CONFIRMING, ...on(true) });
  assert.deepEqual(a.did().filter((x) => x.startsWith("POST")), ["POST /payments/order_A/verify"]);
  const b = api({ "GET /me": ok(me), "GET /payments/order_A": v("paid", B), [`GET /me/tickets/${B}`]: ok({ link: null }) });
  assert.deepEqual(await check(b.call, "me", on(true)), { say: "That ticket has been cancelled.", off: true });
  const c = api({ "GET /me": ok(me), "GET /payments/order_A": v("paid", B), [`GET /me/tickets/${B}`]: null });
  assert.ok("out" in (await check(c.call, "me", on(true))));
  // Someone else here, nobody, or not known: nothing's asked about the order
  for (const [who, paid, did] of [[ok({ ...me, id: "else" }), true, { other: true }], [null, false, { out: true }], [err("offline", 0), true, { wait: CONFIRMING, ...on(true) }]] as const) {
    const d = api({ "GET /me": who });
    assert.deepEqual(await check(d.call, "me", on(paid)), did);
    assert.deepEqual(d.did(), ["GET /me"]);
  }
  assert.ok("wait" in (await check(api({ "GET /me": err("offline", 0) }).call, "me", on(false))));
});

// The page's own calls, on a clock that waiting moves on: what's paced is every read, whichever tap or timer caused it.
test("reads that take turns, one answered before the next, never reach 10 in a minute; two at once wait in line", async () => {
  let now = 0;
  const pace = pacer(() => now, async (ms) => void (now += ms));
  const reads: number[] = [];
  const read = async (slow: number) => {
    await pace.turn();
    now += slow; // the status is read at the end of the call, the worst case for the next one
    reads.push(now);
    pace.read();
  };
  // Pay on an order already open, closed at once, then Check again as fast as it's answered; slow and quick calls in turn
  const did: Did[] = [{ order: { ...o, already: true } }, { wait: ALREADY, orderId: "order_A", paid: false }, { go: "L" }, { say: UNREACHED }];
  assert.deepEqual(did.map(mayHaveRead), [true, true, true, true]);
  assert.equal(mayHaveRead({ order: o }), false); // new: nothing to read yet
  for (let i = 0; i < 200; i++) await read([3_000, 0, 50, 900][i % 4]!);
  for (const at of reads) assert.ok(reads.filter((r) => r >= at && r < at + 60_000).length < 10);
  assert.ok(reads.length / (now / 60_000) > 6); // paced, not stopped
  // Two at once (checkout closing as a check waits) take turns
  now = 1e6;
  const waits: number[] = [];
  const two = pacer(() => now, async (ms) => void waits.push(ms));
  await Promise.all([two.turn(), two.turn(), two.turn()]);
  assert.deepEqual(waits, [GAP, 2 * GAP]);
  // Whoever has to wait is told; whoever goes at once isn't
  let held = 0;
  const p = pacer(() => now, async () => {});
  await p.turn(() => held++);
  assert.equal(held, 0);
  await p.turn(() => held++);
  assert.equal(held, 1);
});

test("a wait says the newest answer's words, whatever it said before", async () => {
  const on = { text: UNREACHED, orderId: "order_A", amountPaise: 62_790, paid: false };
  const r = { wait: ALREADY, ...on }; // as check gives it back
  assert.deepEqual(waitOf(r), { text: ALREADY, orderId: "order_A", amountPaise: 62_790, paid: false });
});

test("a QR that's run out follows an order kept here first, and only for someone signed in", () => {
  assert.equal(shownOf("ended", true, null), null);
  assert.equal(shownOf("ended", true, true), "open");
  assert.equal(shownOf("ended", true, false), "ended");
  assert.equal(shownOf("ended", false, null), "ended");
  assert.equal(shownOf("used", true, true), "used");
  assert.equal(shownOf("open", true, null), "open");
});

test("by itself it checks 8 seconds after the last answer, only while it's looked at, 30 times", () => {
  let now = 0;
  const pace = pacer(() => now);
  assert.equal(pace.due(0, true), true); // nothing read yet
  pace.read();
  for (const [at, due] of [[7_999, false], [8_000, true]] as const) assert.equal(((now = at), pace.due(0, true)), due);
  assert.equal(pace.due(0, false), false);
  assert.equal(pace.due(TIMES, true), false);
});

test("the order is kept from the moment checkout opens until it's settled, for that person and link only", () => {
  const kept = new Map<string, string>();
  const real = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, x: string) => kept.set(k, x), removeItem: (k: string) => kept.delete(k) } });
  try {
    const at = () => keptOrder("me", LINK), on = onOf(o, false), paid = onOf(o, true);
    assert.equal(at(), null);
    // Opening: there before checkout is on screen
    assert.equal(openKept("me", LINK, o, () => (assert.deepEqual(at(), on), null)), null);
    assert.deepEqual(at(), on);
    assert.equal(keptOrder("else", LINK), null);
    assert.equal(keptOrder("me", `${LINK.slice(1)}B`), null);
    // It didn't open: forgotten
    assert.deepEqual(openKept("me", LINK, o, () => UNREACHED), UNREACHED);
    assert.equal(at(), null);
    // Closed, still waited on; then said paid; then signed out, or someone else here
    keepAfter("me", LINK, { wait: UNREACHED, ...on });
    assert.deepEqual(at(), on);
    keepAfter("me", LINK, { wait: CONFIRMING, ...paid });
    for (const r of [{ out: true }, { other: true }] as Did[]) keepAfter("me", LINK, r);
    assert.deepEqual(at(), paid);
    // Settled: their ticket, nothing taken, or sent back
    for (const r of [{ go: "L" }, { say: FAILED_LATE }, { say: "x", off: true }] as Did[]) {
      keepOrder("me", LINK, paid);
      keepAfter("me", LINK, r);
      assert.equal(at(), null);
    }
    keepOrder("me", LINK, on);
    const key = [...kept.keys()][0]!;
    for (const junk of ["", "{", "null", "7", "[]", "{}", '{"orderId":7}', '{"orderId":"../x"}', '{"orderId":"pay_1","paid":true}']) assert.equal((kept.set(key, junk), at()), null, junk);
    kept.set(key, '{"orderId":"order_A","amountPaise":"1","paid":"yes"}');
    assert.deepEqual(at(), { orderId: "order_A", amountPaise: undefined, paid: false });
  } finally {
    if (real) Object.defineProperty(globalThis, "sessionStorage", real);
    else delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  }
});

// ---------- A private link ----------

test("a visit never says it came from our own page, whose address may be a private link", () => {
  assert.equal(cameFrom(`https://heyorbit.in/door/${LINK}`, "https://heyorbit.in"), undefined);
  assert.equal(cameFrom("https://heyorbit.in", "https://heyorbit.in"), undefined);
  assert.equal(cameFrom("https://heyorbit.in.evil.example/x", "https://heyorbit.in"), "https://heyorbit.in.evil.example/x");
  assert.equal(cameFrom("https://www.google.com/", "https://heyorbit.in"), "https://www.google.com/");
  assert.equal(cameFrom("", "https://heyorbit.in"), undefined);
});

// The access log's own patterns, read from the file (RE2 there, the same in JavaScript for these).
test("the access log's patterns mask a ticket's, a claim's and a door's link wherever one shows", () => {
  const file = readFileSync(new URL("../../deploy/Caddyfile", import.meta.url), "utf8");
  const masks = Object.fromEntries([...file.matchAll(/^\t+(request>\S+|resp_headers>\S+) regexp (.+) (\S+)$/gm)].map(([, field, re, to]) => [field, (x: string) => x.replace(new RegExp(re!, "g"), to!.replace(/\$\{(\d)\}/g, "$$$1"))]));
  assert.deepEqual(Object.keys(masks), ["request>uri", "request>headers>Referer", "request>headers>Next-Url", "resp_headers>Location", "resp_headers>X-Action-Redirect"]);
  for (const page of ["t", "claim", "door"]) {
    const path = `/${page}/${LINK}`, site = `https://heyorbit.in${path}`, next = `/login?next=${encodeURIComponent(path)}`;
    assert.equal(masks["request>uri"]!(path), `/${page}/[masked]`);
    assert.equal(masks["request>uri"]!(`${path}?_rsc=1`), `/${page}/[masked]?_rsc=1`);
    assert.equal(masks["request>uri"]!(next), "/login?[masked]");
    for (const field of Object.keys(masks).slice(1)) {
      for (const at of [path, site, next, `https://heyorbit.in${next}`, `${path};push`]) assert.ok(!masks[field]!(at).includes(LINK), `${field} ${at}`);
      assert.equal(masks[field]!(site), `https://heyorbit.in/${page}/[masked]`);
      assert.equal(masks[field]!(next), `/login?next=%2F${page}%2F[masked]`);
    }
  }
  // What a ticket's page asks for under its own folder has no link in it, and is masked all the same
  for (const path of ["/t/again", "/t/saved", "/t/sw.js"]) assert.equal(masks["request>uri"]!(path), "/t/[masked]");
  for (const path of ["/event/open-mic-ab12/book", "/doors", "/h/door"]) assert.equal(masks["request>uri"]!(path), path);
});

// The real proxy, on Node: Next's bundler finds these imports, so Node is told how.
type Next = (at: string, context: { parentURL?: string }) => unknown;
const { registerHooks } = nodeModule as unknown as { registerHooks: (h: { resolve: (at: string, context: { parentURL?: string }, next: Next) => unknown }) => void }; // @types/node is 20's
registerHooks({
  resolve(at, context, next) {
    if (at === "next/server") return next("next/server.js", context);
    if (/^\.\.?\//.test(at) && !/\.\w+$/.test(at) && context.parentURL?.includes("/web/src/")) return next(`${at}.ts`, context);
    return next(at, context);
  },
});

test("the proxy sends a signed-out visitor to the door's page, not to sign in, and renews a session that needs it", async () => {
  const { NextRequest } = await import("next/server.js");
  const { proxy, config } = await import("./proxy.ts");
  const real = globalThis.fetch;
  let answer = () => Response.json({}), refreshes = 0;
  globalThis.fetch = (async () => (refreshes++, answer())) as typeof fetch;
  const go = (path: string, cookie = "", action = false) =>
    proxy(new NextRequest(`https://heyorbit.in${path}`, { method: action ? "POST" : "GET", headers: { host: "heyorbit.in", ...(cookie && { cookie }), ...(action && { "next-action": "x" }) } }));
  const said = async (r: ReturnType<typeof go>) => {
    const res = await r;
    return [res.status, res.headers.get("location"), res.headers.getSetCookie().map((c) => c.split(";")[0])];
  };
  const door = `/door/${LINK}`, NEXT = [200, null, []], FORGOT = [200, null, ["ob_a=", "ob_r="]];
  try {
    assert.deepEqual(await said(go(door)), NEXT);
    assert.deepEqual(await said(go(door, "ob_a=live")), NEXT);
    assert.equal(refreshes, 0);
    answer = () => Response.json({ access: "new", refresh: "newer", expiresIn: 900 });
    for (const path of [door, `/claim/${LINK}`]) assert.deepEqual(await said(go(path, "ob_r=old", true)), [307, `https://heyorbit.in${path}`, ["ob_a=new", "ob_r=newer"]]);
    assert.deepEqual(await said(go(door, "ob_r=old")), [307, `https://heyorbit.in${door}`, ["ob_a=new", "ob_r=newer"]]);
    answer = () => Response.json({ error: "signedOut", message: "x" }, { status: 401 });
    assert.deepEqual(await said(go(door, "ob_r=old")), FORGOT);
    for (const path of [door, `/claim/${LINK}`]) assert.deepEqual(await said(go(path, "ob_r=old", true)), FORGOT);
    answer = () => Response.json({}, { status: 502 }); // no answer: the refresh token stays
    assert.deepEqual(await said(go(door, "ob_r=old")), NEXT);
    // Everywhere else a signed-out visitor still goes to sign in
    assert.deepEqual(await said(go("/event/x/book")), [307, "https://heyorbit.in/login?next=%2Fevent%2Fx%2Fbook", []]);
  } finally {
    globalThis.fetch = real;
  }
  assert.ok(config.matcher.includes("/door/:link"));
});
