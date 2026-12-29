// A series as SVG paths, for Home's charts and sparklines (charts.tsx draws them). Pure, so node:test runs it.
// Scaled lowest to highest, as the mockup (Home.dc.html) draws them. All zeros lie along the floor, a flat nonzero series
// at mid-height, and one point is a level line across the whole width. The line runs edge to edge, x 0 to width.

import { toBox } from '@orbit/contract';

export type Plot = {
  line: string; // the series, left to right
  area: string; // the line closed down to the bottom edge, for the wash under it
  end: { x: number; y: number }; // the last point (today)
};

const at = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
};

/** The series drawn in a width × height box, `pad` kept clear at the top and bottom for the stroke. Null when empty. */
export function plot(values: readonly number[], width: number, height: number, pad = 0): Plot | null {
  const vs = values.map((v) => (Number.isFinite(v) ? v : 0));
  if (!vs.length) return null;
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const flat = hi === lo ? (hi === 0 ? height - pad : height / 2) : null;
  const y = (v: number) => at(flat ?? height - pad - ((v - lo) / (hi - lo)) * (height - 2 * pad));
  const points = vs.length === 1 ? [{ x: 0, y: y(vs[0]!) }, { x: width, y: y(vs[0]!) }] : vs.map((v, i) => ({ x: at((i * width) / (vs.length - 1)), y: y(v) }));
  const line = `M${points.map((p) => `${p.x},${p.y}`).join(' L')}`;
  return { line, area: `${line} L${at(width)},${at(height)} L0,${at(height)} Z`, end: points[points.length - 1]! };
}

const STUB = 2; // a zero day still shows as a sliver on the floor

/** A section's bars (charts.tsx Bars): each day's height in a box `height` tall, scaled to the highest day, as the mockups
 * draw them. A zero, a negative or a day too small to see is a 2-tall stub; all zeros are all stubs. */
export function barHeights(values: readonly number[], height: number): number[] {
  const vs = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const top = Math.max(0, ...vs);
  return vs.map((v) => (top ? Math.max(STUB, Math.round((v / top) * height)) : STUB));
}

/** Paired bars (Company's opened and closed): both series' heights scaled to one shared highest day, with barHeights' stubs. */
export function pairHeights(a: readonly number[], b: readonly number[], height: number): [number[], number[]] {
  const hs = barHeights([...a, ...b], height);
  return [hs.slice(0, a.length), hs.slice(a.length)];
}

/** Where the lit bar's tag sits (charts.tsx BarTag), `wide` its share of the chart: over the middle of bar `i`, or against
 * the edge it would cross. `up`: 8 clear of the highest bar it could cover. */
export function tagAt(heights: readonly number[], i: number, wide = 0.25): { mid: number; edge: 'left' | 'right' | null; up: number } {
  const n = heights.length;
  const mid = (i + 0.5) / n;
  const edge = 1 - mid < wide / 2 ? 'right' : mid < wide / 2 ? 'left' : null;
  const from = edge === 'right' ? 1 - wide : edge === 'left' ? 0 : mid - wide / 2;
  return { mid, edge, up: Math.max(0, ...heights.filter((_, j) => (j + 1) / n > from && j / n < from + wide)) + 8 };
}

/** Whether `day` ("2026-12-29", India's) is today in India, wherever the phone is. */
export const isToday = (day: string | undefined, now: number) => day === toBox(new Date(now).toISOString()).slice(0, 10);

export type Tick = { x1: number; y1: number; x2: number; y2: number; lit: boolean };

export const TICKS = 19;

/** The Check-in dial's ticks (hq-canvas/Hosts.dc.html): 19 on a half circle round (120, 120), left to right, from radius
 * 70 to 112; the first round(share × 19) lit. The share is clamped to 0–1. */
export function gaugeTicks(share: number): Tick[] {
  const lit = Math.round(Math.min(Math.max(Number.isFinite(share) ? share : 0, 0), 1) * TICKS);
  return Array.from({ length: TICKS }, (_, i) => {
    const a = Math.PI - (i * Math.PI) / (TICKS - 1);
    const c = Math.cos(a);
    const s = Math.sin(a);
    return { x1: at(120 + 70 * c), y1: at(120 - 70 * s), x2: at(120 + 112 * c), y2: at(120 - 112 * s), lit: i < lit };
  });
}
