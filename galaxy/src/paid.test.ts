import assert from "node:assert/strict";
import { test } from "node:test";
import { couponPrice, feeTerms } from "@orbit/contract";
import { paidRows, ticketPrice } from "./app/(console)/money/paid.ts";

const sum = (rows: ReturnType<typeof paidRows>) => rows.reduce((n, r) => n + r.paise, 0);

test("a payment with a coupon: the seats at full price, what it took off, the fee after it", () => {
  const t = feeTerms(31_920, 2, "5+0", false);
  const rows = paidRows({ ...t, couponCode: "ROAST20", couponOffPaise: 7_980 });
  assert.deepEqual(rows, [
    { what: "Seats,", n: "2 × ₹399", paise: 79_800 },
    { what: "Coupon ROAST20,", n: "2 × ₹79.80", paise: -15_960 },
    { what: "Buyer fee,", n: "5% of ₹638.40", paise: 3_192 },
  ]);
  assert.equal(sum(rows), t.amountPaise);
});

test("the rows add up to what was charged on every plan, with a coupon and without", () => {
  for (const plan of ["5+0", "3+2"] as const)
    for (const included of [false, true])
      for (const percent of [0, 1, 33, 99]) {
        const unit = percent ? couponPrice(39_950, { percent, offPaise: null }) : 39_950;
        const t = feeTerms(unit, 3, plan, included);
        const rows = paidRows({ ...t, ...(percent && { couponCode: "ROAST20", couponOffPaise: 39_950 - unit }) });
        assert.equal(sum(rows), t.amountPaise);
        assert.equal(rows.length, 1 + Number(percent > 0) + Number(!included));
      }
});

test("a booking's price, and one a coupon made free", () => {
  assert.deepEqual([ticketPrice(39_900), ticketPrice(39_900, "ROAST20"), ticketPrice(0, "ROAST20"), ticketPrice(0)], ["₹399", "₹399 before ROAST20", "Free by ROAST20", "Free"]);
});
