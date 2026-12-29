import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barHeights, gaugeTicks, isToday, pairHeights, plot, tagAt } from './chartPath.ts';

const W = 100;
const H = 50;
const pts = (line: string) => line.slice(1).split(' L').map((p) => { const [x, y] = p.split(',').map(Number); return { x: x!, y: y! }; });
const clean = (p: NonNullable<ReturnType<typeof plot>>) => assert.doesNotMatch(`${p.line} ${p.area}`, /NaN|Infinity/);

test('empty gives null', () => {
  assert.equal(plot([], W, H), null);
});

test('one point is a level line across the full width', () => {
  const p = plot([5], W, H)!;
  const [a, b] = pts(p.line);
  assert.equal(a!.x, 0);
  assert.equal(b!.x, W);
  assert.equal(a!.y, b!.y);
  clean(p);
});

test('a flat nonzero series lies at mid-height, no NaN', () => {
  const p = plot([4, 4, 4, 4], W, H, 4)!;
  assert.ok(pts(p.line).every((q) => q.y === H / 2));
  clean(p);
});

test('all zeros lie on the floor', () => {
  const p = plot([0, 0, 0], W, H, 4)!;
  assert.ok(pts(p.line).every((q) => q.y === H - 4));
  clean(p);
});

test('a rising series runs from the floor to top right, scaled min to max', () => {
  const p = plot([1, 2, 3, 10], W, H)!;
  assert.equal(pts(p.line)[0]!.y, H);
  assert.deepEqual(p.end, { x: W, y: 0 });
});

test('end matches the last point', () => {
  const p = plot([3, 1, 4, 1, 5], W, H, 3)!;
  assert.deepEqual(p.end, pts(p.line).at(-1));
});

test('pad keeps points off the top and bottom; the line still runs edge to edge', () => {
  const pad = 6;
  const p = plot([2, 9, 0, 5, 7], W, H, pad)!;
  const qs = pts(p.line);
  assert.equal(qs[0]!.x, 0);
  assert.equal(qs.at(-1)!.x, W);
  for (const q of qs) {
    assert.ok(q.x >= 0 && q.x <= W, `x ${q.x} outside [0, ${W}]`);
    assert.ok(q.y >= pad && q.y <= H - pad, `y ${q.y} outside [${pad}, ${H - pad}]`);
  }
});

test('a negative value does not break it', () => {
  const p = plot([-5, 0, 5], W, H)!;
  const ys = pts(p.line).map((q) => q.y);
  assert.deepEqual(ys, [H, H / 2, 0]);
  clean(p);
});

test('paths have no NaN or Infinity, even from bad input', () => {
  for (const v of [[1, 2, 3], [0], [NaN, 1], [Infinity, 2], [-1, -2]]) clean(plot(v, W, H, 2)!);
});

test('bars scale to the highest day; zeros are 2-tall stubs', () => {
  assert.deepEqual(barHeights([0, 5, 10], 120), [2, 60, 120]);
  assert.deepEqual(barHeights([0, 0, 0], 120), [2, 2, 2]);
  assert.deepEqual(barHeights([1, 1000], 120), [2, 120]); // too small to see is a stub, not nothing
  assert.deepEqual(barHeights([NaN, -3, 4], 120), [2, 2, 120]);
  assert.deepEqual(barHeights([], 120), []);
});

test('the tag sits over its bar, or against the edge, clear of the highest bar it could cover', () => {
  const up = (hs: number[], i: number, wide?: number) => tagAt(hs, i, wide).up;
  assert.equal(up([120, 10, 10, 10, 10, 10, 10, 20], 7), 28); // last bar: only those near the end
  assert.equal(up([10, 10, 10, 10, 10, 10, 90, 20], 7), 98); // its neighbour is taller
  assert.equal(up([20, 90, 10, 10, 10, 10, 10, 120], 0), 98); // first bar: reaches right
  assert.equal(up([120, 10, 10, 30, 10, 10, 10, 120], 3), 38); // the middle
  assert.equal(up([10, 10, 10, 10, 90, 10, 10, 20], 7), 28);
  assert.equal(up([10, 10, 10, 10, 90, 10, 10, 20], 7, 0.4), 98); // a wider tag covers more
  assert.equal(up([2, 120], 1), 128);
  assert.deepEqual(tagAt([120], 0), { mid: 0.5, edge: null, up: 128 });
  const row = Array<number>(12).fill(10);
  assert.deepEqual([0, 1, 5, 10, 11].map((i) => tagAt(row, i).edge), ['left', null, null, null, 'right']);
});

test("today is India's day: it turns at 18:30 UTC", () => {
  assert.ok(isToday('2026-12-29', Date.parse('2026-12-29T18:29:59Z')));
  assert.ok(!isToday('2026-12-29', Date.parse('2026-12-29T18:30:00Z')));
  assert.ok(isToday('2026-12-30', Date.parse('2026-12-29T18:30:00Z')));
  assert.ok(!isToday(undefined, 0));
});

test('gauge lights round(share × 19) ticks, left to right', () => {
  const lit = (share: number) => gaugeTicks(share).filter((t) => t.lit).length;
  assert.equal(lit(0), 0);
  assert.equal(lit(0.5), 10); // 9.5 rounds up
  assert.equal(lit(1), 19);
  assert.equal(lit(0.81), 15);
  assert.equal(lit(2), 19);
  assert.equal(lit(-1), 0);
  const ticks = gaugeTicks(0.5);
  assert.equal(ticks.length, 19);
  assert.ok(ticks.slice(0, 10).every((t) => t.lit) && ticks.slice(10).every((t) => !t.lit));
  assert.deepEqual(ticks[0], { x1: 50, y1: 120, x2: 8, y2: 120, lit: true }); // left end, on the centre line
  assert.deepEqual(ticks[9], { x1: 120, y1: 50, x2: 120, y2: 8, lit: true }); // straight up
  assert.deepEqual(ticks[18], { x1: 190, y1: 120, x2: 232, y2: 120, lit: false });
});

test('paired bars share one max, with stubs for zeros', () => {
  assert.deepEqual(pairHeights([2, 0, 4], [1, 3, 0], 120), [[60, 2, 120], [30, 90, 2]]); // max is 4, across both
  assert.deepEqual(pairHeights([0, 0], [0, 0], 120), [[2, 2], [2, 2]]);
  assert.deepEqual(pairHeights([0, 0], [5, 10], 120), [[2, 2], [60, 120]]); // an all-zero series beside a live one
});
