import assert from "node:assert/strict";
import { test } from "node:test";
import { soldTotal } from "./soldTotal.ts";

const DAY = 86_400_000;
// India time, as an instant.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-11T18:00");

test("soldTotal: the running total, its moments merged by day, none outside the span, no two labels touching", () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ day: new Date(ist("2026-11-28T12:00") + i * DAY).toISOString().slice(0, 10), tickets: i + 1 }));
  const update = (d: string) => ({ at: iso(`${d}T18:00`), kind: "update" as const });
  const ended = (d: string, name: string) => ({ at: iso(`${d}T18:00`), kind: "ended" as const, name });
  assert.equal(soldTotal(days, undefined, NOW), null); // an API without moments: the page as it was
  assert.equal(soldTotal(days.slice(0, 1), [], NOW), null);
  assert.equal(soldTotal(days.map((d) => ({ ...d, tickets: 0 })), [], NOW), null);
  assert.deepEqual(soldTotal(days, [], NOW)!.marks, []);

  const t = soldTotal(days, [update("2026-11-20"), update("2026-12-02"), ended("2026-12-02", "Early bird"), ended("2026-12-08", "Couples and friends of the band")], NOW)!;
  assert.deepEqual(t.marks.map((m) => [m.label, m.from]), [["Update sent +1", 300], ["Couples and f… ended", 240]]);
  assert.equal(t.label, "105 tickets sold in all from Sat 28 Nov to today. Update sent and Early bird ended Wed 2 Dec. Couples and friends of the band ended Tue 8 Dec.");
  assert.match(t.path, /^M0\.0,150\.7 L.* L600\.0,12\.0$/);

  assert.deepEqual([t.first, t.last], ["Sat 28 Nov", "Today"]);
  assert.equal(soldTotal(days, [], NOW + 3 * DAY)!.last, "Fri 11 Dec"); // ended: its last day by name
  // India's day: 1 AM there is still the day before in UTC.
  assert.match(soldTotal(days, [{ at: iso("2026-12-02T01:00"), kind: "update" }], NOW)!.label, /Update sent Wed 2 Dec\.$/);

  // An update every day: the latest six are marked, and at every width the labels drawn stay apart and inside.
  const busy = soldTotal(days, days.map((d) => update(d.day)), NOW)!;
  assert.equal(busy.marks.length, 6);
  assert.ok(busy.marks.some((m) => m.from === null));
  for (const w of [240, 299, 300, 316, 499, 500, 620]) {
    const at = busy.marks.filter((m) => m.from && m.from <= w).map((m) => ({ h: m.half, x: Math.min(w - m.half, Math.max(m.half, (m.x * w) / 100)) }));
    assert.ok(at.length > 0);
    at.forEach((m, i) => {
      assert.ok(m.x - m.h >= 0 && m.x + m.h <= w);
      if (i) assert.ok(m.x - at[i - 1]!.x >= m.h + at[i - 1]!.h - 0.001, `${w}`);
    });
  }
});
