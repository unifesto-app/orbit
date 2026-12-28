// Any change to what this draws bumps DESIGN in rules.ts, or cached previews keep the old look.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og.js";
import { createElement as h, type CSSProperties, type ReactElement, type ReactNode } from "react";
import sharp from "sharp";
import { BG, column, type EventShare, type ExploreShare, fit, fitPerson, fitsIn, font, H, hostLayout, type HostShare, INK, MUTE, PAD, personSizes, type PersonShare, PH, pictureWidth, type Script, scriptOf, SCRIPTS, SLOT, TICK_ROOM, titleFont, titleLines, titleSize, venueLines, W, wrap } from "./rules.ts";

// Draws an event's, a host's, a performer's or Explore's link-preview image, 1200 × 630 JPEG, as the W-Z boards (wz.py).
// Satori lays it out: every element with more than one child is display flex. next/og.js, not next/og: plain Node (the
// tests) can't resolve the latter.

// Both run with cwd web/ (next start in the image, pnpm test here); the image has tokens/ and web/ but not docs/.
const FONTS = path.join(process.cwd(), "..", "tokens", "fonts");
const HERE = path.join(process.cwd(), "src", "app", "share");
// Where the board has them: the wordmark's drawn pixels inside its 80 px box at (38, 38), and the heart art's inside
// the frame (exported once through Chrome, cropped to what's drawn).
const MARK = { left: 46, top: 45, width: 224, height: 65 };
const HEART = { left: 515, top: 142, width: 641, height: 323 };

let assets: ReturnType<typeof load> | undefined;
async function load() {
  const png = async (f: string) => `data:image/png;base64,${(await readFile(path.join(HERE, f))).toString("base64")}`;
  const [inverter, dm, resolution, mark, heart] = await Promise.all([
    readFile(path.join(FONTS, "Inverter-Bold.otf")),
    readFile(path.join(FONTS, "DMSans-Medium.ttf")),
    readFile(path.join(FONTS, "Resolution.otf")),
    png("wordmark.png"),
    png("heart.png"),
  ]);
  return { inverter, dm, resolution, mark, heart };
}

const inv = (size: number): CSSProperties => ({ fontFamily: "Inverter", fontWeight: 700, fontSize: size });
const dm: CSSProperties = { fontFamily: "DM Sans", fontWeight: 500, fontSize: 24 };
const cut = (lines: number | null): CSSProperties => (lines ? { display: "block", lineClamp: lines } : {});

// Hindi and Telugu (plan NB25 WZ7): sharp's text (Pango) shapes them, and each line goes into the layout as a picture.
// Its picture is cropped to the ink, so two unseen dots, UP em over the baseline and DOWN em under it, go before the
// words: every line is then as tall, its baseline in the same place, and the dots' width comes off the left.
const [UP, DOWN, LEADING] = [1.5, 0.9, 1.3];

/** A line as a picture. Its words are people's, so the characters Pango reads as markup are escaped. */
export async function shaped(line: string, script: Script, size: number, color: string) {
  const { file, family } = SCRIPTS[script];
  const dot = (em: number) => `<span alpha="1" rise="${Math.round(em * size * 1024)}">.</span>`;
  const words = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const text = `${dot(UP)}${dot(-DOWN)}<span foreground="${color}">${words}</span>`;
  const { data, info } = await sharp({ text: { text, font: `${family} Bold ${size}`, fontfile: path.join(FONTS, file), dpi: 72, rgba: true } }).png().toBuffer({ resolveWithObject: true });
  const left = Math.min(info.width - 1, Math.floor(2 * font(file).em(".") * size - 0.06 * size)); // less the first dot's side bearing
  return { data, left, width: info.width - left, height: info.height };
}

/** The line in the layout: `size` × LEADING tall, the picture's baseline where the text's would be, `after` it the tick. */
async function shapedLine(line: string, script: Script, size: number, color: string, after?: ReactNode) {
  const p = await shaped(line, script, size, color);
  const src = `data:image/png;base64,${(await sharp(p.data).extract({ left: p.left, top: 0, width: p.width, height: p.height }).png().toBuffer()).toString("base64")}`;
  const height = Math.round(size * LEADING);
  const top = Math.round(size * (0.95 + DOWN)) - p.height; // the baseline 0.95em down the line
  return h(
    "div",
    { style: { position: "relative", display: "flex", height, paddingLeft: p.width } },
    h("img", { src, width: p.width, height: p.height, style: { position: "absolute", left: 0, top } }),
    after,
  );
}

/** Words in a script in at most `max` lines `width` wide, by their drawn widths, at the first of `sizes` that keeps them
 * whole. */
export const fitShaped = (text: string, script: Script, sizes: number[], max: number, width: number) =>
  fit(text, sizes, max, (size) => async (line) => (await shaped(line, script, size, INK)).width <= width);

/** The same, laid out, `tick` after the last line; null for words in neither script. */
async function scripted(text: string, sizes: number[], max: number, width: number, color: string, style: CSSProperties, tick?: (size: number) => ReactElement) {
  const script = scriptOf(text);
  if (!script) return null;
  const { lines, size } = await fitShaped(text, script, sizes, max, width);
  const last = lines.length - 1;
  return h("div", { style: { ...style, display: "flex", flexDirection: "column" } }, ...(await Promise.all(lines.map((l, i) => shapedLine(l, script, size, color, i === last && tick ? tick(size) : null)))));
}

/** A monogram's letters: in Resolution, or a picture for a script it lacks. */
async function letters(initials: string, side: number, color: string): Promise<ReactNode> {
  const script = scriptOf(initials);
  return script ? shapedLine(initials, script, Math.round(side * 0.3), color) : h("span", { style: { fontFamily: "Resolution", fontWeight: 400, fontSize: side * 0.3, lineHeight: 1 } }, initials);
}

/** "From ₹299", "Free", "Free to ₹499 · 21+": amounts, ages and Free in Inverter 30, the words between in DM Sans 24, on one
 * baseline. Satori's alignItems baseline lines up the bottoms instead, so the words drop 5 px to the amounts' baseline
 * (27.6 px down the 36 px line, against DM Sans' 22.6 in its 28.8). */
function price(words: string): ReactNode {
  const parts = words.split(/(From |Free| to |₹[\d,.]+|21\+)/).filter(Boolean);
  return h(
    "div",
    { style: { display: "flex", marginTop: 16, lineHeight: 1.2 } },
    ...parts.map((p, i) =>
      h("span", { key: i, style: { ...(/^(Free|₹|21)/.test(p) ? inv(30) : { ...dm, marginTop: 5 }), whiteSpace: "pre" } }, p),
    ),
  );
}

/** The image as JPEG. `picture`: the event's picture bytes (any format sharp reads), or null for Orbit's own art.
 * Throws on bytes sharp can't read, so the caller can draw it again without the picture. */
export async function drawEvent(share: EventShare, picture: Buffer | null): Promise<Buffer> {
  const a = await (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));
  const ratio = picture && share.picture ? share.picture.ratio : null;
  const pw = ratio ? pictureWidth(ratio) : 0;
  // next/og draws WebP as nothing, so every picture becomes JPEG first.
  const jpeg = ratio && (await sharp(picture!).resize(pw, PH, { fit: "cover" }).flatten({ background: BG }).jpeg({ quality: 90 }).toBuffer());
  const { title, when, where, price: p } = share.words;
  const size = title ? titleSize(title) : 56;
  const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
  const room = ratio ? column(ratio) : HEART.left - PAD; // clear of the heart's orbits
  const shapedTitle = title && (await scripted(title, [56, 44, 36].filter((s) => s <= size), 3, room, INK, { marginBottom: 28 }));
  const shapedWhere = where && (await scripted(where, [24], 2, room, MUTE, { marginTop: 8 }));

  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width: column(ratio), display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    shapedTitle || (title && h("div", { style: { ...(titleFont(title) === "Inverter" ? inv(size) : { ...dm, fontSize: size }), ...cut(titleLines(size)), lineHeight: 1.04, wordBreak: "break-word", marginBottom: 28 } }, title)),
    h("div", { style: { ...inv(30), lineHeight: 1.2 } }, when),
    shapedWhere || (where && h("div", { style: { ...dm, ...cut(venueLines(where)), lineHeight: 1.3, color: MUTE, marginTop: 8 } }, where)),
    p && price(p),
  );
  const frame = h(
    "div",
    { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
    jpeg
      ? h("img", { src: `data:image/jpeg;base64,${jpeg.toString("base64")}`, width: pw, height: PH, style: at({ right: PAD, top: PAD, borderRadius: 6 }) })
      : h("img", { src: a.heart, width: HEART.width, height: HEART.height, style: at({ left: HEART.left, top: HEART.top }) }),
    h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
    words,
  );
  return toJpeg(frame, a);
}

/** Satori draws the frame, sharp makes it the JPEG; Resolution only for a monogram. */
async function toJpeg(frame: ReactElement, a: Awaited<ReturnType<typeof load>>, resolution = false) {
  const png = await new ImageResponse(frame, {
    width: W,
    height: H,
    fonts: [
      { name: "Inverter", data: a.inverter, weight: 700, style: "normal" },
      { name: "DM Sans", data: a.dm, weight: 500, style: "normal" },
      ...(resolution ? [{ name: "Resolution", data: a.resolution, weight: 400 as const, style: "normal" as const }] : []),
    ],
  }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}

// The board's tick: Lilac's disc with a check, 34 px, after the name's last word.
const TICK = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#BEB6E8"/><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#121215" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>').toString("base64")}`;

/** The page's monogram: the initials in Resolution on Pearl, a 6 px corner, `side` px across; `style` may recolour it. */
const mono = async (initials: string, side: number, style: CSSProperties & { color?: string }) =>
  h(
    "div",
    { style: { display: "flex", alignItems: "center", justifyContent: "center", width: side, height: side, borderRadius: 6, background: "#F5EEE0", color: BG, ...style } },
    await letters(initials, side, style.color ?? BG),
  );

/** A host's image as JPEG, and whether it is whole: a logo or banner that's missing (null) or that sharp can't read is
 * left out (no banner: the square takes its place; no logo: the monogram), and the image isn't whole. The share's name
 * must be drawable. */
export async function drawHost(share: HostShare, logo: Buffer | null, banner: Buffer | null): Promise<{ jpeg: Buffer; whole: boolean }> {
  const a = await (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));
  const jpeg = (bytes: Buffer | null, w: number, ht: number) =>
    bytes ? sharp(bytes).resize(w, ht, { fit: "cover" }).flatten({ background: BG }).jpeg({ quality: 90 }).toBuffer().then((b) => `data:image/jpeg;base64,${b.toString("base64")}`, () => null) : null;
  const wide = await jpeg(share.banner ? banner : null, ...hostLayout(true).picture);
  const L = hostLayout(!!wide);
  const [big, small] = await Promise.all([jpeg(share.logo ? logo : null, ...L.picture), wide && jpeg(share.logo ? logo : null, 96, 96)]);
  const whole = !!wide === !!share.banner && !!(wide ? small : big) === !!share.logo;
  const name = share.words.name!;
  const { size, verified, kind, initials } = share.words;
  const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });

  // Word by word, so the last one and the tick stay together (Satori has no inline flow: one text, one box).
  const font = titleFont(name) === "Inverter" ? inv(size) : { ...dm, fontSize: size };
  const ws = name.split(" ");
  const last = ws.pop()!;
  const word = (w: string, i: number) => h("span", { key: i, style: { lineHeight: 1.04, wordBreak: "break-word" } }, w);
  const tick = (size: number, top: number) => h("img", { src: TICK, width: 34, height: 34, style: { marginLeft: size * 0.2, marginTop: top } });
  // Every line of a shaped name leaves the tick's room, as any may be the last.
  const shapedName = await scripted(name, [52, 44, 36].filter((s) => s <= size), 3, L.column - (verified ? TICK_ROOM(size) : 0), INK, { marginTop: L.small ? 28 : 0 }, verified ? (s) => tick(s, Math.round(s * 1.03) - 34) : undefined);
  const title = shapedName ?? h(
    "div",
    { style: { ...font, display: "flex", flexWrap: "wrap", columnGap: size * 0.22, marginTop: L.small ? 28 : 0 } },
    ...ws.map(word),
    verified
      ? h(
          "div",
          { key: "last", style: { display: "flex" } },
          word(last, -1),
          // The board's vertical-align -0.08em: the tick's foot 0.08em under the baseline, 0.84em down the 1.04 line.
          tick(size, size * 0.92 - 34),
        )
      : word(last, -1),
  );
  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width: L.column, display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    L.small && (small ? h("img", { src: small, width: 96, height: 96, style: { borderRadius: 6 } }) : await mono(initials, 96, {})),
    title,
    kind && h("div", { style: { ...dm, lineHeight: 1.3, color: MUTE, marginTop: 14 } }, kind),
  );
  const [pw, ph] = L.picture;
  const picture = wide ?? big;
  const frame = h(
    "div",
    { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
    picture
      ? h("img", { src: picture, width: pw, height: ph, style: at({ right: PAD, top: PAD, borderRadius: 6 }) })
      : await mono(initials, PH, at({ right: PAD, top: PAD })),
    h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
    words,
  );
  return { jpeg: await toJpeg(frame, a, true), whole };
}

/** Lines already broken (wrap()), one under the other. */
const rows = (lines: string[], style: CSSProperties) =>
  h("div", { style: { ...style, display: "flex", flexDirection: "column", whiteSpace: "nowrap" } }, ...lines.map((l, i) => h("span", { key: i }, l)));

/** A performer's image as JPEG. The share's name must be drawable. */
export async function drawPerson(share: PersonShare): Promise<Buffer> {
  const a = await (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));
  const { name, line, initials } = share.words;
  const { column } = hostLayout(false);
  const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
  const shapedName = await scripted(name!, personSizes(name!), 2, column, INK, {});
  const shapedUnder = line && (await scripted(line, [26], 3, column, MUTE, { marginTop: 18 }));
  const title = await fitPerson(name!);
  const under = line && (await wrap(line, 3, fitsIn(column, 26, "DM Sans"))).lines;
  const frame = h(
    "div",
    { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
    await mono(initials, PH, at({ right: PAD, top: PAD, borderRadius: PH / 2, background: "#2A2342", color: INK })),
    h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
    h(
      "div",
      { style: at({ left: PAD, top: PAD, bottom: PAD, width: column, display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
      shapedName ?? rows(title.lines, { ...(titleFont(name!) === "Inverter" ? inv(title.size) : { ...dm, fontSize: title.size }), lineHeight: 1.04 }),
      shapedUnder || (under && rows(under, { ...dm, fontSize: 26, lineHeight: 1.3, color: MUTE, marginTop: 18 })),
    ),
  );
  return toJpeg(frame, a, true);
}

/** Explore's image as JPEG, and whether it is whole: a picture that's missing (null) or that sharp can't read is left
 * out, the rest move left, and the image isn't whole. Null with none left. */
export async function drawExplore(share: ExploreShare, pictures: (Buffer | null)[]): Promise<{ jpeg: Buffer; whole: boolean } | null> {
  const a = await (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));
  const slot = async (bytes: Buffer | null, tone: string | null) =>
    bytes &&
    sharp(bytes)
      .resize(SLOT.width, SLOT.height, { fit: tone ? "contain" : "cover", background: tone ?? BG })
      .flatten({ background: tone ?? BG })
      .jpeg({ quality: 90 })
      .toBuffer()
      .then((b) => `data:image/jpeg;base64,${b.toString("base64")}`, () => null);
  const shelf = (await Promise.all(share.pictures.map((p, i) => slot(pictures[i] ?? null, p.tone)))).filter((x) => x !== null);
  if (!shelf.length) return null;
  const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
  const font = titleFont(share.title);
  const frame = h(
    "div",
    { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
    h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
    rows((await wrap(share.title, 2, fitsIn(W - 2 * PAD, 64, font))).lines, { ...(font === "Inverter" ? inv(64) : { ...dm, fontSize: 64 }), ...at({ left: PAD, bottom: PAD + SLOT.height + 44 }), lineHeight: 1.04 }),
    ...shelf.map((src, i) => h("img", { key: i, src, width: SLOT.width, height: SLOT.height, style: at({ left: PAD + i * (SLOT.width + SLOT.gap), bottom: PAD, borderRadius: 6 }) })),
  );
  return { jpeg: await toJpeg(frame, a), whole: shelf.length === share.pictures.length };
}
