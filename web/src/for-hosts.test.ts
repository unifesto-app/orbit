import assert from "node:assert/strict";
import { test } from "node:test";
import { caretAt, commas, MOST, plans, sells, typed } from "./app/(new)/_for-hosts/rules.ts";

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

test("what's typed has Indian commas, and is kept to the most there can be", () => {
  const price = (raw: string) => typed(raw, MOST.rupees, true);
  assert.deepEqual(price("1200"), { text: "1,200", n: 1200 });
  assert.deepEqual(price("₹ 0350"), { text: "350", n: 350 });
  assert.deepEqual(price(""), { text: "", n: null });
  assert.deepEqual(price("abc"), { text: "", n: null });
  assert.deepEqual(typed("9".repeat(40), MOST.tickets), { text: "1,00,000", n: MOST.tickets });
  // A ticket is whole: what comes after a point isn't more of them
  assert.deepEqual(typed("40.5", MOST.tickets), { text: "40", n: 40 });
});

test("a price may have paise, at each key as it's typed", () => {
  const price = (raw: string) => typed(raw, MOST.rupees, true);
  assert.deepEqual(["499.", "499.5", "499.50", "499.509", "1,499.5.0"].map((x) => price(x)), [
    { text: "499.", n: 499 },
    { text: "499.5", n: 499.5 },
    { text: "499.50", n: 499.5 },
    { text: "499.50", n: 499.5 },
    { text: "1,499.50", n: 1499.5 },
  ]);
  assert.deepEqual([price("."), price(".5")], [{ text: ".", n: null }, { text: "0.5", n: 0.5 }]);
  assert.equal(price("1000000.01").n, MOST.rupees);
  assert.deepEqual([sells(0), sells(0.5), sells(1)], [true, false, true]);
  assert.deepEqual([commas(499.5), commas(100_000)], ["499.50", "1,00,000"]);
  assert.deepEqual(plans(80, 499.5)!.map((p) => [p.get, p.each]), [["₹39,160.80", "₹514.49"], ["₹39,960", "₹524.48"]]);
});

test("the caret stays by its digit as the commas move", () => {
  assert.equal(caretAt("1,200", 1), 1); // the comma deleted from behind: still after the 1, so the next key takes that
  assert.equal(caretAt("12,345", 2), 2);
  assert.equal(caretAt("1,23,456", 3), 4);
  assert.equal(caretAt("499.50", 4), 4);
  assert.equal(caretAt("200", 0), 0);
  assert.equal(caretAt("1", 5), 1);
});
