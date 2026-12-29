import assert from "node:assert/strict";
import { test } from "node:test";
import type { MySlot } from "@orbit/contract";
import { onLeave, leaving } from "./app/(flow)/leave.ts";
import { forget, remember, remembered } from "./app/(home)/h/[slug]/held.ts";
import { canHoldAgain, canLetGo, clock, ended, leftMs, spoken, stateOf, STATUS } from "./app/(flow)/h/[slug]/book/[claim]/slot.ts";

// What a held or booked slot's page says (WEB52), from the API's answer alone.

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
  assert.equal(STATUS.held, undefined);
  assert.equal(STATUS.noShow, "Released as a no-show");
});

test("ended: nothing was charged only where that's known", () => {
  const again = "Hold it again while it’s free.";
  assert.equal(ended(slot()), null);
  assert.deepEqual(ended(slot(over)), { title: "The hold ran out", line: again });
  assert.deepEqual(ended(slot({ ...over, letGo: true })), { title: "This hold was let go", line: again });
  assert.equal(ended(slot({ ...over, totalPaise: 240000 }))!.line, "Nothing was charged.");
  assert.deepEqual(ended(slot({ ...over, letGo: true, totalPaise: 240000 })), { title: "This hold was let go", line: "Nothing was charged." });
  assert.equal(ended(slot({ ...over, totalPaise: 240000, order }))!.line, undefined);
  assert.equal(ended(slot({ ...over, totalPaise: 240000, paid: { amountPaise: 247200, feePaise: 7200, backPaise: 0, askedBackPaise: 247200 } }))!.line, undefined);
  assert.equal(ended(slot({ ...over, order }))!.line, again); // free now, an order from before
  assert.equal(ended(slot({ ...over, now: "2026-12-19T14:30:00.000Z" }))!.line, undefined); // it has started
});

test("hold again and let go only where they're safe", () => {
  assert.equal(canHoldAgain(slot(over)), true);
  assert.equal(canHoldAgain(slot({ ...over, totalPaise: 1 })), false);
  assert.equal(canHoldAgain(slot({ ...over, now: "2026-12-19T15:00:00.000Z" })), false);
  assert.equal(canLetGo(slot()), true);
  assert.equal(canLetGo(slot({ order })), false); // money may be on its way
  assert.equal(canLetGo(slot(over)), false);
  assert.equal(canLetGo(slot({ status: "paid", holdEndsAt: null })), false);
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
