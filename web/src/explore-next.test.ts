import assert from "node:assert/strict";
import { test } from "node:test";
import { whenDates } from "./app/(home)/explore-next/dates.ts";

test("the When row's dates are India's days", () => {
  // Thu 10 Dec 2026, 11 pm in India (17:30 UTC): still the 10th there
  assert.deepEqual(whenDates(Date.parse("2026-12-10T17:30:00Z")), { today: "10", weekend: "12–13", week: "10–16" });
  // Sat 12 Dec, 9 am: the weekend is what's left of it
  assert.deepEqual(whenDates(Date.parse("2026-12-12T03:30:00Z")), { today: "12", weekend: "12–13", week: "12–18" });
  // Sun 13 Dec, 0:30 am in India (19:00 UTC on the 12th): one day left, across a month end for the week
  assert.deepEqual(whenDates(Date.parse("2026-12-12T19:00:00Z")), { today: "13", weekend: "13", week: "13–19" });
  assert.deepEqual(whenDates(Date.parse("2026-12-28T06:00:00Z")).week, "28–3");
});
