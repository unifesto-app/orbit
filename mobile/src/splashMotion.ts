// The partner apps' and HQ's launch splash (splash.tsx) as numbers: Orbit's "smooth bloom" (app/src/splash), the same
// sizes, times and crossfades, for React Native's own Animated. Pure, so node:test holds it to Orbit's.

/** The bloom's radius at rest, in the approved 390 x 844 board's points: by then the room is lit corner to corner. */
export const BLOOM_END = 2000;
/** The radius its art is laid out at, unscaled; the light is this many times as wide as tall. */
export const BLOOM_R = 200;
export const BLOOM_RATIO = 1.35;

/** On a width x height window: how many times the board's the logo is (capped for tablets), and the bloom, so the light
 * takes as long to reach the corners of any window. */
export function fit(width: number, height: number) {
  return { logo: Math.min(width / 390, 320 / 240), scale: Math.hypot(width, height) / Math.hypot(390, 844) };
}

/** The whole intro. */
export const INTRO_MS = 3000;
type Bezier = readonly [number, number, number, number];
type Step = { to: number; ms: number; ease: Bezier };
const SPREAD: Bezier = [0.33, 0, 0.2, 1];
const EASE_OUT: Bezier = [0, 0, 0.58, 1];
/** The light's radius, step by step. */
export const LIGHT: readonly Step[] = [
  { to: 60, ms: 360, ease: SPREAD },
  { to: BLOOM_END, ms: 2640, ease: SPREAD },
];
/** The letters brightening as it gathers, 1 at their brightest. */
export const BRIGHT: readonly Step[] = [
  { to: 1, ms: 420, ease: EASE_OUT },
  { to: 0.29, ms: 480, ease: EASE_OUT },
  { to: 0, ms: 2100, ease: EASE_OUT },
];
/** The letters turning to their end colour, after a wait. */
export const TURN = { after: 480, to: 1, ms: 900, ease: [0.42, 0, 0.58, 1] } as const;

/** Opacity by the light's radius, as ranges the native driver can run (it takes no function): the light baked small, the
 * light baked large fading in over it, and the still, lit room over both, eased (3t² - 2t³) in twelve straight pieces. */
export const NEAR = { inputRange: [600, 800], outputRange: [1, 0] };
export const FAR = { inputRange: [200, 600], outputRange: [0, 1] };
const PARTS = Array.from({ length: 13 }, (_, i) => i / 12);
export const ROOM = { inputRange: PARTS.map((t) => 500 + 800 * t), outputRange: PARTS.map((t) => t * t * (3 - 2 * t)) };
