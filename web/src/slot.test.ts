import assert from "node:assert/strict";
import { test } from "node:test";
import { type MySlot, PAYMENT_STATUSES, type PayOrder, type StationRow, type Verified } from "@orbit/contract";
import { CONFIRMING, FAILED_LATE } from "./app/(flow)/event/[slug]/book/next.ts";
import { onLeave, leaving } from "./app/(flow)/leave.ts";
import { forget, remember, remembered } from "./app/(home)/h/[slug]/held.ts";
import { letGo, look, paidFor } from "./app/(flow)/h/[slug]/book/[claim]/look.ts";
import { cancelLine, canHoldAgain, canLetGo, canPay, clock, doOf, ended, isClear, leftMs, lineOf, mathOf, mineAfter, type Money, moneyOf, sameTerms, sentBack, type Shows, spoken, stateOf, STATUS, tried, WAITS } from "./app/(flow)/h/[slug]/book/[claim]/slot.ts";
import { statusOf, verifyPaid } from "./app/(flow)/pay.ts";
import type { Refusal } from "./app/(home)/h/[slug]/venue.ts";
import type { Result } from "./session.ts";

// What a held or booked slot's page says (WEB52) and how it's paid for (WEB53), from the API's answers alone.

const slot = (x: Partial<MySlot> = {}): MySlot => ({
  id: "c", stationId: "s", start: "2026-12-19T14:30:00.000Z", end: "2026-12-19T16:30:00.000Z", count: 1, status: "held", qr: null, code: null,
  now: "2026-12-17T06:30:00.000Z", holdEndsAt: "2026-12-17T06:40:00.000Z", letGo: false, noShow: false,
  station: { name: "5-a-side football", unit: "pitch", whole: true }, totalPaise: 0, order: null, paid: null, cancelUntil: null, ...x,
});
const over = { holdEndsAt: "2026-12-17T06:30:00.000Z" }; // to the millisecond: it ends at that instant, not after it
const order = { orderId: "order_1", amountPaise: 247200 };

test("stateOf: every status, and a hold live, over or let go", () => {
  assert.equal(stateOf(slot()), "held");
  assert.equal(stateOf(slot(over)), "lapsed");
  assert.equal(stateOf(slot({ ...over, letGo: true })), "letGo");
  assert.equal(stateOf(slot({ status: "paid", holdEndsAt: null })), "booked");
  assert.equal(stateOf(slot({ status: "checked_in", holdEndsAt: null })), "in");
  assert.equal(stateOf(slot({ status: "released", noShow: true })), "noShow");
  assert.equal(stateOf(slot({ status: "released" })), "cancelled");
  assert.equal(stateOf(slot({ status: "refunded" })), "refunded");
  assert.equal(stateOf(slot({ ...over, letGo: true, paid: { amountPaise: 1, feePaise: 0, backPaise: 0, askedBackPaise: 1 } })), "sentBack");
  assert.equal(STATUS.held, undefined);
  assert.equal(STATUS.noShow, "Released as a no-show");
});

const MONEY: Money[] = ["clear", "failed", "asking", "pending", "confirming", "signedOut", "unknown"];
const unclear = MONEY.filter((m) => !isClear(m));
const back = { amountPaise: 247200, feePaise: 7200, backPaise: 0, askedBackPaise: 247200 };

test("ended: nothing was charged only when the API says so", () => {
  const again = "Hold it again while it’s free.";
  const priced = { ...over, totalPaise: 240000 };
  assert.equal(ended(slot(), "clear"), null);
  assert.deepEqual(ended(slot(over), "clear"), { title: "The hold ran out", line: again });
  assert.deepEqual(ended(slot({ ...over, letGo: true }), "clear"), { title: "This hold was let go", line: again });
  assert.equal(ended(slot(priced), "clear")!.line, `Nothing was charged. ${again}`);
  assert.equal(ended(slot({ ...priced, order }), "failed")!.line, `${FAILED_LATE[1]} ${again}`);
  for (const m of unclear) assert.equal(ended(slot({ ...priced, order }), m)!.line, undefined, m);
  assert.equal(ended(slot({ ...priced, paid: back }), "clear"), null); // sent back: said by sentBack
  assert.equal(ended(slot({ ...over, now: "2026-12-19T14:30:00.000Z" }), "clear")!.line, undefined); // it has started
});

test("pay, let go and hold again only while no money may be on its way", () => {
  const priced = slot({ totalPaise: 240000, order });
  for (const m of MONEY) {
    assert.equal(canPay(priced, m), isClear(m), m);
    assert.equal(canLetGo(priced, m), isClear(m), m);
    assert.equal(canHoldAgain({ ...priced, ...over }, m), isClear(m), m);
    assert.equal(!!WAITS[m], !isClear(m) && m !== "asking", m); // and it always says why
  }
  assert.equal(canPay(slot(), "clear"), false); // free: Book slot
  assert.equal(canPay({ ...priced, ...over }, "clear"), false);
  assert.equal(canPay({ ...priced, paid: back }, "clear"), false); // back already, though the hold still runs
  assert.equal(canLetGo(slot(over), "clear"), false);
  assert.equal(canLetGo(slot({ status: "paid", holdEndsAt: null }), "clear"), false);
  assert.equal(canHoldAgain(slot({ ...over, now: "2026-12-19T15:00:00.000Z" }), "clear"), false);
});

// Every slot not booked yet, with every answer about its money, every refusal and every way a read can go.
test("what it offers: always a way on, and never Pay, Let go or Hold again with money on its way", () => {
  const refusals: (Refusal | null)[] = [null, ...(["kept", "full", "closed", "again"] as const).map((no) => ({ no, title: `refused ${no}` }))];
  const slots = [0, 240000].flatMap((totalPaise) => [
    slot({ totalPaise }), slot({ totalPaise, order }), slot({ ...over, totalPaise }), slot({ ...over, totalPaise, order }), slot({ ...over, letGo: true, totalPaise, order }),
    slot({ ...over, totalPaise, order, now: "2026-12-19T15:00:00.000Z" }), slot({ totalPaise, order, paid: back }), slot({ ...over, totalPaise, order, paid: back }),
  ]);
  let n = 0;
  for (const s of slots)
    for (const money of MONEY)
      for (const say of refusals)
        for (const no of refusals)
          for (const [failed, order, asking] of [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [!!(i & 1), !!(i & 2), !!(i & 4)])) {
            const x: Shows = { slot: s, money, say, no, failed, order, asking };
            const [what, line, state] = [doOf(x), lineOf(x), stateOf(s)];
            const at = JSON.stringify({ state, price: s.totalPaise, money, say: say?.no, no: no?.no, failed, order, asking, what });
            n++;
            if (!isClear(money) && money !== "asking") assert.ok(!["pay", "book", "again"].includes(what!), at);
            if (what === "pay") assert.ok(state === "held" && s.totalPaise > 0, at);
            if (state === "sentBack") assert.ok(what === "another" && /refunded in full/.test(line!.title), at);
            // Nothing to press only until the first answer, or where the venue takes none now
            if (what === null) assert.ok(money === "asking" || (say ?? no)?.no === "closed", at);
            // Pay is there but off only until the first answer; a page with no order and none coming says why
            if (what === "pay" && !order) assert.ok(asking || money === "asking", at);
            if (WAITS[money] && !failed && state !== "sentBack") assert.equal(what, money === "signedOut" ? "signIn" : "check", at);
            if (what === "retry" || what === "check" || what === "signIn") assert.ok(line, at);
            if (/^Nothing was charged/.test(line?.line ?? "")) assert.equal(money, "clear", at);
          }
  assert.equal(n, 2 * 8 * 7 * 5 * 5 * 8);
});

test("what it offers, one by one", () => {
  const live = slot({ totalPaise: 240000, order });
  const lapsed = { ...live, ...over };
  const kept: Refusal = { no: "kept", title: "Paying isn’t working right now." };
  const closed: Refusal = { no: "closed", title: "Not taking bookings right now" };
  const cases: [Shows, string | null, string | undefined][] = [
    [{ slot: slot(), money: "clear" }, "book", undefined],
    [{ slot: live, money: "clear", order: true }, "pay", undefined],
    [{ slot: live, money: "failed", order: true }, "pay", undefined],
    [{ slot: { ...live, order: null }, money: "clear", asking: true }, "pay", undefined],
    [{ slot: { ...live, order: null }, money: "clear" }, "retry", "Can’t reach Orbit right now"], // the first read failed
    [{ slot: live, money: "unknown" }, "check", "We couldn’t check your payment"], // the same, with an order on it
    [{ slot: { ...live, order: null }, money: "clear", no: kept }, "retry", kept.title],
    [{ slot: live, money: "clear", order: true, no: closed }, "retry", closed.title],
    [{ slot: lapsed, money: "clear", say: closed }, null, closed.title],
    [{ slot: live, money: "pending", order: true }, "check", "Waiting for your UPI app"],
    [{ slot: live, money: "signedOut", order: true }, "signIn", "Confirming your payment"],
    [{ slot: lapsed, money: "clear" }, "again", "The hold ran out"],
    [{ slot: lapsed, money: "clear", say: { no: "full", title: "That time just filled up" } }, "another", "That time just filled up"],
    [{ slot: { ...lapsed, now: "2026-12-19T15:00:00.000Z" }, money: "clear" }, "another", "The hold ran out"],
    [{ slot: live, money: "clear", order: true, failed: true }, "retry", "Couldn’t check your hold"],
    [{ slot: { ...lapsed, paid: back }, money: "unknown", why: "full" }, "another", "₹2,472 refunded in full"],
  ];
  for (const [x, what, title] of cases) {
    assert.equal(doOf(x), what, title);
    assert.equal(lineOf(x)?.title, title);
  }
});

const ok = <T,>(data: T): Result<T> => ({ ok: true, data });
const says = (status: Verified["status"], reason?: string) => ok<Verified>({ status, bookingId: null, reason });
const no = (status: number, error: string): Result<never> => ({ ok: false, status, error: { error, message: `Said ${error}.` } });

test("moneyOf: every status the API sends, after checkout said paid and after it closed", () => {
  const closed: Record<Verified["status"], string> = { created: "clear", expired: "clear", failed: "failed", pending: "pending", confirming: "confirming", paid: "settled", refundPending: "settled", refunded: "settled" };
  const paid: typeof closed = { ...closed, created: "confirming", pending: "confirming", expired: "confirming" };
  for (const s of [...PAYMENT_STATUSES, "confirming", "pending"] as const) {
    assert.equal(moneyOf(says(s), false), closed[s], `closed, ${s}`);
    assert.equal(moneyOf(says(s), true), paid[s], `paid, ${s}`);
  }
  for (const r of [no(0, "offline"), no(429, "tooMany"), no(502, "paymentsDown"), no(503, "paymentsOff"), no(404, "notFound")]) {
    assert.equal(moneyOf(r, false), "unknown");
    assert.equal(moneyOf(r, true), "confirming");
  }
  assert.equal(moneyOf(says("new" as "paid"), false), "confirming"); // one this page doesn't know is never clear
});

test("tried: Book's words, only when nothing was taken", () => {
  assert.deepEqual(tried(says("created"), false), ["Payment not completed", "Nothing was charged."]);
  assert.deepEqual(tried(says("failed"), false), ["Payment failed", "Try again, or pay another way."]);
  assert.deepEqual(tried(says("failed"), true), FAILED_LATE);
  for (const s of ["pending", "confirming", "paid", "refunded"] as const) assert.equal(tried(says(s), false), null, s);
  for (const s of ["created", "expired"] as const) assert.equal(tried(says(s), true), null, s); // checkout said paid
  assert.equal(tried(no(502, "paymentsDown"), false), null);
});

test("sentBack: how much, why, and when", () => {
  const bank = "Your bank usually shows it in 5–7 working days.";
  assert.deepEqual(sentBack(247200, "full"), ["₹2,472 refunded in full", `Your hold ran out before the payment landed, and the time was taken. ${bank}`]);
  for (const r of [undefined, ""]) assert.deepEqual(sentBack(247200, r), ["₹2,472 refunded in full", bank]); // not told why: no cause is given
  assert.equal(sentBack(247200, "booked")[1], `That slot was already yours. ${bank}`);
  assert.equal(sentBack(247200, "demo")[1], `This is a demo for app review. ${bank}`);
  assert.equal(sentBack(247200, "notFound")[1], `We couldn’t book that slot. ${bank}`);
});

const orderOf = (x: Partial<PayOrder> = {}): PayOrder => ({
  orderId: "order_1", amountPaise: 247200, keyId: "k", already: false, breakdown: { pricePaise: 240000, feePaise: 7200, feeIncluded: false, amountPaise: 247200 }, ...x,
});

test("cancelLine: the venue's own time, and what comes back", () => {
  const at = { now: "2026-12-17T06:30:00.000Z", cancelUntil: "2026-12-19T12:30:00.000Z" };
  assert.equal(cancelLine(at, orderOf()), "Cancel until 6 PM on Sat 19 Dec and ₹2,400 comes back.");
  assert.equal(cancelLine({ ...at, now: "2026-12-19T06:30:00.000Z" }, orderOf()), "Cancel until 6 PM today and ₹2,400 comes back.");
  assert.equal(cancelLine({ ...at, cancelUntil: null }, orderOf()), "This slot can’t be cancelled, as it starts soon.");
  // The order doesn't say what the fee inside the price is, so no amount is promised
  const inside = orderOf({ amountPaise: 240000, breakdown: { pricePaise: 240000, feePaise: 0, feeIncluded: true, amountPaise: 240000 } });
  assert.equal(cancelLine(at, inside), "Cancel until 6 PM on Sat 19 Dec and your money comes back, less the booking fee.");
});

test("sameTerms: another amount or cancel time isn't paid unseen", () => {
  const was = { order: orderOf(), cancelUntil: "a" };
  assert.equal(sameTerms(was, { order: orderOf({ orderId: "order_2", already: true }), cancelUntil: "a" }), true);
  assert.equal(sameTerms(was, { order: orderOf({ amountPaise: 250000 }), cancelUntil: "a" }), false);
  assert.equal(sameTerms(was, { order: orderOf(), cancelUntil: null }), false);
});

test("mathOf: only maths that comes to the price", () => {
  const st = { id: "s", pricePaise: 120000, offPeak: null, coopPaise: null } as StationRow;
  assert.equal(mathOf(slot(), st, 240000), "2 hours × ₹1,200");
  assert.equal(mathOf(slot({ count: 3, station: { name: "Gaming PC", unit: "PC", whole: false } }), st, 720000), "2 hours × 3 PCs × ₹1,200");
  assert.equal(mathOf(slot(), st, 250000), undefined); // the price has changed since
  assert.equal(mathOf(slot(), { ...st, offPeak: { from: 0, to: 21, weekdays: false, pricePaise: 100000 } }, 220000), undefined); // two rates
  assert.equal(mathOf(slot(), undefined, 240000), undefined);
});

// ---------- Every money case (plan NB33), through what the page asks, against an API of a few lines ----------

const HOST = "11111111-1111-4111-8111-111111111111";
const CLAIM = "22222222-2222-4222-8222-222222222222";
const PAID = { paymentId: "pay_1", signature: "a".repeat(64) };
/** `slots`: what each read of the hold answers, the last again and again; the same for `status`, or by order. */
function api(x: { slots: (MySlot | Result<never> | null)[]; status?: (Result<Verified> | null)[] | Record<string, Result<Verified>>; pay?: Result<PayOrder> | null; verify?: Result<Verified> | null }) {
  const log: string[] = [];
  const next = <T,>(l: T[]) => (l.length > 1 ? l.shift()! : l[0]!);
  const call = async (method: string, path: string) => {
    const what = path.endsWith("/verify") ? "verify" : path.startsWith("/payments/") ? `status ${path.slice(10)}` : path.endsWith("/pay") ? "pay" : method === "DELETE" ? "drop" : "read";
    log.push(what);
    if (what === "verify") return x.verify;
    if (what === "pay") return x.pay;
    if (what === "drop") return ok(null);
    if (what === "read") {
      const s = next(x.slots);
      return s && !("ok" in s) ? ok(s) : s;
    }
    return Array.isArray(x.status) ? next(x.status) : x.status![path.slice(10)];
  };
  return { call: call as Parameters<typeof look>[0], log };
}
const live = slot({ totalPaise: 240000 });
const withOrder = { ...live, order };
const lapsed = { ...withOrder, ...over };
const booked = { ...withOrder, status: "paid" as const, holdEndsAt: null, qr: "q", code: "R4HN9WQC", paid: { ...back, askedBackPaise: 0 } };
const refunded = { ...lapsed, paid: back };

test("a priced hold: its order is asked for; a free or finished one's never is", async () => {
  const a = api({ slots: [live], pay: ok(orderOf()) });
  const r = await look(a.call, HOST, CLAIM);
  assert.ok(r && "slot" in r && r.order?.amountPaise === 247200 && r.money === "clear" && r.slot.order?.orderId === "order_1");
  assert.deepEqual(a.log, ["read", "pay"]);
  for (const s of [slot(), booked, { ...live, ...over }]) {
    const b = api({ slots: [s] });
    await look(b.call, HOST, CLAIM);
    assert.deepEqual(b.log, ["read"]);
  }
});

test("an open order is asked about before another is made, and offered only when nothing was taken", async () => {
  for (const s of ["created", "failed", "expired"] as const) {
    const a = api({ slots: [withOrder], status: [says(s)], pay: ok(orderOf({ already: true })) });
    const r = await look(a.call, HOST, CLAIM);
    assert.ok(r && "slot" in r && r.order, s);
    assert.deepEqual(a.log, ["read", "status order_1", "pay"]);
  }
  for (const [p, m] of [[says("pending"), "pending"], [says("confirming"), "confirming"], [no(502, "paymentsDown"), "unknown"], [no(429, "tooMany"), "unknown"]] as const) {
    const a = api({ slots: [withOrder], status: [p] });
    const r = await look(a.call, HOST, CLAIM);
    assert.ok(r && "slot" in r && !r.order && r.money === m, m);
    assert.deepEqual(a.log, ["read", "status order_1"]); // no second order beside it
  }
  // Another tab made one between the read and the ask
  const b = api({ slots: [live], status: [says("pending")], pay: ok(orderOf({ orderId: "order_2", already: true })) });
  const r = await look(b.call, HOST, CLAIM);
  assert.ok(r && "slot" in r && !r.order && r.money === "pending");
  assert.equal(b.log.at(-1), "status order_2");
});

test("Pay after the hold ran out, or was held again in a second tab: refused, and drawn as run out", async () => {
  const a = api({ slots: [live, { ...live, ...over }], pay: no(409, "notHeld") });
  const r = await look(a.call, HOST, CLAIM);
  assert.ok(r && "slot" in r && !r.order && !r.no);
  assert.deepEqual(ended(r.slot, r.money), { title: "The hold ran out", line: "Nothing was charged. Hold it again while it’s free." });
});

test("the venue pauses, payments are off or Razorpay is down: the reason, no order, the hold stays", async () => {
  for (const [p, n] of [[no(409, "hostClosed"), "closed"], [no(503, "paymentsOff"), "kept"], [no(502, "paymentsDown"), "kept"], [no(0, "offline"), "kept"]] as const) {
    const r = await look(api({ slots: [live], pay: p }).call, HOST, CLAIM);
    assert.ok(r && "slot" in r && !r.order && r.no?.no === n && stateOf(r.slot) === "held", n);
  }
});

test("a try that failed is still said when no order comes after it", async () => {
  const failed = ["Payment failed", "Try again, or pay another way."];
  for (const x of [{ slots: [withOrder], pay: no(502, "paymentsDown") }, { slots: [lapsed] }]) {
    const r = await paidFor(api({ ...x, status: [says("failed")] }).call, HOST, CLAIM, "order_1", null);
    assert.ok(r && "slot" in r && !r.order);
    assert.deepEqual(r.tried, failed);
  }
});

test("Pay refused though the hold still reads as live: the API's words, and another time", async () => {
  const r = await look(api({ slots: [live], pay: no(409, "notHeld") }).call, HOST, CLAIM);
  assert.ok(r && "slot" in r && r.no?.no === "again");
  assert.equal(doOf({ slot: r.slot, money: r.money, no: r.no }), "another");
});

test("the price changes during a hold: the new order's total", async () => {
  const r = await look(api({ slots: [withOrder], status: [says("created")], pay: ok(orderOf({ orderId: "order_2", amountPaise: 309000 })) }).call, HOST, CLAIM);
  assert.ok(r && "slot" in r && r.order?.amountPaise === 309000 && !sameTerms({ order: orderOf(), cancelUntil: null }, { order: r.order, cancelUntil: null }));
});

test("the hold runs out with a UPI request open: waiting, never nothing was charged", async () => {
  const r = await look(api({ slots: [lapsed], status: [says("pending")] }).call, HOST, CLAIM);
  assert.ok(r && "slot" in r && r.money === "pending" && !canHoldAgain(r.slot, r.money));
  assert.doesNotMatch(ended(r.slot, r.money)!.line ?? "", /charged/);
});

test("money lands late: booked with its code if the slot's free, else all of it back", async () => {
  const a = api({ slots: [lapsed, booked], status: [says("paid")] });
  const r = await look(a.call, HOST, CLAIM);
  assert.ok(r && "slot" in r && stateOf(r.slot) === "booked" && r.slot.code);
  assert.deepEqual(a.log, ["read", "status order_1", "read"]);
  const b = await look(api({ slots: [lapsed, refunded], status: [says("refundPending", "full")] }).call, HOST, CLAIM);
  assert.ok(b && "slot" in b && stateOf(b.slot) === "sentBack" && b.back === "full");
});

test("another tab's order made since the read: offered only when nothing was taken on it", async () => {
  for (const [p, open] of [["created", true], ["failed", true], ["pending", false], ["confirming", false]] as const) {
    const a = api({ slots: [live], status: [says(p)], pay: ok(orderOf({ orderId: "order_2", already: true })) });
    const r = await look(a.call, HOST, CLAIM);
    assert.ok(r && "slot" in r && !!r.order === open && isClear(r.money) === open, p);
    assert.deepEqual(a.log, ["read", "pay", "status order_2"]);
  }
  // Refused, as that tab's hold or order got there first: its order isn't known to be clear
  const r = await look(api({ slots: [live, { ...lapsed, order: { ...order, orderId: "order_2" } }], pay: no(409, "notHeld") }).call, HOST, CLAIM);
  assert.ok(r && "slot" in r && r.money === "unknown" && r.on === "order_2" && !canHoldAgain(r.slot, r.money));
});

test("the price changes in another tab while this one's money is on its way: the newer order is never offered", async () => {
  const newer = { ...withOrder, order: { orderId: "order_2", amountPaise: 309000 } };
  for (const [p, paid, m] of [["confirming", true, "confirming"], ["created", true, "confirming"], ["expired", true, "confirming"], ["pending", false, "pending"]] as const) {
    const a = api({ slots: [newer], status: { order_1: says(p), order_2: says("created") }, pay: ok(orderOf({ orderId: "order_2", already: true })) });
    const r = await look(a.call, HOST, CLAIM, { orderId: "order_1", paid });
    assert.ok(r && "slot" in r && r.money === m && r.on === "order_1" && !r.order, p);
    assert.ok(!a.log.includes("pay"));
  }
  // The other way round: this one's is clear, the newer one is being paid
  const b = await look(api({ slots: [newer], status: { order_1: says("expired"), order_2: says("pending") } }).call, HOST, CLAIM, { orderId: "order_1", paid: false });
  assert.ok(b && "slot" in b && b.money === "pending" && b.on === "order_2" && !b.order);
  // This one was said to be paid and failed, the newer one is clear: only the first is held to that word, and it's what's said
  const d = await look(api({ slots: [newer], status: { order_1: says("failed"), order_2: says("created") }, pay: ok(orderOf({ orderId: "order_2", already: true })) }).call, HOST, CLAIM, { orderId: "order_1", paid: true });
  assert.ok(d && "slot" in d && d.order?.orderId === "order_2" && d.money === "failed" && d.tried === FAILED_LATE);
  // Both clear: the newer one
  const c = await look(api({ slots: [newer], status: { order_1: says("failed"), order_2: says("created") }, pay: ok(orderOf({ orderId: "order_2", amountPaise: 309000, already: true })) }).call, HOST, CLAIM, { orderId: "order_1", paid: false });
  assert.ok(c && "slot" in c && c.order?.orderId === "order_2" && c.money === "failed");
});

test("checkout said paid: booked though there's no booking id; confirming until then, and never clear by itself", async () => {
  const a = api({ slots: [booked], verify: says("paid"), status: [says("paid")] });
  const r = await paidFor(a.call, HOST, CLAIM, "order_1", PAID);
  assert.ok(r && "slot" in r && stateOf(r.slot) === "booked" && r.slot.code && r.back === undefined);
  assert.deepEqual(a.log, ["verify", "read", "status order_1"]);
  // Whatever verify came to, and whatever the order reads as after but failed, it waits, and no order is asked for
  for (const v of [says("confirming"), no(0, "offline"), no(500, "server"), no(429, "tooMany")])
    for (const p of [says("created"), says("confirming"), says("pending"), no(0, "offline"), no(502, "paymentsDown")]) {
      const b = api({ slots: [withOrder], verify: v, status: [p] });
      const w = await paidFor(b.call, HOST, CLAIM, "order_1", PAID);
      assert.ok(w && "slot" in w && w.money === "confirming" && w.on === "order_1" && !w.tried && !w.order);
      assert.ok(!b.log.includes("pay"));
    }
  assert.equal(WAITS.confirming, CONFIRMING);
  // Paid, but the slot doesn't show it yet, or can't be read again
  for (const again of [withOrder, no(0, "offline")]) {
    const w = await paidFor(api({ slots: [withOrder, again], verify: says("paid"), status: [says("paid")] }).call, HOST, CLAIM, "order_1", PAID);
    assert.ok(w && "slot" in w && w.money === "confirming" && !w.order);
  }
  assert.equal(await paidFor(api({ slots: [no(0, "offline")], verify: says("paid") }).call, HOST, CLAIM, "order_1", PAID), null); // the page keeps "Confirming"
  // Check again: still waits while Razorpay shows nothing on the order it said was paid, until it says it failed
  const again = await look(api({ slots: [withOrder], status: [says("created")] }).call, HOST, CLAIM, { orderId: "order_1", paid: true });
  assert.ok(again && "slot" in again && again.money === "confirming" && !again.order);
  const late = await look(api({ slots: [withOrder], status: [says("failed")], pay: ok(orderOf()) }).call, HOST, CLAIM, { orderId: "order_1", paid: true });
  assert.ok(late && "slot" in late && late.order && late.tried === FAILED_LATE);
});

test("the order a page paid on is followed until it's clear, and as unpaid once its signature didn't match", () => {
  const mine = { orderId: "order_1", paid: true };
  assert.equal(mineAfter(null, { money: "pending", on: "order_1" }), null);
  for (const m of MONEY) assert.deepEqual(mineAfter(mine, { money: m, on: isClear(m) ? undefined : "order_1" }), isClear(m) ? null : mine, m);
  assert.deepEqual(mineAfter(mine, { money: "clear", on: "order_1" }), mine); // booked on another, this one still on its way
  assert.deepEqual(mineAfter(mine, { money: "unknown", on: "order_1", said: false }), { orderId: "order_1", paid: false });
  assert.deepEqual(mineAfter(mine, { money: "confirming", on: "order_1", said: true }), mine);
});

test("booked on another order while this page's is on its way: followed till it's back", async () => {
  const mine = { orderId: "order_2", paid: true };
  for (const p of [says("confirming"), says("created"), says("expired"), no(502, "paymentsDown"), null]) {
    const r = await look(api({ slots: [booked], status: [p] }).call, HOST, CLAIM, mine);
    assert.ok(r && "slot" in r && r.money === "clear" && r.on === "order_2" && r.back === undefined);
  }
  for (const p of [says("paid"), says("failed"), says("refunded", "booked")]) {
    const r = await look(api({ slots: [booked], status: [p] }).call, HOST, CLAIM, mine);
    assert.ok(r && "slot" in r && r.on === undefined);
  }
});

test("paid twice: booked, and the second one said to be back, then or on Check again", async () => {
  const x = { slots: [booked], verify: says("refundPending", "booked"), status: { order_2: says("refundPending", "booked") } };
  for (const r of [await paidFor(api(x).call, HOST, CLAIM, "order_2", PAID), await look(api(x).call, HOST, CLAIM, { orderId: "order_2", paid: true })])
    assert.ok(r && "slot" in r && stateOf(r.slot) === "booked" && r.back === "booked");
});

test("a signature that doesn't match: where the order stands decides, not that", async () => {
  const at = async (p: Result<Verified>) => {
    const a = api({ slots: [withOrder], verify: no(400, "badSignature"), status: [p], pay: ok(orderOf({ already: true })) });
    const r = await paidFor(a.call, HOST, CLAIM, "order_1", PAID);
    assert.ok(r && "slot" in r);
    assert.deepEqual(a.log.slice(0, 3), ["verify", "read", "status order_1"]);
    assert.equal(r.said, false); // and the page stops taking it as paid
    return [r.money, r.tried?.[0], !!r.order];
  };
  const good = await paidFor(api({ slots: [withOrder], verify: says("confirming"), status: [says("created")] }).call, HOST, CLAIM, "order_1", PAID);
  assert.ok(good && "slot" in good && good.said === true);
  // The same when the hold can't be read, or the session has ended
  const lost = { verify: no(400, "badSignature") };
  assert.deepEqual(await paidFor(api({ ...lost, slots: [no(0, "offline")] }).call, HOST, CLAIM, "order_1", PAID), { money: "unknown", on: "order_1", said: false });
  assert.deepEqual(await paidFor(api({ ...lost, slots: [null] }).call, HOST, CLAIM, "order_1", PAID), { money: "signedOut", on: "order_1", said: false });
  assert.deepEqual(await at(says("confirming")), ["confirming", undefined, false]);
  assert.deepEqual(await at(no(502, "paymentsDown")), ["unknown", undefined, false]);
  assert.deepEqual(await at(says("created")), ["clear", "Payment not completed", true]);
});

test("checkout closed: not completed, failed, still open, or not known", async () => {
  const closed = async (p: Result<Verified>) => {
    const r = await paidFor(api({ slots: [withOrder], status: [p], pay: ok(orderOf({ orderId: "order_1", already: true })) }).call, HOST, CLAIM, "order_1", null);
    assert.ok(r && "slot" in r);
    return [r.money, r.tried?.[0], !!r.order];
  };
  assert.deepEqual(await closed(says("created")), ["clear", "Payment not completed", true]);
  assert.deepEqual(await closed(says("failed")), ["failed", "Payment failed", true]);
  assert.deepEqual(await closed(says("pending")), ["pending", undefined, false]);
  assert.deepEqual(await closed(no(502, "paymentsDown")), ["unknown", undefined, false]);
  // Closed, though the money had gone
  const r = await paidFor(api({ slots: [withOrder, booked], status: [says("paid")] }).call, HOST, CLAIM, "order_1", null);
  assert.ok(r && "slot" in r && stateOf(r.slot) === "booked");
});

test("signed out: after paying it's said, whenever it happens, else off to sign in", async () => {
  const said = { money: "signedOut", on: "order_1", said: true };
  const out = api({ slots: [null], status: [null], verify: null });
  assert.deepEqual(await paidFor(out.call, HOST, CLAIM, "order_1", PAID), said);
  assert.deepEqual(await paidFor(api({ slots: [null], verify: says("paid") }).call, HOST, CLAIM, "order_1", PAID), said); // verified, then the session ended
  assert.deepEqual(await paidFor(api({ slots: [withOrder, null], verify: says("paid"), status: [says("paid")] }).call, HOST, CLAIM, "order_1", PAID), said);
  assert.deepEqual(await paidFor(api({ slots: [withOrder], verify: says("confirming"), status: [null] }).call, HOST, CLAIM, "order_1", PAID), said);
  assert.deepEqual(await paidFor(out.call, HOST, CLAIM, "order_1", null), { out: true });
  assert.deepEqual(await look(out.call, HOST, CLAIM), { out: true });
  assert.deepEqual(await look(api({ slots: [live], pay: null }).call, HOST, CLAIM), { out: true });
  assert.match(WAITS.signedOut![1], /Sign in to see your booking\.$/);
});

test("let go: never with money on its way, whatever the page thought", async () => {
  const drop = async (s: MySlot, p?: Result<Verified>) => {
    const a = api({ slots: [s], status: p && [p] });
    return [await letGo(a.call, HOST, CLAIM), a.log.includes("drop")];
  };
  assert.deepEqual(await drop(live), [{ gone: true }, true]);
  for (const s of ["created", "failed", "expired"] as const) assert.deepEqual(await drop(withOrder, says(s)), [{ gone: true }, true], s);
  for (const p of [says("pending"), says("confirming"), says("paid"), says("refunded"), no(502, "paymentsDown")]) assert.deepEqual(await drop(withOrder, p), [{ stale: true }, false]);
  assert.deepEqual(await drop(booked), [{ stale: true }, false]);
  assert.deepEqual(await drop({ ...live, ...over }), [{ gone: true }, false]);
  assert.deepEqual(await letGo(api({ slots: [withOrder], status: [null] }).call, HOST, CLAIM), { out: true });
  assert.deepEqual(await drop({ ...live, order: { orderId: "not one", amountPaise: 1 } }), [{ stale: true }, false]); // never asked about, so never clear
});

test("only ids written as Razorpay's and Orbit's go into a path", async () => {
  for (const id of ["", "order_", "order_1/../x", "order_1?x", "pay_1", "order_" + "a".repeat(41)]) {
    const a = api({ slots: [withOrder], status: [says("created")] });
    assert.equal(await statusOf(a.call, id), "bad", id);
    assert.equal(await verifyPaid(a.call, id, PAID), "bad", id);
    assert.deepEqual(a.log, []);
  }
  for (const p of [{ ...PAID, paymentId: "x" }, { ...PAID, signature: "A".repeat(64) }, undefined as unknown as typeof PAID]) {
    const a = api({ slots: [withOrder], status: [says("created")] });
    await verifyPaid(a.call, "order_1", p);
    assert.deepEqual(a.log, ["status order_1"]); // asked where it stands instead
  }
  const a = api({ slots: [withOrder] });
  assert.deepEqual(await look(a.call, HOST, "x"), { gone: true });
  const junk = await look(api({ slots: [live] }).call, HOST, CLAIM, { orderId: "order_1/../me", paid: false }); // never asked, never clear
  assert.ok(junk && "slot" in junk && junk.money === "unknown" && !junk.order);
  assert.deepEqual(await paidFor(a.call, "x", CLAIM, "order_1", PAID), { gone: true });
  assert.deepEqual(a.log, []);
});

test("leftMs: from the API's two times, never below 0 or above what it said", () => {
  assert.equal(leftMs(slot(), 0), 600_000);
  assert.equal(leftMs(slot(), 18_000), 582_000);
  assert.equal(leftMs(slot(), 999_999), 0);
  assert.equal(leftMs(slot(), -5000), 600_000);
  assert.equal(leftMs(slot({ holdEndsAt: null }), 0), 0);
  assert.equal(clock(600_000), "10:00");
  assert.equal(clock(582_999), "9:42");
  assert.equal(clock(9_000), "0:09");
  assert.equal(clock(0), "0:00");
  assert.equal(spoken(582_000), "9 minutes 42 seconds");
  assert.equal(spoken(61_000), "1 minute 1 second");
  assert.equal(spoken(120_000), "2 minutes");
  assert.equal(spoken(0), "No time");
});

test("the remembered hold: one venue's, forgotten only by its own claim, and junk is none", () => {
  const kept = new Map<string, string>();
  const stub = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  Object.defineProperty(globalThis, "sessionStorage", { value: stub, configurable: true });
  try {
    const h = { slug: "kickoff", claim: "new", back: "?s=a" };
    remember(h);
    assert.deepEqual(remembered("kickoff"), h);
    assert.equal(remembered("other"), null);
    forget("kickoff", "old"); // an answer about the hold before it
    assert.deepEqual(remembered("kickoff"), h);
    forget("kickoff", "new");
    assert.equal(remembered("kickoff"), null);
    for (const junk of ["{", "null", "1", '{"slug":"kickoff"}', '{"slug":"kickoff","claim":1,"back":""}']) {
      kept.set("orbit.hold", junk);
      assert.equal(remembered("kickoff"), null, junk);
    }
  } finally {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  }
  assert.equal(remembered("kickoff"), null); // no storage at all
  assert.doesNotThrow(() => remember({ slug: "a", claim: "b", back: "" }));
});

test("the X's handler: a page that goes takes only its own with it", () => {
  const [f, g] = [() => {}, () => {}];
  const offF = onLeave(f);
  const offG = onLeave(g);
  offF();
  assert.equal(leaving(), g);
  offG();
  assert.equal(leaving(), null);
});
