import assert from "node:assert/strict";
import { test } from "node:test";
import { ACROSS, floorEvents, floorRows, howMany, ROWS } from "./app/(home)/floor-rows.ts";

const e = (n: number, wide: string | null = "w") => ({ id: String(n), wide, poster: null });
const some = (n: number) => Array.from({ length: n }, (_, i) => e(i));

test("the floor: full rows, no picture beside or under itself, however few or many there are", () => {
  for (const n of [6, 7, 12, 21]) {
    const rows = floorRows(some(n)).map((r) => r.map((x) => x.id));
    assert.equal(rows.length, ROWS);
    for (const [r, row] of rows.entries()) {
      assert.equal(row.length, ACROSS);
      for (const [c, id] of row.entries()) {
        assert.notEqual(id, row[c + 1]);
        for (const under of [-1, 0, 1]) assert.notEqual(id, rows[r + 1]?.[c + under], `${n} pictures, row ${r}, ${c}`);
      }
    }
  }
});

test("no floor with too few pictures; an event with none, or listed twice, doesn't count", () => {
  assert.deepEqual(floorRows(some(5)), []);
  assert.deepEqual(floorRows(floorEvents([...some(5), e(9, null), e(0)])), []);
  assert.equal(floorEvents(some(40)).length, 21);
});

test("the count says 50+ once the read is at its cap", () => {
  assert.equal(howMany(49), "49");
  assert.equal(howMany(50), "50+");
});
