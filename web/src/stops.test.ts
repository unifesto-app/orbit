import assert from "node:assert/strict";
import { test } from "node:test";
import { settleTo } from "./app/(home)/stops.ts";

// The hero's top, the week's section and the shut Duo's, at 1440 × 860.
const STOPS = [0, 860, 1720];

test("a scroll between stops goes on the way it was going", () => {
  assert.equal(settleTo(141.5, STOPS, true), 860);
  assert.equal(settleTo(141.5, STOPS, false), 0);
  assert.equal(settleTo(1300, STOPS, true), 1720);
  assert.equal(settleTo(1300, STOPS, false), 860);
});

test("on a stop, or a fraction off it (a zoomed page), it stays", () => {
  for (const y of [0, 1.5, 858.6, 860, 861.2, 1720, 1721.5])
    for (const down of [true, false])
      assert.equal(settleTo(y, STOPS, down), null, `${y} ${down}`);
});

test("past the last stop the page scrolls freely", () => {
  assert.equal(settleTo(2400, STOPS, true), null);
  assert.equal(settleTo(2400, STOPS, false), null);
});
