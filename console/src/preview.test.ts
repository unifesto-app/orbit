import assert from "node:assert/strict";
import { test } from "node:test";
import { previewOf } from "./preview.ts";

const f = { title: " Sunday Jam ", day: "2027-01-24", time: "18:30" };
const none = { poster: null };

test("previewOf: the app's words for the day, the title trimmed, the lowest price", () => {
  const p = previewOf(f, { poster: "/p.webp" }, [{ pricePaise: 49_900 }, { pricePaise: 19_950 }]);
  assert.deepEqual(p, {
    poster: "/p.webp",
    when: { text: "Sun 24 Jan · 6:30 PM" },
    title: { text: "Sunday Jam" },
    price: { text: "₹199.50" },
  });
  assert.equal(previewOf(f, none, [{ pricePaise: 49_900 }, { pricePaise: 0 }]).price.text, "Free");
});

test("previewOf: what's missing is named", () => {
  assert.deepEqual(previewOf({ title: "  ", day: "", time: "" }, none, []), {
    poster: null,
    when: { text: "Day and time", empty: true },
    title: { text: "Title", empty: true },
    price: { text: "Price", empty: true },
  });
  // The tickets didn't load: no price made up.
  assert.equal(previewOf(f, none, null).price.empty, true);
});

test("previewOf: half a date, or one being typed", () => {
  const when = (day: string, time: string) => previewOf({ title: "x", day, time }, none, []).when.text;
  assert.equal(when("2027-01-24", ""), "Sun 24 Jan");
  assert.equal(when("", "18:30"), "Day and time");
  assert.equal(when("0002-01-24", "18:30"), "Day and time"); // the year box after one key
  assert.equal(when("12027-01-24", "18:30"), "Day and time");
});
