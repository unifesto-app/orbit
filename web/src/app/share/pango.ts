// Hindi and Telugu lines (plan NB25 WZ7): next/og can't shape either script, so sharp's text (Pango) draws each line
// as a picture, and draw.ts sets the pictures where the words go. Lines are broken and cut here, by measuring.
import path from "node:path";
import sharp from "sharp";
import { runs, type Script, scriptOf } from "./rules.ts";

// cwd is web/, as in draw.ts. The image has no fonts of its own: Pango finds these by family once sharp has added
// each file, and every run names its family, so nothing falls back to a font the image lacks.
const FONTS = path.join(process.cwd(), "..", "tokens", "fonts");
const FACE = {
  dm: { file: "DMSans-Medium.ttf", span: `font_family="DM Sans" font_weight="500"` },
  inv: { file: "Inverter-Bold.otf", span: `font_family="Inverter" font_weight="700"` },
  deva: { file: "NotoSansDevanagari-Bold.ttf", span: `font_family="Noto Sans Devanagari" font_weight="700"` },
  telu: { file: "NotoSansTelugu-Bold.ttf", span: `font_family="Noto Sans Telugu" font_weight="700"` },
};
export type Latin = "dm" | "inv";

// A line's box, in ems: from 0.98 above the baseline to 0.52 below, room for Hindi's signs above and Telugu's
// stacked letters below.
export const ASC = 0.98, PITCH = 1.5;
// Pango crops what it draws to the ink, and sets a Hindi line on Devanagari's hanging baseline, so where the
// baseline falls in a picture changes with every line. Each line is drawn with a 1 after it in its own Noto and this
// colour: the 1 stands on the baseline, and is cut off with everything past the line's own ink.
const MARK = "#FF00FF";

let ready: Promise<void> | undefined;
const fonts = () =>
  (ready ??= (async () => {
    for (const f of Object.values(FACE)) await sharp({ text: { text: "1", font: "DM Sans 12", fontfile: path.join(FONTS, f.file) } }).toBuffer();
  })().catch((err) => ((ready = undefined), Promise.reject(err))));

async function pango(markup: string, size: number) {
  await fonts();
  return sharp({ text: { text: markup, font: `DM Sans ${size}`, rgba: true, dpi: 72 } }).raw().toBuffer({ resolveWithObject: true });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const markup = (line: string, script: Script, latin: Latin) =>
  runs(line, script).map(([f, s]) => `<span ${FACE[f === "dm" ? latin : f].span}>${esc(s)}</span>`).join("");

const graphemes = (s: string) => [...new Intl.Segmenter("und", { granularity: "grapheme" }).segment(s)].map((g) => g.segment);

export type Line = { src: string; width: number; height: number };
export type Block = { size: number; lines: Line[] };
type Options = { sizes: number[]; width: number; max: number; color: string; latin?: Latin; reserve?: (size: number) => number };

/** A Hindi or Telugu line in up to `max` lines of `width`: at the largest of `sizes` it fits, else the smallest, cut
 * with "…". Latin words in it are in `latin`'s face; `reserve` keeps room at the end of the last line (the tick's). */
export async function block(text: string, { sizes, width, max, color, latin = "dm", reserve = () => 0 }: Options): Promise<Block> {
  const script = scriptOf(text) ?? "telu";
  for (const size of sizes) {
    const widths = new Map<string, Promise<number>>();
    const measure = (s: string) => {
      let w = widths.get(s);
      if (!w) widths.set(s, (w = pango(markup(s, script, latin), size).then((r) => r.info.width)));
      return w;
    };
    const fits = async (s: string, room = 0) => (await measure(s)) + room <= width;

    let lines = await wrap(text, fits);
    const last = lines.at(-1)!;
    // The last line keeps room for the tick: its last word goes down a line when there isn't any.
    if (reserve(size) && last.includes(" ") && !(await fits(last, reserve(size)))) lines.splice(-1, 1, ...[last.replace(/ \S+$/, ""), last.replace(/^.* /, "")]);
    if (lines.length > max && size !== sizes.at(-1)) continue;
    if (lines.length > max) {
      lines = lines.slice(0, max);
      let l = lines[max - 1]!;
      while (l && !(await fits(`${l}…`, reserve(size)))) l = l.includes(" ") ? l.replace(/ \S+$/, "") : graphemes(l).slice(0, -1).join("");
      lines[max - 1] = `${l.replace(/[\s,;:.–—-]+$/, "")}…`;
    }
    return { size, lines: await Promise.all(lines.map(async (l) => picture(markup(l, script, latin), script, size, color, await measure(l)))) };
  }
  throw new Error("no sizes");
}

/** Words on lines while they fit; a word wider than a whole line breaks between letters, each with its signs. */
async function wrap(text: string, fits: (s: string) => Promise<boolean>): Promise<string[]> {
  const out: string[] = [];
  let cur = "";
  for (const word of text.split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (await fits(next)) {
      cur = next;
      continue;
    }
    if (cur) out.push(cur);
    cur = word;
    while (!(await fits(cur))) {
      const g = graphemes(cur);
      if (g.length < 2) break;
      let n = g.length - 1;
      while (n > 1 && !(await fits(g.slice(0, n).join("")))) n--;
      out.push(g.slice(0, n).join(""));
      cur = g.slice(n).join("");
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** One line as a PNG data URL: its ink across, and its box down, the baseline 0.98 em from the top. */
async function picture(line: string, script: Script, size: number, color: string, ink: number): Promise<Line> {
  const { data, info } = await pango(`<span foreground="${color}">${line}</span><span ${FACE[script].span} foreground="${MARK}"> 1</span>`, size);
  let base = -1;
  for (let y = 0; y < info.height; y++)
    for (let x = ink; x < info.width; x++) {
      const i = (y * info.width + x) * 4;
      if (data[i + 3]! > 128 && data[i]! > 200 && data[i + 1]! < 80 && data[i + 2]! > 200) base = y + 1;
    }
  if (base < 0) throw new Error("no baseline");
  // Copied row by row: the box can reach past what Pango drew, above or below.
  const [top, width, height] = [base - Math.round(ASC * size), Math.min(ink, info.width), Math.round(PITCH * size)];
  const out = Buffer.alloc(width * height * 4);
  for (let y = Math.max(0, -top); y < height && top + y < info.height; y++) data.copy(out, y * width * 4, (top + y) * info.width * 4, ((top + y) * info.width + width) * 4);
  const png = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return { src: `data:image/png;base64,${png.toString("base64")}`, width, height };
}
