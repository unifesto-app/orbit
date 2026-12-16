import assert from "node:assert/strict";
import { test } from "node:test";
import { bigPrice, bigWhen, seats } from "./app/(home)/big-lines.ts";

const tier = (quantity: number | null, pricePaise = 0) => ({ quantity, pricePaise }) as never;

test("seats: only when every tier is capped and a quarter is taken", () => {
  assert.equal(seats({ tiers: [], taken: 10 }), null);
  assert.equal(seats({ tiers: [tier(100), tier(null)], taken: 90 }), null);
  assert.equal(seats({ tiers: [tier(400)], taken: 99 }), null);
  assert.deepEqual(seats({ tiers: [tier(300), tier(100)], taken: 100 }), { taken: "100", total: "400", pct: 25 });
  assert.deepEqual(seats({ tiers: [tier(1000), tier(250)], taken: 1100 }), { taken: "1,100", total: "1,250", pct: 88 });
  assert.equal(seats({ tiers: [tier(100)], taken: 120 })?.pct, 100);
  assert.equal(seats({ tiers: [tier(400)], taken: 399 })?.pct, 99);
  assert.equal(seats({ tiers: [tier(0)], taken: 0 }), null);
});

test("bigWhen: India days under the big date", () => {
  assert.equal(bigWhen("2026-12-17T13:30:00Z", "2026-12-17T17:00:00Z"), "Dec · Thursday");
  assert.equal(bigWhen("2027-01-02T04:30:00Z", "2027-01-03T12:30:00Z"), "Jan · Sat and Sun");
  assert.equal(bigWhen("2027-01-01T04:30:00Z", "2027-01-03T12:30:00Z"), "Jan · Fri to Sun");
  // 10 pm to 2 am India time: two India days
  assert.equal(bigWhen("2026-12-17T16:30:00Z", "2026-12-17T20:30:00Z"), "Dec · Thu and Fri");
  // 19:00 UTC on 17 Dec is 12:30 am on Friday 18 Dec in India
  assert.equal(bigWhen("2026-12-17T19:00:00Z", "2026-12-17T21:00:00Z"), "Dec · Friday");
  assert.equal(bigWhen("2026-12-31T13:30:00Z", "2027-01-01T13:30:00Z"), "Dec · Thu and Fri");
});

test("bigPrice: From only when some tier costs more and the lowest isn't free", () => {
  assert.equal(bigPrice({ pricePaise: 49900, tiers: [tier(1, 49900)] }), "₹499");
  assert.equal(bigPrice({ pricePaise: 149900, tiers: [tier(1, 149900), tier(1, 299900)] }), "From ₹1,499");
  assert.equal(bigPrice({ pricePaise: 0, tiers: [tier(1, 0), tier(1, 49900)] }), "Free");
  assert.equal(bigPrice({ pricePaise: null, tiers: [] }), "Free");
});
