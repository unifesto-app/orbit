// The liquid glass lens (Take 3, WEB60): lens() of the approved generator
// docs/context/artifacts/orbit-patterns/home_take3.py, ported as it is. One displacement map per glass size: the rim
// bends what is behind it, the middle stays clear. Red pushes across and green up and down (128 is no push), read by an
// feDisplacementMap at `scale`. sq: the corners are CSS `corner-shape: squircle` (x⁴ + y⁴ = r⁴), so the map follows that
// curve. w, h and r are whole CSS pixels.
export function lens(w: number, h: number, r: number, sq = false): { rgba: Uint8ClampedArray; scale: number } {
  const bz = Math.min(r, 18);
  const depth = Math.min(h * 0.24, 13);
  const hw = w / 2;
  const hh = h / 2;
  const sign = (v: number) => (v < 0 ? -1 : 1); // Python's copysign(1, v): 0 counts as positive
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i + 0.5 - hw;
      const y = j + 0.5 - hh;
      const qx = Math.abs(x) - (hw - r);
      const qy = Math.abs(y) - (hh - r);
      let nx = 0;
      let ny = 0;
      let dist: number;
      if (qx > 0 && qy > 0) {
        if (sq) {
          const ln = (qx ** 4 + qy ** 4) ** 0.25 || 1;
          const gx = qx ** 3;
          const gy = qy ** 3;
          const gl = Math.hypot(gx, gy) || 1;
          dist = r - ln;
          nx = (gx / gl) * sign(x);
          ny = (gy / gl) * sign(y);
        } else {
          const ln = Math.hypot(qx, qy) || 1;
          dist = r - ln;
          nx = (qx / ln) * sign(x);
          ny = (qy / ln) * sign(y);
        }
      } else if (qx > qy) {
        dist = r - qx;
        nx = sign(x);
      } else {
        dist = r - qy;
        ny = sign(y);
      }
      const m = dist >= 0 && dist < bz ? (1 - dist / bz) ** 2 : 0;
      const o = (j * w + i) * 4;
      rgba[o] = Math.round(128 - nx * m * 127);
      rgba[o + 1] = Math.round(128 - ny * m * 127);
      rgba[o + 2] = 128;
      rgba[o + 3] = 255;
    }
  }
  return { rgba, scale: 2 * depth };
}

// A glass's corner in whole pixels, from its computed border-top-left-radius: 999px for a pill and 50% for a circle,
// both held to half the shorter side, as the browser draws them.
export function corner(radius: string, w: number, h: number): number {
  const r = radius.endsWith("%") ? (parseFloat(radius) / 100) * Math.min(w, h) : parseFloat(radius) || 0;
  return Math.round(Math.min(r, w / 2, h / 2));
}
