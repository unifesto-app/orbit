// For the tests: what a font in tokens/fonts draws.
import { readFileSync } from "node:fs";
import path from "node:path";

// Code points a font maps to a glyph, from its cmap (formats 4 and 12).
export function cmap(file: string): Set<number> {
  const b = readFileSync(path.join(process.cwd(), "..", "tokens", "fonts", file));
  let off = 0;
  for (let i = 0; i < b.readUInt16BE(4); i++) if (b.toString("latin1", 12 + i * 16, 16 + i * 16) === "cmap") off = b.readUInt32BE(20 + i * 16);
  const set = new Set<number>();
  for (let i = 0; i < b.readUInt16BE(off + 2); i++) {
    const t = off + b.readUInt32BE(off + 8 + i * 8);
    if (b.readUInt16BE(t) === 4) {
      const n = b.readUInt16BE(t + 6) / 2;
      const [ends, starts, deltas, ranges] = [t + 14, t + 16 + n * 2, t + 16 + n * 4, t + 16 + n * 6];
      for (let s = 0; s < n; s++) {
        const [end, start, delta, range] = [b.readUInt16BE(ends + s * 2), b.readUInt16BE(starts + s * 2), b.readInt16BE(deltas + s * 2), b.readUInt16BE(ranges + s * 2)];
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const g = range ? b.readUInt16BE(ranges + s * 2 + range + (c - start) * 2) : c;
          if (g && (g + delta) & 0xffff) set.add(c);
        }
      }
    } else if (b.readUInt16BE(t) === 12) {
      for (let g = 0; g < b.readUInt32BE(t + 12); g++) for (let c = b.readUInt32BE(t + 16 + g * 12); c <= b.readUInt32BE(t + 20 + g * 12); c++) set.add(c);
    }
  }
  return set;
}
