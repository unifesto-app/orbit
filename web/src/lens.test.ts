import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { corner, lens } from "./app/lens.ts";

const at = (map: Uint8ClampedArray, w: number, i: number, j: number) => [map[(j * w + i) * 4], map[(j * w + i) * 4 + 1]];

test("the middle of the glass stays clear", () => {
  const { rgba } = lens(120, 44, 22);
  assert.deepEqual(at(rgba, 120, 60, 22), [128, 128]);
});

test("the rim pushes outward on every side", () => {
  const w = 120;
  const { rgba, scale } = lens(w, 44, 22);
  const [left] = at(rgba, w, 0, 22);
  const [right] = at(rgba, w, w - 1, 22);
  const [, top] = at(rgba, w, 60, 0);
  const [, bottom] = at(rgba, w, 60, 43);
  assert.ok(left! > 128 && right! < 128, `left ${left}, right ${right}`);
  assert.ok(top! > 128 && bottom! < 128, `top ${top}, bottom ${bottom}`);
  assert.equal(scale, 2 * Math.min(44 * 0.24, 13));
});

test("a squircle corner bends differently from a round one", () => {
  const round = lens(64, 76, 22).rgba;
  const squircle = lens(64, 76, 22, true).rgba;
  assert.notDeepEqual(at(round, 64, 6, 6), at(squircle, 64, 6, 6)); // in both corners' bend
  assert.deepEqual(at(round, 64, 32, 38), at(squircle, 64, 32, 38)); // the middle is the same
});

// The generator's own maps (home_take3.py lens(), its red and green bytes run through crc32): the port draws the same lens.
test("the same maps as the approved generator", () => {
  for (const [w, h, r, sq, want] of [[120, 44, 22, false, 1974276643], [64, 76, 22, true, 3091577081], [31, 31, 15, false, 1264836222]] as const) {
    const { rgba } = lens(w, h, r, sq);
    assert.equal(crc32(rgba.filter((_, k) => k % 4 < 2)), want, `${w}x${h} r${r}${sq ? " squircle" : ""}`);
  }
});

test("a pill's, a circle's and a card's corner, as the browser draws them", () => {
  assert.equal(corner("999px", 120, 44), 22); // a pill: half its height
  assert.equal(corner("50%", 44, 44), 22); // a circle
  assert.equal(corner("22px", 64, 76), 22); // a squircle tile
  assert.equal(corner("22px", 30, 30), 15); // held to half the shorter side
  assert.equal(corner("0px", 80, 40), 0); // square: no lens
});
