import assert from "node:assert/strict";
import { test } from "node:test";
import { type EventEarnings, PAYOUTS_MAX, type PayoutRow, type VenueEarnings } from "@orbit/contract";
import { moneyOf, payoutTotals } from "./payouts.ts";

// Rows as the API's tally makes them (api/src/payments/galaxy.ts).
const event = (e: Partial<EventEarnings>): EventEarnings => {
  const r = { eventId: "e", eventTitle: "Improv night", hostId: "h", hostName: "Late Laughs", salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, paidOutPaise: 0, requestedPaise: 0, chargePaise: 0, ...e };
  const earningsPaise = r.salesPaise - r.commissionPaise - r.includedPaise - r.refundedPaise - r.chargePaise;
  return { ...r, earningsPaise, availablePaise: earningsPaise - r.paidOutPaise - r.requestedPaise };
};
const venue = (v: Partial<VenueEarnings>): VenueEarnings => {
  const r = { hostId: "v", hostName: "Kickoff Arena", bookings: 1, salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, paidOutPaise: 0, requestedPaise: 0, waitingPaise: 0, opensAt: null, nextAskAt: null, ...v };
  const earningsPaise = r.salesPaise - r.commissionPaise - r.includedPaise - r.refundedPaise;
  return { ...r, earningsPaise, availablePaise: earningsPaise - r.paidOutPaise - r.requestedPaise - r.waitingPaise };
};
const payout = (p: Partial<PayoutRow>) => ({ status: "requested", amountPaise: 1_000, at: "2026-12-30T06:00:00.000Z", ...p }) as PayoutRow;
const NOW = Date.parse("2026-12-30T06:00:00.000Z"); // 11:30 am in India

test("each row adds up as drawn: to its earnings, then to what's left", () => {
  const rows = [
    event({ salesPaise: 1_823_900, commissionPaise: 36_500, refundedPaise: 59_800, paidOutPaise: 941_000 }),
    event({ salesPaise: 638_400, commissionPaise: 12_400, includedPaise: 18_600, refundedPaise: 31_920, requestedPaise: 100_000, couponPaise: 159_600 }),
    event({ salesPaise: 120_000, refundedPaise: 120_000, chargePaise: 6_000 }), // cancelled by its host: ₹60 below 0
    venue({ salesPaise: 600_000, commissionPaise: 12_000, includedPaise: 17_476, refundedPaise: 50_000, waitingPaise: 80_000, paidOutPaise: 100_000, requestedPaise: 40_000 }),
  ];
  for (const e of rows) {
    const m = moneyOf(e);
    assert.equal(m.sales + m.commission + m.refunded + m.charge, m.earnings);
    assert.equal(m.earnings + m.waiting + m.paidOut + m.toPay, m.left);
  }
  assert.equal(moneyOf(rows[2]!).left, -6_000);
  assert.equal(moneyOf({ ...rows[0]!, chargePaise: undefined } as EventEarnings).charge, -0); // an API from before B50
});

test("to pay and left come from events and venues; one below 0 is said, not taken off", () => {
  const t = payoutTotals(
    {
      payouts: [payout({}), payout({}), payout({ status: "cancelled" })],
      earnings: [event({ salesPaise: 50_000, requestedPaise: 20_000 }), event({ salesPaise: 10_000, chargePaise: 14_000 }), event({ salesPaise: 5_000, paidOutPaise: 5_000 })],
      venues: [venue({ salesPaise: 40_000, requestedPaise: 15_000, waitingPaise: 5_000 })],
    },
    NOW,
  );
  assert.deepEqual(t.toPay, { paise: 35_000, payouts: 2 });
  assert.deepEqual(t.left, { paise: 50_000, events: 1, venues: 1 });
  assert.deepEqual(t.below, { paise: 4_000, pots: 1 });
  assert.equal(t.capped, false);
});

test("paid this week: the last 7 India days, today in them, by when it was paid", () => {
  const paid = (at: string) => payout({ status: "paid", at });
  const t = payoutTotals(
    {
      payouts: [
        paid("2026-12-30T05:00:00.000Z"),
        paid("2026-12-23T18:30:00.000Z"), // midnight as the 24th starts in India
        paid("2026-12-23T18:29:59.999Z"), // the 23rd
        payout({ status: "cancelled" }), payout({}),
      ],
      earnings: [], venues: [],
    },
    NOW,
  );
  assert.deepEqual(t.paidWeek, { paise: 2_000, payouts: 2 });
});

test("at the API's cap the payouts are the newest, not all", () => {
  const some = (n: number) => payoutTotals({ payouts: Array.from({ length: n }, () => payout({})), earnings: [], venues: [] }, NOW).capped;
  assert.deepEqual([some(PAYOUTS_MAX - 1), some(PAYOUTS_MAX)], [false, true]);
});
