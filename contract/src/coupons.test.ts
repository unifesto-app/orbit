import { test } from "node:test";
import assert from "node:assert/strict";
import { couponPrice, EditCoupon, NewCoupon } from "./coupons.ts";
import { feeTerms, PayRequest } from "./money.ts";

const pct = (percent: number) => ({ percent, offPaise: null });
const off = (offPaise: number) => ({ percent: null, offPaise });

test("couponPrice: a percent rounds half up, and a price is free or at least ₹1", () => {
  assert.equal(couponPrice(39_900, pct(20)), 31_920);
  assert.equal(couponPrice(12_350, pct(1)), 12_226); // 123.5 paise off is 124
  assert.equal(couponPrice(12_349, pct(1)), 12_226); // 123.49 is 123
  assert.equal(couponPrice(39_900, off(10_000)), 29_900);
  assert.deepEqual([couponPrice(39_900, pct(100)), couponPrice(39_900, off(39_900)), couponPrice(39_900, off(50_000))], [0, 0, 0]);
  assert.deepEqual([couponPrice(1_000, pct(99)), couponPrice(150, off(100)), couponPrice(100, pct(99)), couponPrice(100, pct(1))], [100, 100, 100, 100]);
  for (let p = 100; p < 2_000; p += 7)
    for (let n = 1; n <= 100; n++) {
      const left = couponPrice(p, pct(n));
      assert.ok(n === 100 ? left === 0 : left >= 100 && left <= p, `${p} at ${n}%: ${left}`);
    }
});

test("the plan's sums: ₹399 × 2 with 20% off, on each plan", () => {
  const rows = ([["5+0", false], ["3+2", false], ["5+0", true], ["3+2", true]] as const).map(([plan, included]) => {
    const t = feeTerms(couponPrice(39_900, pct(20)), 2, plan, included);
    const host = t.pricePaise - t.commissionPaise - (included ? t.buyerFeePaise : 0);
    assert.equal(host + t.buyerFeePaise + t.commissionPaise, t.amountPaise);
    return [t.buyerFeePaise, t.amountPaise, t.commissionPaise, host];
  });
  assert.deepEqual(rows, [[3_192, 67_032, 0, 63_840], [1_916, 65_756, 1_276, 62_564], [3_040, 63_840, 0, 60_800], [1_860, 63_840, 1_240, 60_740]]);
});

test("NewCoupon, EditCoupon and PayRequest.coupon", () => {
  const id = "0b8f6f0e-1111-4111-8111-111111111111";
  assert.deepEqual(NewCoupon.parse({ code: " roast20 ", percent: 20 }), { code: "ROAST20", percent: 20, uses: null, endsAt: null, tickets: null, later: false });
  for (const bad of [
    { code: "ROAST20" }, { code: "ROAST20", percent: 20, offPaise: 10_000 }, { code: "ABC", percent: 20 }, { code: "A".repeat(21), percent: 20 }, { code: "ROAST-20", percent: 20 },
    { code: "ROAST20", percent: 0 }, { code: "ROAST20", percent: 101 }, { code: "ROAST20", percent: 12.5 }, { code: "ROAST20", offPaise: 150 }, { code: "ROAST20", offPaise: 0 },
    { code: "ROAST20", percent: 20, uses: 0 }, { code: "ROAST20", percent: 20, tickets: [] }, { code: "ROAST20", percent: 20, tickets: [id, id] },
  ]) assert.equal(NewCoupon.safeParse(bad).success, false, JSON.stringify(bad));
  assert.deepEqual(EditCoupon.parse({ uses: null }), { uses: null });
  for (const bad of [{}, { percent: 5, offPaise: 500 }, { tickets: [] }]) assert.equal(EditCoupon.safeParse(bad).success, false);

  const seat = { ticketTypeId: id, quantity: 2 };
  assert.deepEqual(PayRequest.parse(seat), seat);
  assert.deepEqual(PayRequest.parse({ ...seat, names: ["Riya"], coupon: " roast20 " }), { ...seat, names: ["Riya"], coupon: "roast20" });
  assert.equal(PayRequest.safeParse({ ...seat, names: ["Riya", "Dev"] }).success, false); // a booking's own rules still hold
  assert.equal(PayRequest.safeParse({ ...seat, coupon: " " }).success, false);
});
