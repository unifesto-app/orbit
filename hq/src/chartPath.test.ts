import assert from 'node:assert/strict';
import { test } from 'node:test';

import { plot } from './chartPath.ts';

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

test('a flat series lies along one level, no NaN', () => {
  const p = plot([4, 4, 4, 4], W, H)!;
  assert.equal(new Set(pts(p.line).map((q) => q.y)).size, 1);
  clean(p);
});

test('all zeros lie on the floor', () => {
  const p = plot([0, 0, 0], W, H, 4)!;
  assert.ok(pts(p.line).every((q) => q.y === H - 4));
  clean(p);
});

test('a rising series ends at top right', () => {
  const p = plot([1, 2, 3, 10], W, H)!;
  assert.deepEqual(p.end, { x: W, y: 0 });
});

test('end matches the last point', () => {
  const p = plot([3, 1, 4, 1, 5], W, H, 3)!;
  assert.deepEqual(p.end, pts(p.line).at(-1));
});

test('pad keeps every point inside the box', () => {
  const pad = 6;
  const p = plot([2, 9, 0, 5, 7], W, H, pad)!;
  for (const q of pts(p.line)) {
    assert.ok(q.x >= pad && q.x <= W - pad, `x ${q.x} outside [${pad}, ${W - pad}]`);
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
