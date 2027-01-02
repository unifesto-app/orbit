/**
 * The launch's sums (Splash.tsx plays it, APP54 S12), pure so motion.test.ts runs them on Node. Under them, two things the
 * launches before it left here for others: the rings the chat's voice orb draws (src/app/chat.tsx), and the bloom's numbers,
 * which the partner apps' splash is still held to (mobile/src/splashMotion.test.ts).
 */
import { time } from '../look/motion.ts';

/** The five letters light one after another, all of them in this. */
export const LIT_MS = time.longest;
const STEP = 0.125; // of it, between one letter and the next
const EACH = 0.5; // and how long each takes
/** From when to when the letter `i` of five lights, in shares of LIT_MS. */
export const lights = (i: number): readonly [number, number] => [i * STEP, i * STEP + EACH];

/** With nothing to show after this long, it says so. */
export const SLOW_MS = 6000;

/** The mark's width, and how wide the phone's own launch picture of it is (app.json): Android shows that through a circle. */
export const markWidth = (width: number, os: string) => ({ drawn: width < 700 ? 240 : 320, native: os === 'android' ? 144 : 240 });
/** How far up the mark goes to make room for words: 157 on the drawn screen, and as much less as the screen is shorter. */
export const slowRise = (height: number) => Math.round(Math.min(157, height * 0.18));

/** The bloom's radius at rest, in the approved 390 x 844 board's points: by then the room is lit from corner to corner. */
export const BLOOM_END = 2000;
/** The radius its art is laid out at, unscaled; the light is this many times as wide as tall. */
export const BLOOM_R = 200;
export const BLOOM_RATIO = 1.35;

/** Rings: circles of radius `r` (x the scene's width) tilted away by `tilt` degrees (90 is edge on), turned `turn`. */
export const RINGS = [
  { r: 0.62, tilt: 74, turn: -12, opacity: 0.45 },
  { r: 0.5, tilt: 58, turn: 24, opacity: 0.55 },
  { r: 0.78, tilt: 76, turn: -28, opacity: 0.35 },
] as const;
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
