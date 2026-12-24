/**
 * The launch splash's sizes and the bloom's crossfades (Splash.tsx plays it), as pure functions; then what's left of
 * the splash before it, "ORBIT, in orbit" (19 Nov to 23 Dec 2026), which other screens still draw.
 *
 * Every constant comes before the first worklet (a worklet copies constants where it's defined).
 */

/** The bloom's radius at rest, in the approved 390 x 844 board's points: by then the room is lit from corner to corner. */
export const BLOOM_END = 2000;
/** The radius its art is laid out at, unscaled; the light is this many times as wide as tall. */
export const BLOOM_R = 200;
export const BLOOM_RATIO = 1.35;

// Still used by the sign-in scene (src/sheet.tsx), the wordmark at Account's foot (src/wordmark.tsx) and the chat's
// voice orb (src/app/chat.tsx), until each gets its new look.
/** The 3D mark's own units: letters' x extents, all from y -682 to 0. */
export const MARK = { x: 36, w: 5371, h: 682 };
export const LETTERS = [
  { name: 'o', x0: 36, x1: 1185 },
  { name: 'r', x0: 1319, x1: 2520 },
  { name: 'b', x0: 2611, x1: 3732 },
  { name: 'i', x0: 3878, x1: 4275 },
  { name: 't', x0: 4388, x1: 5407 },
] as const;
/** Each letter's PNG has PAD mark units round its box, for its shadow. */
export const PAD = 260;
/** Rings: circles of radius `r` (x the scene's width) tilted away by `tilt` degrees (90 is edge on), turned `turn`. */
export const RINGS = [
  { r: 0.62, tilt: 74, turn: -12, opacity: 0.45 },
  { r: 0.5, tilt: 58, turn: 24, opacity: 0.55 },
  { r: 0.78, tilt: 76, turn: -28, opacity: 0.35 },
] as const;
/** Round the back a symbol is BACK_SCALE / BACK_OPACITY of its near self. */
export const BACK_SCALE = 0.76;
export const BACK_OPACITY = 0.55;

/** On a width x height window: the logo's width (its halo's margins included, capped for tablets), and how many times
 * the board's the bloom is, so the light takes as long to reach the corners of any window. */
export function fit(width: number, height: number) {
  return { logo: Math.min((width * 240) / 390, 320), scale: Math.hypot(width, height) / Math.hypot(390, 844) };
}

/** How far (0–1) `r` is from `a` to `b`. */
function between(r: number, a: number, b: number): number {
  'worklet';
  return Math.min(Math.max((r - a) / (b - a), 0), 1);
}

/** With the light at radius `r` (the board's points), the opacity of [the near light, the far light, the lit room].
 * Scaled art keeps its colours, where the board's light spreads over a ramp that stands still; so the light is baked
 * small and large, one fading in over the other, and the still ramp fades in over both. */
export function bloomLayers(r: number): [number, number, number] {
  'worklet';
  const room = between(r, 500, 1300);
  return [1 - between(r, 600, 800), between(r, 200, 600), room * room * (3 - 2 * room)];
}
