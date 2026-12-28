import assert from "node:assert/strict";
import { test } from "node:test";
import { dayParam, linesIn, noonOf, place } from "./week.ts";

test("days in the address: real ones only", () => {
  assert.equal(dayParam("2026-12-24"), "2026-12-24");
  for (const x of ["2026-02-30", "2026-1-5", "tomorrow", "", undefined, ["2026-12-24"], "1999-12-24", "2150-01-01"]) assert.equal(dayParam(x), undefined, String(x));
  assert.equal(new Date(noonOf("2026-12-21")).toISOString(), "2026-12-21T06:30:00.000Z");
});

test("linesIn: half an hour is one line, an hour gives the rest two, longer lets a name wrap", () => {
  assert.deepEqual([0.5, 1, 1.5, 2].map(linesIn), [{ who: 1, rest: 0 }, { who: 1, rest: 2 }, { who: 2, rest: 2 }, { who: 2, rest: 4 }]);
});

test("place: right, else left, else under, else over; always on screen", () => {
  const pop = { width: 240, height: 160 };
  const win = { width: 1440, height: 900 };
  assert.deepEqual(place({ left: 400, top: 300, width: 140, height: 56 }, pop, win), { left: 550, top: 300 });
  assert.deepEqual(place({ left: 1250, top: 850, width: 140, height: 56 }, pop, win), { left: 1000, top: 730 });
  const phone = { width: 390, height: 844 };
  assert.deepEqual(place({ left: 70, top: 300, width: 300, height: 56 }, pop, phone), { left: 70, top: 366 });
  assert.deepEqual(place({ left: 270, top: 760, width: 100, height: 56 }, { width: 300, height: 160 }, phone), { left: 80, top: 590 });
});
