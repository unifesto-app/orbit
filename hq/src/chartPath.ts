// A series as SVG paths, for Home's charts and sparklines (charts.tsx draws them). Pure, so node:test runs it.
// Scaled lowest to highest, as the mockup (Home.dc.html) draws them. All zeros lie along the floor, a flat nonzero series
// at mid-height, and one point is a level line across the whole width. The line runs edge to edge, x 0 to width.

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
