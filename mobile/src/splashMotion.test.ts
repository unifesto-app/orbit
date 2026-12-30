import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as orbit from '../../app/src/splash/motion.ts';
import { BLOOM_END, BLOOM_R, BLOOM_RATIO, BRIGHT, FAR, fit, INTRO_MS, LIGHT, NEAR, ROOM, TURN } from './splashMotion.ts';

/** As Animated's interpolate with extrapolate 'clamp'. */
function at({ inputRange: xs, outputRange: ys }: { inputRange: number[]; outputRange: number[] }, x: number) {
  if (x <= xs[0]!) return ys[0]!;
  const i = xs.findIndex((v) => v >= x);
  if (i < 0) return ys.at(-1)!;
  return ys[i - 1]! + ((ys[i]! - ys[i - 1]!) * (x - xs[i - 1]!)) / (xs[i]! - xs[i - 1]!);
}

test('sizes are Orbit’s on every window', () => {
  assert.deepEqual([BLOOM_END, BLOOM_R, BLOOM_RATIO], [orbit.BLOOM_END, orbit.BLOOM_R, orbit.BLOOM_RATIO]);
  for (const [w, h] of [[320, 568], [390, 844], [440, 956], [834, 1194], [1194, 834]] as const) {
    const [ours, theirs] = [fit(w, h), orbit.fit(w, h)];
    assert.ok(Math.abs(ours.logo * 240 - theirs.logo) < 1e-6, `logo at ${w}`);
    assert.equal(ours.scale, theirs.scale);
  }
});

test('the crossfades are Orbit’s, all the way out', () => {
  for (let r = 0; r <= BLOOM_END; r += 5) {
    const theirs = orbit.bloomLayers(r);
    [NEAR, FAR, ROOM].forEach((range, k) => assert.ok(Math.abs(at(range, r) - theirs[k]!) < 0.006, `layer ${k} at ${r}`));
  }
});

test('every part ends where it should, inside the intro', () => {
  const ms = (steps: readonly { ms: number }[]) => steps.reduce((sum, s) => sum + s.ms, 0);
  assert.equal(ms(LIGHT), INTRO_MS);
  assert.equal(LIGHT.at(-1)!.to, BLOOM_END);
  assert.equal(ms(BRIGHT), INTRO_MS);
  assert.equal(BRIGHT.at(-1)!.to, 0);
  assert.ok(TURN.after + TURN.ms <= INTRO_MS);
});
