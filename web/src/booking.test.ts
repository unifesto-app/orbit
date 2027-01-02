import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { couponPrice, feeTerms, type FreeByCoupon, type MyTickets, type PayOrder, PAYMENT_STATUSES, type PublicEvent, REFUND_BANK, refundWhy, type Verified } from "@orbit/contract";
import { loadCheckout } from "./app/(flow)/checkout.ts";
import { check, order, register } from "./app/(new)/_book/ask.ts";
import { keepAfter, keepCode, keepOrder, keptCode, keptOrder, sweep } from "./app/(new)/_book/kept.ts";
import { PAY_OPEN, pickOf } from "./app/(new)/_book/next.ts";
import { type Face, faceOf, isOver, type News, type On, opensAt, payNow, remember, refused, standing, type Turn } from "./app/(new)/_book/paying.ts";
import { feeRate, offOf, readingOf, shutOf, sumOf, sumsOf, whenOf } from "./app/(new)/_book/rules.ts";
import { bookOf, heldOf } from "./app/(new)/_book/tiers.ts";
import { askAbout, asks, haveSays, newsSays, WAITS } from "./app/(new)/_book/words.ts";

// The Book page (docs/design/website/book/): what each answer of the API's comes to, and which drawing says it. The rules for
// money it shares with a held slot and the Door are book.test.ts's.

const ME = "00000000-0000-4000-8000-000000000001", EVENT = "00000000-0000-4000-8000-000000000002", TIER = "00000000-0000-4000-8000-000000000003", VIP = "00000000-0000-4000-8000-000000000004";
const good = <T>(data: T) => ({ ok: true as const, data });
const bad = (status: number, error: string, more = {}) => ({ ok: false as const, status, error: { error, message: `Said ${error}. Then this.`, ...more } });
const at = (status: Verified["status"], x: Partial<Verified> = {}) => good<Verified>({ status, bookingId: null, ...x });
const on: On = { orderId: "order_A", amountPaise: 30797, paid: false };
const paid: On = { ...on, paid: true };
const breakdown = { pricePaise: 29900, feePaise: 897, feeIncluded: false, amountPaise: 30797 };
const A: PayOrder = { orderId: "order_A", amountPaise: 30797, keyId: "rzp_test_none", already: false, breakdown };
const want = { eventId: EVENT, ticketTypeId: TIER, quantity: 1 };

/** A made-up API: what it says to each path, the first time, the second, and so on; and everything it was asked. */
function api(says: Record<string, unknown[]>) {
  const asked: string[] = [], bodies: unknown[] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    const what = path === "/me" ? "me" : path === "/me/tickets" ? "tickets" : path.startsWith("/me/tickets/") ? "ticket" : path.endsWith("/verify") ? "verify" : path.startsWith("/payments/") ? `status ${path.slice(10)}` : path.endsWith("/pay") ? "pay" : path.endsWith("/book") ? "book" : `${method} ${path}`;
    asked.push(what);
    bodies.push(body);
    const all = says[what] ?? (what === "me" ? [good({ id: ME })] : undefined);
    if (!all) throw new Error(`nothing to say to ${what}`);
    return all.length > 1 ? all.shift() : all[0];
  };
  return { call: call as unknown as Parameters<typeof order>[0], asked, bodies };
}
const TICKET = good({ link: "L".repeat(32), qr: "orbit:x" });

// ---------- Where an order stands ----------

test("while money may still be moving there is only Check again", () => {
  // Said paid: nothing but the API saying otherwise clears it
  for (const r of [at("confirming"), at("pending"), at("created"), at("paid"), bad(500, "server"), bad(429, "tooMany"), bad(0, "offline")]) assert.deepEqual(standing(r, paid), { wait: "confirming", ...paid }, JSON.stringify(r));
  assert.deepEqual(standing(null, paid), { wait: "out", ...paid });
  // A signature that doesn't match says nothing about the money: it's followed as one that closed
  assert.deepEqual(standing(bad(400, "badSignature"), paid), { wait: "signature", ...on });
  // It closed without saying so
  assert.deepEqual(standing(at("pending"), on), { wait: "pending", ...on });
  assert.deepEqual(standing(at("confirming"), on), { wait: "confirming", ...paid });
  for (const r of [bad(500, "server"), bad(502, "paymentsDown"), bad(503, "paymentsOff"), bad(429, "tooMany"), bad(0, "offline")]) assert.deepEqual(standing(r, on), { wait: "unchecked", ...on }, r.error.error);
  // Checked again, and nothing has changed: the same words
  for (const was of ["paying", "lastOpen"] as const) {
    assert.deepEqual(standing(at("pending"), on, was), { wait: was, ...on });
    assert.deepEqual(standing(bad(429, "tooMany"), on, was), { wait: was, ...on });
  }
  assert.deepEqual(standing(bad(429, "tooMany"), on, "signature"), { wait: "signature", ...on });
  assert.deepEqual(standing(null, on), { out: true }); // nothing was said to be paid: sign in and come back
  // No order of theirs by that number: nothing to wait for, unless checkout said it was paid
  assert.deepEqual(standing(bad(404, "notFound"), on), { clear: true });
  assert.deepEqual(standing(bad(404, "notFound"), paid), { wait: "confirming", ...paid });
});

test("only the API's word ends a wait, and says what came of it", () => {
  assert.deepEqual(standing(at("paid", { bookingId: "b1" }), paid), { ticket: "b1" });
  assert.deepEqual(standing(at("paid", { bookingId: "b1" }), on), { ticket: "b1" });
  for (const s of ["created", "expired"] as const) assert.deepEqual(standing(at(s), on), { news: { at: "notCompleted" } }, s);
  assert.deepEqual(standing(at("failed"), on), { news: { at: "failed", orderId: "order_A", amountPaise: 30797 } });
  for (const s of ["failed", "expired"] as const) assert.deepEqual(standing(at(s), paid), { news: { at: "failedLate", orderId: "order_A" }, reread: true }, s);
  for (const s of ["refunded", "refundPending"] as const)
    for (const o of [on, paid]) {
      assert.deepEqual(standing(at(s, { reason: "fewLeft" }), o), { news: { at: "refunded", reason: "fewLeft", amountPaise: 30797 }, reread: true }, s);
      // One that had a booking was asked for later, maybe in part: no amount
      assert.deepEqual(standing(at(s, { bookingId: "b1" }), o), { news: { at: "refunded", reason: undefined, amountPaise: undefined }, reread: true }, s);
    }
  // Paid for somewhere else, and nothing was taken there: the page is as it was
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(standing(at(s), on, "lastOpen"), { clear: true }, s);
});

test("nothing is said to be uncharged but on the API's word, and every wait has its words", () => {
  const silent = /nothing was (charged|taken)|not charged/i;
  for (const status of [...PAYMENT_STATUSES, "confirming", "pending"] as const)
    for (const o of [on, paid]) {
      const t = standing(at(status), o);
      const says = "wait" in t ? WAITS[t.wait] : "news" in t ? newsSays(t.news) : null;
      if (!says) continue;
      assert.ok(says.title, status);
      // Pending says it only for the one they didn't approve, as it's drawn
      assert.equal(silent.test(says.line), !o.paid && ["created", "expired", "pending"].includes(status), `${status} ${o.paid}`);
    }
  for (const r of [bad(500, "server"), bad(0, "offline"), bad(400, "badSignature")]) for (const o of [on, paid]) assert.doesNotMatch(WAITS[(standing(r, o) as { wait: keyof typeof WAITS }).wait].line, silent);
  for (const [kind, w] of Object.entries(WAITS)) assert.equal(!!w.ask, kind === "signature" || kind === "unchecked", kind);
});

// ---------- Pay ----------

test("Pay makes the order, once it's known who is here, and opens only at the total on the page", async () => {
  const a = api({ pay: [good(A)] });
  assert.deepEqual(await order(a.call, ME, want), { order: A });
  assert.deepEqual(a.asked, ["me", "pay"]);
  assert.equal(opensAt(A, 30797), true);
  for (const shown of [30796, 29900, 0]) assert.equal(opensAt(A, shown), false);
  const gift: FreeByCoupon = { free: true, breakdown: { ...breakdown, amountPaise: 0 } };
  assert.equal(opensAt(gift, 0), false);
  // Somebody else, nobody, or not known: no order
  for (const [me, t] of [[good({ id: VIP }), { other: true }], [null, { out: true }], [bad(500, "server"), { news: { at: "offline" } }]] as const) {
    const b = api({ me: [me] });
    assert.deepEqual(await order(b.call, ME, want), t);
    assert.deepEqual(b.asked, ["me"]);
  }
  // What a browser sends is checked before anything is asked with it
  for (const w of [{ ...want, eventId: "../x" }, { ...want, ticketTypeId: "x" }, { ...want, quantity: 11 }, { ...want, quantity: 0 }]) {
    const b = api({});
    assert.ok("news" in (await order(b.call, ME, w)));
    assert.deepEqual(b.asked, ["me"]);
  }
});

test("Pay opens checkout once, on that order, and only if nothing changed on the way", async () => {
  const run = async (o: { order?: Turn; still?: Turn | null; left?: "order" | "still"; shown?: number; not?: string | readonly [string, string] }) => {
    const did: string[] = [];
    let here = true;
    const r = await payNow({
      shown: o.shown ?? 30797,
      here: () => here,
      order: async () => (did.push("order"), o.left === "order" && (here = false), o.order ?? { order: A }),
      still: async () => (did.push("still"), o.left === "still" && (here = false), o.still ?? null),
      open: (x) => (did.push(`open ${x.orderId} ${x.amountPaise}`), o.not ?? null),
    });
    return [r, did] as const;
  };
  assert.deepEqual(await run({}), ["open", ["order", "still", "open order_A 30797"]]);
  // Any other total, or free: handed back, and nothing opens
  assert.deepEqual(await run({ shown: 29900 }), [{ order: A }, ["order"]]);
  const gift: Turn = { order: { free: true, breakdown: { ...breakdown, amountPaise: 0 } }, why: "x" };
  assert.deepEqual(await run({ order: gift, shown: 0 }), [gift, ["order"]]);
  // No order, or they've gone, or somebody else is here
  for (const t of [{ wait: "pending", ...on }, { out: true }, { other: true }, { news: { at: "offline" } }] as Turn[]) assert.deepEqual(await run({ order: t }), [t, ["order"]]);
  for (const t of [{ out: true }, { other: true }, { news: { at: "offline" } }] as Turn[]) assert.deepEqual(await run({ still: t }), [t, ["order", "still"]]);
  assert.deepEqual(await run({ left: "order" }), ["left", ["order"]]);
  assert.deepEqual(await run({ left: "still" }), ["left", ["order", "still"]]);
  assert.deepEqual((await run({ not: ["It didn’t open", "Try again."] }))[0], { news: { at: "said", message: "It didn’t open. Try again." } });
});

test("Pay is on the page only when nothing is waited on, and money's news is never covered", () => {
  const face = (x: Partial<Parameters<typeof faceOf>[0]> = {}): Face => faceOf({ done: false, wait: false, up: false, news: null, mine: false, shut: false, ...x });
  const back = (reason?: string): News => ({ at: "refunded", reason });
  for (const mine of [true, false]) for (const shut of [true, false]) for (const news of [null, back("booked"), back("fewLeft"), { at: "notCompleted" } as News]) {
    assert.equal(face({ wait: true, mine, shut, news }), "wait");
    assert.equal(face({ done: true, wait: true, mine, shut, news }), "done");
    assert.equal(face({ up: true, mine, shut, news }), "pick"); // checkout is open over it, and its Pay is off
    for (const r of ["booked", "cancelled"]) assert.equal(face({ mine, shut, news: back(r) }), "back");
  }
  assert.deepEqual([face(), face({ mine: true }), face({ shut: true }), face({ mine: true, shut: true })], ["pick", "mine", "shut", "mine"]);
  assert.deepEqual([face({ mine: true, news: back("fewLeft") }), face({ mine: true, news: { at: "booked" } })], ["pick", "mine"]);
  // The button is drawn in one place, on that face
  const page = readFileSync(new URL("./app/(new)/_book/book.tsx", import.meta.url), "utf8");
  assert.equal(page.match(/"Register" : "Pay"/g)?.length, 1);
  assert.ok(page.indexOf('face === "pick") {') < page.indexOf('"Register" : "Pay"') && page.indexOf('"Register" : "Pay"') < page.indexOf("// Nothing to book. Off for good"));
  assert.equal(page.match(/\bopenCheckout\(/g)?.length, 1);
});

test("an order that's open already opens only if nothing was taken on it", async () => {
  const open = { ...A, already: true };
  const ask = (...s: unknown[]) => order(api({ pay: [good(open)], "status order_A": s, ticket: [TICKET] }).call, ME, want);
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(await ask(at(s)), { order: open }, s);
  assert.deepEqual(await ask(at("pending")), { wait: "paying", ...on, of: open });
  for (const r of [bad(502, "paymentsDown"), bad(429, "tooMany")]) assert.deepEqual(await ask(r), { wait: "paying", ...on, of: open });
  assert.deepEqual(await ask(at("confirming")), { wait: "confirming", ...paid, of: open });
  assert.deepEqual(await ask(at("paid", { bookingId: "b1" })), { go: "L".repeat(32), qr: "orbit:x" });
  assert.deepEqual(await ask(at("refunded", { reason: "fewLeft" })), { news: { at: "refunded", reason: "fewLeft", amountPaise: 30797 }, reread: true });
  // Apply again after its answer was lost: nobody is told somebody's paying, unless they are
  const apply = (...s: unknown[]) => order(api({ pay: [good(open)], "status order_A": s }).call, ME, { ...want, coupon: "LAUGH20" }, { trying: true });
  assert.deepEqual(await apply(bad(502, "paymentsDown")), { news: { at: "offline" }, opened: "order_A" });
  assert.deepEqual(await apply(at("pending")), { wait: "paying", ...on, of: open });
});

test("the order before is asked about before another is made, and never replaced while it may be paid", async () => {
  const opened = { orderId: "order_A", amountPaise: 30797, pick: pickOf(TIER, 1) };
  const vip = { ...want, ticketTypeId: VIP }, B = { ...A, orderId: "order_B" };
  const ask = async (s: unknown[], w = vip, how = opened as Parameters<typeof order>[3] extends infer H ? NonNullable<H> extends { opened?: infer O } ? O : never : never) => {
    const a = api({ pay: [good(B)], "status order_A": s, ticket: [TICKET] });
    return [await order(a.call, ME, w, { opened: how }), a.asked.slice(1)] as const;
  };
  // Still open, or not known: no new one
  assert.deepEqual(await ask([at("pending")]), [{ wait: "lastOpen", ...on }, ["status order_A"]]);
  assert.deepEqual(await ask([bad(502, "paymentsDown")]), [{ news: { at: "offline" } }, ["status order_A"]]);
  assert.deepEqual(await ask([at("confirming")]), [{ wait: "confirming", ...paid }, ["status order_A"]]);
  assert.deepEqual(await ask([at("paid", { bookingId: "b1" })]), [{ go: "L".repeat(32), qr: "orbit:x" }, ["status order_A", "ticket"]]);
  assert.deepEqual(await ask([null]), [{ out: true }, ["status order_A"]]);
  // Nothing taken on it
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(await ask([at(s)]), [{ order: B }, ["status order_A", "pay"]], s);
  // The same pick is given another: the one before is read before that shows
  assert.deepEqual(await ask([at("created")], want), [{ order: B }, ["pay", "status order_A"]]);
  assert.deepEqual(await ask([at("pending")], want), [{ wait: "lastOpen", ...on }, ["pay", "status order_A"]]);
  // One /pay named, whose pick isn't known: while it's pending /pay says
  assert.deepEqual(await ask([at("pending")], vip, { orderId: "order_A" }), [{ wait: "lastOpen", ...on, amountPaise: undefined }, ["status order_A", "pay", "status order_A"]]);
  // An order's id is Razorpay's, or nothing is asked with it
  assert.deepEqual((await ask([], vip, { orderId: "../me" }))[1], []);
});

test("why Pay was refused, as the page says it", async () => {
  const no = (status: number, error: string, more = {}) => order(api({ pay: [bad(status, error, more)], tickets: [good({ upcoming: [], past: [] })] }).call, ME, want);
  const said = { at: "said", message: "Said x. Then this." };
  const says = (error: string) => ({ ...said, message: `Said ${error}. Then this.` });
  assert.deepEqual(await no(409, "payOpen", { orderId: "order_X" }), { wait: "lastOpen", orderId: "order_X", paid: false });
  assert.deepEqual(await no(409, "payOpen"), { news: { at: "said", message: PAY_OPEN.join(". ") } });
  assert.deepEqual(await no(409, "fewLeft", { left: 1 }), { news: { at: "few", left: 1, message: "Said fewLeft. Then this." }, reread: true });
  for (const left of ["1", 1.5, undefined]) assert.deepEqual(await no(409, "fewLeft", { left }), { news: says("fewLeft"), reread: true });
  assert.deepEqual(await no(409, "teamTaken"), { news: { at: "team" } });
  assert.deepEqual(await no(400, "free"), { news: { at: "changed" }, reread: true });
  for (const e of ["cancelled", "ended", "closed", "notOpen", "tooMany", "changed", "answers", "teamSize", "runsIt", "onTeam"]) assert.deepEqual(await no(409, e), { news: says(e), reread: true }, e);
  assert.deepEqual(await no(403, "tooYoung"), { news: says("tooYoung"), reread: true });
  for (const [s, e] of [[502, "paymentsDown"], [503, "paymentsOff"], [429, "tooMany"], [500, "server"]] as const) assert.deepEqual(await no(s, e), { news: says(e) }, e);
  assert.deepEqual(newsSays({ at: "said", message: "Too many tries. Wait a minute." }), { title: "Too many tries", line: "Wait a minute." });
  assert.deepEqual(newsSays({ at: "said", message: "Paying isn't working right now. Try again later." }), { title: "Paying isn’t working right now", line: "Try again later." });
  // Theirs already: the page is read again and opens it; unless it can't be found, when the API's words are all there is
  const have = { upcoming: [{ event: { id: EVENT }, status: "confirmed", link: "abc", ticketType: { id: TIER } }], past: [] };
  assert.deepEqual(await order(api({ pay: [bad(409, "booked")], tickets: [good(have)] }).call, ME, want), { news: { at: "booked" }, reread: true });
  assert.deepEqual(await no(409, "booked"), { news: says("booked"), reread: true });
});

test("checkout's script is asked for once at a time, and again after it failed", async () => {
  type Tag = { src?: string; onload?: () => void; onerror?: () => void; remove: () => void };
  const tags: Tag[] = [], here: { Razorpay?: unknown } = {};
  const g = globalThis as { window?: unknown; document?: unknown };
  const was = [g.window, g.document];
  g.window = here;
  g.document = { createElement: () => ({ remove() { tags.splice(tags.indexOf(this as Tag), 1); } }), head: { append: (t: Tag) => void tags.push(t) } };
  try {
    // Two at once share one tag; blocked, it goes, and the next tap asks again
    const two = [loadCheckout(), loadCheckout()];
    assert.equal(tags.length, 1);
    assert.equal(tags[0]!.src, "https://checkout.razorpay.com/v1/checkout.js");
    tags[0]!.onerror!();
    assert.deepEqual([await Promise.all(two), tags.length], [[false, false], 0]);
    // Slow: the answer is no, its tag stays, and the next tap waits for the same one
    assert.deepEqual([await loadCheckout(5), tags.length], [false, 1]);
    const next = loadCheckout();
    assert.equal(tags.length, 1);
    here.Razorpay = class {};
    tags[0]!.onload!();
    assert.deepEqual([await next, await loadCheckout(), tags.length], [true, true, 1]);
  } finally {
    [g.window, g.document] = was;
  }
  // The page has no other way to it, and takes out what others left only once it's known who is here
  const page = readFileSync(new URL("./app/(new)/_book/book.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /next\/script|CHECKOUT_JS/);
  assert.match(page, /if \(!\(await loadCheckout\(\)\)\)/);
  assert.equal(page.match(/\bsweep\(me\.id\)/g)?.length, 2);
  const shows = page.slice(page.indexOf("const onShow = "), page.indexOf("const onKept = "));
  assert.ok(shows.length > 200 && !shows.includes("sweep("), "a kept page shows first, and sweeps only once it's known who is here");
  const kept = page.slice(page.indexOf("const onKept = "), page.indexOf("useEffect(", page.indexOf("const onKept = ")));
  assert.match(kept, /still\(me\.id\)\.then\(\s*\(r\) => \{\s*if \(!r\) sweep\(me\.id\);\s*else if \("other" in r \|\| \("out" in r && !keptOrder\(me\.id, e\.id\)\)\) location\.reload\(\);/);
});

// ---------- After checkout ----------

test("after checkout the API is asked as whoever paid, and its answer is a ticket, a wait or news", async () => {
  const proof = { paymentId: "pay_Sample1", signature: "a".repeat(64) };
  const a = api({ verify: [at("paid", { bookingId: "b1" })], ticket: [TICKET] });
  assert.deepEqual(await check(a.call, ME, paid, { paid: proof }), { go: "L".repeat(32), qr: "orbit:x" });
  assert.deepEqual(a.asked, ["me", "verify", "ticket"]);
  // Not as Razorpay writes them: where the order stands instead
  const b = api({ "status order_A": [at("confirming")] });
  assert.deepEqual(await check(b.call, ME, paid, { paid: { paymentId: "x", signature: "y" } }), { wait: "confirming", ...paid });
  assert.deepEqual(b.asked, ["me", "status order_A"]);
  // The ticket can't be read, or is gone
  assert.deepEqual(await check(api({ verify: [at("paid", { bookingId: "b1" })], ticket: [bad(500, "server")] }).call, ME, paid, { paid: proof }), { wait: "confirming", ...paid });
  assert.deepEqual(await check(api({ verify: [at("paid", { bookingId: "b1" })], ticket: [null] }).call, ME, paid, { paid: proof }), { wait: "out", ...paid });
  assert.deepEqual(await check(api({ verify: [at("paid", { bookingId: "b1" })], ticket: [good({ link: null, qr: null })] }).call, ME, paid, { paid: proof }), { news: { at: "gone" }, reread: true });
  // Signed out, not known, or somebody else
  assert.deepEqual(await check(api({ me: [null] }).call, ME, paid), { wait: "out", ...paid });
  assert.deepEqual(await check(api({ me: [null] }).call, ME, on), { out: true });
  assert.deepEqual(await check(api({ me: [bad(500, "server")] }).call, ME, paid), { wait: "confirming", ...paid });
  assert.deepEqual(await check(api({ me: [bad(500, "server")] }).call, ME, on), { wait: "unchecked", ...on });
  assert.deepEqual(await check(api({ me: [good({ id: VIP })] }).call, ME, paid), { other: true });
  // Only an order's own id goes in a path, and the amount is only words
  const c = api({});
  assert.ok("news" in (await check(c.call, ME, { orderId: "order_A/../../me", paid: true })));
  assert.deepEqual(c.asked, ["me"]);
  assert.deepEqual(await check(api({ "status order_A": [at("pending")] }).call, ME, { ...on, amountPaise: -5 }), { wait: "pending", ...on, amountPaise: undefined });
});

test("the order to ask about before the next: another ends it, and so does its being over", () => {
  const was = { orderId: "order_A", amountPaise: 30797, pick: pickOf(TIER, 1) };
  const B = { ...A, orderId: "order_B" };
  assert.equal(remember(was, { order: A }), was);
  assert.equal(remember(was, { order: B }), undefined);
  assert.equal(remember(was, { wait: "pending", ...on }), was);
  assert.deepEqual(remember(was, { wait: "lastOpen", orderId: "order_X", paid: false }), { orderId: "order_X" });
  assert.deepEqual(remember(undefined, { news: { at: "offline" }, opened: "order_X" }), { orderId: "order_X" });
  for (const n of ["notCompleted", "offline", "changed", "team"] as const) assert.equal(remember(was, { news: { at: n } }), was, n);
  assert.equal(remember(was, { news: { at: "failed", orderId: "order_A" } }), was); // it can still be paid in another tab
  for (const n of [{ at: "refunded" }, { at: "failedLate", orderId: "order_A" }, { at: "gone" }] as const) assert.ok(isOver(n) && remember(was, { news: n }) === undefined, n.at);
});

// ---------- Codes, and free tickets ----------

test("a code just typed is refused alone; one that was on comes off, and the page says why", async () => {
  const code = { ...want, coupon: "LAUGH20" };
  const full = { ...A, orderId: "order_F" };
  assert.deepEqual(await order(api({ pay: [bad(409, "couponUnknown")] }).call, ME, code, { trying: true }), { code: "Said couponUnknown. Then this." });
  const a = api({ pay: [bad(409, "couponUsedUp"), good(full)] });
  assert.deepEqual(await order(a.call, ME, code), { order: full, why: "Said couponUsedUp. Then this." });
  assert.deepEqual(a.bodies.slice(1).map((b) => (b as { coupon?: string }).coupon), ["LAUGH20", undefined]);
});

test("a free ticket books at once; one a code no longer makes free comes back as an order, and why", async () => {
  const a = api({ book: [good({ link: "abc", qr: "orbit:x" })] });
  assert.deepEqual(await register(a.call, ME, want), { go: "abc", qr: "orbit:x" });
  assert.deepEqual(a.asked, ["me", "book"]);
  const b = api({ book: [bad(409, "couponPays")], pay: [good(A)] });
  assert.deepEqual(await register(b.call, ME, { ...want, coupon: "FREEPASS" }), { order: A, why: "Said couponPays. Then this." });
  assert.equal((b.bodies[2] as { coupon?: string }).coupon, "FREEPASS"); // it still takes something off
  const c = api({ book: [bad(409, "couponUsedUp")], pay: [good(A)] });
  await register(c.call, ME, { ...want, coupon: "FREEPASS" });
  assert.equal((c.bodies[2] as { coupon?: string }).coupon, undefined);
  assert.deepEqual(await register(api({ book: [bad(409, "fewLeft", { left: 2 })] }).call, ME, want), { news: { at: "few", left: 2, message: "Said fewLeft. Then this." }, reread: true });
  assert.deepEqual(await register(api({ book: [null] }).call, ME, want), { out: true });
});

test("the sum on the page is the order the API would make, with a code on or not", () => {
  const plans = [{ feePlan: "3+2", feeIncluded: false }, { feePlan: "5+0", feeIncluded: false }, { feePlan: "3+2", feeIncluded: true }, { feePlan: "5+0", feeIncluded: true }] as const;
  for (const fees of plans)
    for (const [unit, n] of [[29900, 2], [4950, 10], [100, 1], [120000, 3]] as const)
      for (const c of [null, { percent: 20, offPaise: null }, { percent: null, offPaise: 5000 }, { percent: 100, offPaise: null }]) {
        // As payments/routes.ts makes it
        const price = c ? couponPrice(unit, c) : unit, t = feeTerms(price, n, fees.feePlan, fees.feeIncluded);
        const made = { pricePaise: t.pricePaise, feePaise: t.feeIncluded ? 0 : t.buyerFeePaise, feeIncluded: t.feeIncluded, amountPaise: t.amountPaise, ...(c && { fullPaise: unit * n, coupon: { code: "X", offPaise: (unit - price) * n, percent: c.percent } }) };
        const label = JSON.stringify([fees, unit, n, c]);
        assert.deepEqual(sumsOf(unit, n, fees, offOf(made, n)), made, label);
        // And with one more person, from the same code
        const more = feeTerms(price, n + 1, fees.feePlan, fees.feeIncluded);
        assert.equal(sumsOf(unit, n + 1, fees, offOf(made, n)).amountPaise, more.amountPaise, label);
      }
  const three = { feePlan: "3+2", feeIncluded: false } as const;
  const two = sumsOf(29900, 2, three, null);
  assert.deepEqual(sumOf(two, 2, "3+2"), { full: 59800, unit: 29900, total: 61594, off: null, fee: { note: "3%", paise: 1794 } });
  const laugh = sumOf(sumsOf(29900, 2, three, { code: "LAUGH20", percent: 20, offPaise: 5980 }), 2, "3+2");
  // book-coupon-on draws ₹14.35, 3% of the two together; the API rounds each seat's, so it's ₹14.36 and no "3% of"
  assert.deepEqual(laugh, { full: 59800, unit: 29900, total: 49276, off: { code: "LAUGH20", note: "20% off", paise: 11960 }, fee: { note: "", paise: 1436 } });
  const all = sumOf(sumsOf(29900, 2, three, { code: "FREEPASS", percent: 100, offPaise: 29900 }), 2, "3+2");
  assert.deepEqual([all.total, all.off?.note, all.fee.paise], [0, "All of it", null]);
  assert.equal(sumOf(sumsOf(4950, 10, three, null), 10, "3+2").fee.note, ""); // each seat's fee rounds, so 3% of ₹495 isn't it
  assert.deepEqual(sumOf(sumsOf(29900, 2, { feePlan: "3+2", feeIncluded: true }, null), 2, "3+2").fee, { note: "Nothing on top", paise: null });
  assert.deepEqual([feeRate(three), feeRate({ feePlan: "5+0", feeIncluded: false })], ["3%", "5%"]);
});

// ---------- What the tab keeps ----------

test("the order kept is the person's and the event's, and anything that isn't one is nothing", () => {
  const all = new Map<string, string>();
  const was = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const store = { keys: (): string[] => [], getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k) };
  // Object.keys on a browser's storage is its entries' names
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: new Proxy(store, { ownKeys: () => store.keys(), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }) });
  try {
    const bill = { tierId: TIER, n: 2, breakdown: { ...breakdown, fullPaise: 30000, coupon: { code: "ONUS", offPaise: 100, percent: null } } };
    keepOrder("asha", "e1", { on: paid, bill, was: "lastOpen" });
    assert.deepEqual(keptOrder("asha", "e1"), { on: paid, bill, was: "lastOpen" });
    assert.deepEqual([keptOrder("asha", "e2"), keptOrder("ravi", "e1")], [null, null]);
    // An answer keeps what's waited on, forgets what's settled, and leaves it for them when they're signed out or gone
    keepAfter("asha", "e1", { wait: "pending", ...on }, bill);
    assert.deepEqual(keptOrder("asha", "e1"), { on, bill, was: undefined });
    for (const t of [{ out: true }, { other: true }, { code: "x" }, { order: A }] as Turn[]) assert.ok((keepAfter("asha", "e1", t), keptOrder("asha", "e1")), JSON.stringify(t));
    for (const t of [{ go: "abc" }, { news: { at: "notCompleted" } }, { clear: true }] as Turn[]) {
      keepAfter("asha", "e1", { wait: "paying", ...on });
      assert.equal(keptOrder("asha", "e1")!.was, "paying");
      keepAfter("asha", "e1", t);
      assert.deepEqual([keptOrder("asha", "e1"), all.size], [null, 0], JSON.stringify(t));
    }
    // The next one to sign in here finds nothing of the last one's, in storage or in memory
    keepOrder("asha", "e1", { on });
    keepCode("asha", "e1", "ONUS");
    keepOrder("ravi", "e1", { on: paid });
    all.set("orbit.paying", "1 /x");
    store.keys = () => [...all.keys()];
    sweep("ravi");
    assert.deepEqual([keptOrder("asha", "e1"), keptCode("asha", "e1"), keptOrder("ravi", "e1")!.on], [null, undefined, paid]);
    assert.deepEqual([...all.keys()].sort(), ["orbit.order.ravi.e1", "orbit.paying"]);
    const from = (v: unknown) => (all.set("orbit.order.asha.e9", typeof v === "string" ? v : JSON.stringify(v)), keptOrder("asha", "e9"));
    for (const junk of ["{", "null", "[]", {}, { on: { orderId: "../me", paid: true } }, { on: { orderId: 5 } }]) assert.equal(from(junk), null, JSON.stringify(junk));
    assert.deepEqual(from({ on: { orderId: "order_A", amountPaise: "9", paid: "yes" }, was: "x" }), { on: { orderId: "order_A", amountPaise: undefined, paid: false }, bill: undefined, was: undefined });
    for (const b of [{ ...bill, n: 11 }, { ...bill, n: 1.5 }, { ...bill, tierId: "x" }, { ...bill, breakdown: { ...breakdown, amountPaise: -1 } }, { ...bill, breakdown: null }]) assert.equal(from({ on, bill: b })!.bill, undefined, JSON.stringify(b));
  } finally {
    if (was) Object.defineProperty(globalThis, "sessionStorage", was);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});

// ---------- The event, as Book reads it ----------

const NOW = Date.parse("2026-12-31T17:00:00+05:30");
const iso = (s: string) => new Date(`${s}:00+05:30`).toISOString();
const type = (x: object = {}) => ({ id: TIER, name: "General", note: null, pricePaise: 29900, quantity: 60, left: 24, salesStartAt: null, salesEndAt: null, perPersonLimit: 10, ...x });
const night = (x: object = {}) => ({ id: EVENT, slug: "friday", title: "Friday Night Stand-up", status: "published", startsAt: iso("2027-01-01T20:00"), endsAt: iso("2027-01-01T22:00"), publishedAt: iso("2026-12-01T10:00"), pricePaise: 29900, minAge: null, tiers: [type()], place: { venue: "The Courtyard", area: "Jubilee Hills" }, host: { name: "Punchline Collective" }, ...x }) as unknown as PublicEvent;

test("when it is, in the drawings' own words", () => {
  const w = (a: string, b: string, now = NOW) => whenOf(night({ startsAt: iso(a), endsAt: iso(b) }), now);
  assert.equal(w("2027-01-01T20:00", "2027-01-01T22:00"), "Tomorrow, 8 to 10 PM");
  assert.equal(w("2027-01-02T06:00", "2027-01-02T08:00"), "Sat 2 Jan, 6 to 8 AM");
  assert.equal(w("2027-01-09T18:30", "2027-01-09T22:00"), "Sat 9 Jan, 6:30 to 10 PM");
  assert.equal(w("2027-01-16T09:00", "2027-01-17T21:00"), "Sat 16 Jan, 9 AM to 9 PM on Sunday");
  assert.equal(w("2027-01-23T10:00", "2027-01-25T23:00"), "Sat 23 Jan, 10 AM to Mon 25 Jan");
  assert.equal(w("2027-01-01T20:00", "2027-01-02T00:00"), "Tomorrow, 8 PM to midnight");
  assert.equal(w("2026-12-31T21:00", "2026-12-31T23:00"), "Tonight, 9 to 11 PM");
  assert.equal(w("2026-12-31T16:00", "2026-12-31T22:00"), "On now, till 10 PM");
});

test("nothing to book: why, and the ways on", () => {
  const next = night({ id: VIP, slug: "next", startsAt: iso("2027-01-05T20:00"), endsAt: iso("2027-01-05T22:00") });
  const shut = (x: object, o: { young?: boolean; none?: boolean; host?: PublicEvent[] } = {}) => shutOf(night(x), o.host ?? [next], { young: !!o.young, none: !!o.none }, NOW);
  const see = { slug: "next", day: "Tue 5 Jan" }, line = "Their next date is Tue\u00a05\u00a0Jan.";
  assert.equal(shut({}), null);
  assert.deepEqual(shut({ tiers: [type({ left: 0 })] }), { title: "This event is sold out", line, see });
  assert.deepEqual(shut({ tiers: [type({ left: 0 })], waitlist: true }), { title: "This event is sold out", line, see });
  assert.deepEqual(shut({ tiers: [type({ left: 0 })] }, { host: [] }), { title: "This event is sold out", line: "" });
  assert.deepEqual(shut({}, { none: true }), { title: "This event is sold out", line, see });
  assert.deepEqual(shut({ tiers: [type({ salesEndAt: iso("2026-12-31T16:30") })] }), { title: "Booking closed today at 4:30 PM", line, see });
  assert.deepEqual(shut({ pricePaise: 0, tiers: [type({ pricePaise: 0, salesEndAt: iso("2026-12-26T18:00") })] }), { title: "Registration closed on Sat 26 Dec at 6 PM", line, see });
  assert.deepEqual(shut({ tiers: [type({ salesStartAt: iso("2027-01-04T10:00") })], startsAt: iso("2027-01-16T20:00"), endsAt: iso("2027-01-16T22:00") }), { title: "Booking isn’t open yet", line: "It opens Mon 4 Jan, 10 AM. Save the event, and we’ll tell you." });
  assert.deepEqual(shut({ minAge: 21 }, { young: true }), { title: "For people 21 and over", line: "Your account says you’re under 21.", explore: true });
  assert.equal(shutOf(night({ minAge: 18 }), [], { young: "unknown", none: false }, NOW)!.line, ""); // no date of birth on the account: it says nothing of the kind
  assert.deepEqual(shut({ status: "cancelled" }), { title: "This event was cancelled", line, see, dim: true, when: "Cancelled" });
  assert.deepEqual(shut({ startsAt: iso("2026-12-24T20:00"), endsAt: iso("2026-12-24T22:00") }), { title: "This event has ended", line, see, dim: true, when: "Ended" });
});

test("what the page shows of an event, and its host's dates asked for only with nothing to book", async () => {
  let asked = 0;
  const read = (x: object, dob: string | null = "1999-04-12", mine: MyTickets | null = null) => readingOf(night({ feePlan: "3+2", feeIncluded: false, wide: "w", poster: "p", tone: "#123456", ...x }), dob, mine, async () => (asked++, []), NOW);
  const r = (await read({ coupons: true }))!;
  assert.deepEqual([r.shut, r.coupons, r.aged, r.askNames, r.questions, r.e.when, r.e.where, r.e.photo, asked], [null, true, null, false, [], "Tomorrow, 8 to 10 PM", "The Courtyard, Jubilee Hills", "w", 0]);
  assert.match(r.refunds!, /^Refunds: ask until it starts\./);
  assert.equal(await read({ feePlan: undefined }), null); // no fee, no total: never guessed
  assert.equal((await read({ feePlan: undefined, pricePaise: 0, tiers: [type({ pricePaise: 0 })] }))!.fees, null);
  assert.equal((await read({ minAge: 21 }, "2007-05-01"))!.shut!.line, "Your account says you’re under 21.");
  assert.equal((await read({ minAge: 21 }, null))!.shut!.line, "");
  assert.equal((await read({ tiers: [type({ left: 0 })] }))!.shut!.title, "This event is sold out");
  assert.equal(asked, 3);
  const mine = { upcoming: [{ event: { id: EVENT }, status: "confirmed", link: "abc", quantity: 1, ticketType: { id: TIER } }], past: [] } as unknown as MyTickets;
  assert.equal((await read({}, undefined, mine))!.tiers[0]!.held!.link, "abc");
});

test("each type says why it can't be picked, in the host's order, and how many it takes", () => {
  const rows = (tiers: object[], x: object = {}, held = {}) => bookOf(night({ tiers, ...x }), NOW, held).tiers.map((t) => [t.name, t.note, t.off, t.min, t.most]);
  assert.deepEqual(rows([type({ id: VIP, name: "Balcony", salesStartAt: iso("2027-01-01T10:00"), note: "Upstairs" }), type({ note: "First two rows" }), type({ id: "x", name: "Early bird", left: 0 }), type({ id: "y", name: "Late", salesEndAt: iso("2026-12-31T12:00") })]), [
    ["Balcony", "Opens Fri 1 Jan, 10 AM", true, 1, 10], ["General", "First two rows", false, 1, 10], ["Early bird", "Sold out", true, 1, 1], ["Late", "Closed", true, 1, 10],
  ]);
  assert.deepEqual(rows([type({ left: 3 })]), [["General", null, false, 1, 3]]);
  // A team is booked whole, and an 18+ one is still a whole team
  const team = { team: { min: 2, max: 4 } };
  assert.deepEqual(rows([type(team)], { minAge: 18 }), [["General", null, false, 2, 4]]);
  assert.deepEqual(rows([type({ ...team, left: 3 }), type({ ...team, id: VIP, left: 1 })]), [["General", null, false, 2, 3], ["General", "Sold out", true, 2, 1]]);
  // 18+ and 21+: one each, and one of any type is all they can have
  const aged = (held = {}) => bookOf(night({ minAge: 18, tiers: [type(), type({ id: VIP, name: "Front row" })] }), NOW, held).tiers;
  assert.deepEqual(aged().map((t) => [t.most, t.one, t.off]), [[1, true, false], [1, true, false]]);
  assert.deepEqual(aged({ [VIP]: { link: "abc", n: 1 } }).map((t) => t.off), [true, true]);
  const mine = { upcoming: [{ event: { id: EVENT }, status: "confirmed", link: "abc", quantity: 2, ticketType: { id: TIER } }, { event: { id: VIP }, status: "confirmed", link: "no", quantity: 1, ticketType: { id: VIP } }, { event: { id: EVENT }, status: "cancelled", link: null, quantity: 1, ticketType: { id: VIP } }], past: [] } as unknown as MyTickets;
  assert.deepEqual(heldOf(mine, EVENT), { [TIER]: { link: "abc", n: 2 } });
  assert.deepEqual(heldOf({} as MyTickets, EVENT), {});
  const [have, other] = bookOf(night({ tiers: [type({ left: 0 }), type({ id: VIP })] }), NOW, heldOf(mine, EVENT)).tiers;
  assert.deepEqual([have!.note, have!.off, have!.held, other!.off], ["Already yours", true, { link: "abc", n: 2 }, false]);
});

// ---------- Its words ----------

test("the title asks who's coming, and its line says what one code lets in", () => {
  const q = { n: 1, min: 1, most: 10, team: false, one: false, aged: null };
  assert.deepEqual(asks(q), { title: "Who’s coming?", line: "One QR gets you in. Up to 10 in one booking." });
  assert.equal(asks({ ...q, n: 3 }).line, "One QR lets all 3 of you in. Up to 10 in one booking.");
  assert.equal(asks({ ...q, n: 10 }).line, "One QR lets all 10 of you in. 10 is the most in one booking.");
  assert.equal(asks({ ...q, most: 1, few: 1 }).line, "Only 1 left, so we made it 1.");
  assert.deepEqual(asks({ ...q, n: 0 }), { title: "Which ticket?", line: "Pick one, then say who’s coming." });
  assert.deepEqual(asks({ ...q, n: 2, min: 2, most: 4, team: true }), { title: "Who’s on the team?", line: "Invite teammates from the Orbit app, and each claims their own ticket. Teams of 2 to 4." });
  assert.deepEqual(asks({ ...q, most: 1, one: true, aged: 18 }), { title: "One ticket each", line: "This one is 18+, so everyone books their own. Bring a photo ID." });
  assert.deepEqual(haveSays("Early bird", false), { title: "Already booked", line: "You have an Early bird ticket. It’s one booking for each ticket type." });
  assert.equal(haveSays("General", true).line, "You have a General ticket.");
});

test("a payment's news: how much, and only what's known about it", () => {
  assert.deepEqual(newsSays({ at: "failed", orderId: "order_A", amountPaise: 30797 }), { title: "Payment of ₹307.97 failed", line: "Try again, or pay another way. If money left your account, your bank sends it back." });
  assert.deepEqual(newsSays({ at: "failedLate", orderId: "order_A" }), { title: "That payment didn’t go through", line: "If money left your account, your bank sends it back." });
  for (const reason of ["fewLeft", "booked", "cancelled", "doorLate", undefined]) assert.deepEqual(newsSays({ at: "refunded", reason, amountPaise: 30797 }), { title: "₹307.97 refunded in full", line: `${refundWhy(reason)} ${REFUND_BANK}` });
  assert.equal(newsSays({ at: "refunded" })!.title, "Refunded in full");
  // A refund's words are the contract's: none is typed on this page
  const dir = new URL("./app/(new)/_book/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x) && x !== "next.ts")) assert.doesNotMatch(readFileSync(new URL(f, dir), "utf8"), /working days/, f);
  // The API's own words for a signature that doesn't match
  const said = /"badSignature", "([^"]+)"/.exec(readFileSync(new URL("../../api/src/payments/routes.ts", import.meta.url), "utf8"))![1]!.replaceAll("'", "’");
  assert.equal(`${WAITS.signature.title}. ${WAITS.signature.line}`, said);
});

test("asking about a payment is an email with its number, and nothing else can get into it", () => {
  assert.equal(askAbout("order_Ab12"), "mailto:hello@heyorbit.in?subject=Payment%20order_Ab12");
  for (const no of [undefined, "", "pay_1", "order_A?body=x", "order_A&cc=x@y.z", "order_A\nx"]) assert.equal(askAbout(no), null, String(no));
});

test("a refusal without an order, a name that's taken and a code each have one place", () => {
  const t: Turn[] = [refused(409, { error: "couponEnded", message: "It's over." }), refused(409, { error: "teamTaken", message: "x" })];
  assert.deepEqual(t, [{ code: "It’s over." }, { news: { at: "team" } }]);
  assert.equal(newsSays({ at: "few", left: 1, message: "Only 1 left" }), null);
});
