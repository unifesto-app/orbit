import assert from "node:assert/strict";
import { test } from "node:test";
import { boughtLine, signed, ticketPrice } from "./app/(console)/money/paid.ts";

test("an amount taken off, none taken off, and one in a column with paise", () => {
  assert.deepEqual([signed(-15_960), signed(-28_700), signed(-0), signed(0)], ["−\u00a0₹159.60", "−\u00a0₹287", "₹0", "₹0"]);
  assert.deepEqual([signed(59_800, true), signed(-1_00_000_00, true), signed(1_794, true), signed(-0, true)], ["₹598.00", "−\u00a0₹1,00,000.00", "₹17.94", "₹0.00"]);
});

test("a booking's price, and one a coupon made free", () => {
  const t = (pricePaise: number, couponCode?: string, claimed?: true) => ticketPrice({ pricePaise, couponCode, claimed });
  assert.deepEqual([t(39_900), t(39_900, "ROAST20"), t(0, "ROAST20"), t(0)], ["₹399", "₹399 before ROAST20", "Free by ROAST20", "Free"]);
  assert.deepEqual([t(39_900, undefined, true), t(0, "ROAST20", true)], ["Claimed seat", "Claimed seat"]);
});

test("a booker's payment says how many it bought once friends claimed some", () => {
  const b = (quantity: number, bought?: number) => boughtLine({ quantity, payment: { id: "p", status: "paid", amountPaise: 1, quantity: bought } });
  assert.deepEqual([b(2, 3), b(3, 3), b(3), boughtLine({ quantity: 1, payment: null })], ["3 bought", null, null, null]);
});
