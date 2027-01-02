import assert from "node:assert/strict";
import { test } from "node:test";
import { commas, MOST, plans, typed } from "./app/(new)/_for-hosts/rules.ts";

// The drawings' own sums (docs/design/website/company/for-hosts-default and for-hosts-other-price)
test("what a host would make, on both plans at once", () => {
  assert.deepEqual(plans(80, 1200), [
    { plan: "3+2", get: "₹94,080", buyer: "3% from the buyer", you: "2% from you", each: "₹1,236" },
    { plan: "5+0", get: "₹96,000", buyer: "5% from the buyer", you: "Nothing from you", each: "₹1,260" },
  ]);
  assert.deepEqual(plans(40, 350)!.map((p) => [p.get, p.each]), [["₹13,720", "₹360.50"], ["₹14,000", "₹367.50"]]);
  assert.deepEqual(plans(120, 1200)!.map((p) => p.get), ["₹1,41,120", "₹1,44,000"]);
});

test("a free event has no fee to pick", () => assert.equal(plans(60, 0), null));

test("the most of both is still a whole number", () => {
  const most = plans(MOST.tickets, MOST.rupees)!;
  assert.deepEqual(most.map((p) => p.get), ["₹98,00,00,00,000", "₹1,00,00,00,00,000"]);
});

test("only the digits typed count, kept to the most there can be", () => {
  assert.equal(typed("1,200", MOST.rupees), 1200);
  assert.equal(typed("₹ 0350", MOST.rupees), 350);
  assert.equal(typed("", MOST.rupees), null);
  assert.equal(typed("abc", MOST.rupees), null);
  assert.equal(typed("9".repeat(40), MOST.tickets), MOST.tickets);
  assert.equal(commas(100_000), "1,00,000");
});
