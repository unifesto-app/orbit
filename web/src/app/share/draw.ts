// Any change to what this draws bumps DESIGN in rules.ts, or cached previews keep the old look.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og.js";
import { createElement as h, type CSSProperties, type ReactElement, type ReactNode } from "react";
import sharp from "sharp";
import {
  BG, column, type EventShare, type ExploreShare, H, HEADLINE_LINES, hostColumn, type HostShare, INK, LILAC, LOGO, MUTE, PAD, PEARL, PERSON_LINES, type PersonShare, PH, pictureWidth,
  latinFace, PLUM, scriptOf, SLOT_GAP, SLOT_H, SLOT_W, TICK, titleFont, titleLines, titleSize, venueLines, W,
} from "./rules.ts";
import { type Block, block } from "./pango.ts";

// Draws an event's link-preview image, 1200 × 630 JPEG, as the W-Z boards (wz.py). Satori lays it out: every element
// with more than one child is display flex. A Hindi or Telugu line comes from Pango as pictures (pango.ts). next/og.js, not next/og: plain Node (the tests) can't resolve the latter.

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
const assetsOnce = () => (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));

const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
/** A picture as a JPEG data URL at the size it's drawn: next/og draws WebP as nothing. Throws on bytes sharp can't read. */
const jpegAt = async (bytes: Buffer, width: number, height: number) =>
  `data:image/jpeg;base64,${(await sharp(bytes).resize(width, height, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer()).toString("base64")}`;

/** The frame, laid out by Satori and drawn as a 1200 × 630 JPEG. */
async function render(frame: ReactElement): Promise<Buffer> {
  const a = await assetsOnce();
  const png = await new ImageResponse(frame, {
    width: W,
    height: H,
    fonts: [
      { name: "Inverter", data: a.inverter, weight: 700, style: "normal" },
      { name: "DM Sans", data: a.dm, weight: 500, style: "normal" },
      { name: "Resolution", data: a.resolution, weight: 400, style: "normal" },
    ],
  }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}

const inv = (size: number): CSSProperties => ({ fontFamily: "Inverter", fontWeight: 700, fontSize: size });
const dm: CSSProperties = { fontFamily: "DM Sans", fontWeight: 500, fontSize: 24 };
const cut = (lines: number | null): CSSProperties => (lines ? { display: "block", lineClamp: lines } : {});

/** "From ₹299", "Free", "Free to ₹499": amounts and Free in Inverter 30, the words between in DM Sans 24, on one
 * baseline. Satori's alignItems baseline lines up the bottoms instead, so the words drop 5 px to the amounts' baseline
 * (27.6 px down the 36 px line, against DM Sans' 22.6 in its 28.8). */
function price(words: string): ReactNode {
  const parts = words.split(/(From |Free| to |₹[\d,.]+)/).filter(Boolean);
  return h(
    "div",
    { style: { display: "flex", marginTop: 16, lineHeight: 1.2 } },
    ...parts.map((p, i) =>
      h("span", { key: i, style: { ...(/^(Free|₹)/.test(p) ? inv(30) : { ...dm, marginTop: 5 }), whiteSpace: "pre" } }, p),
    ),
  );
}

/** The image as JPEG. `picture`: the event's picture bytes (any format sharp reads), or null for Orbit's own art.
 * Throws on bytes sharp can't read, so the caller can draw it again without the picture. */
export async function drawEvent(share: EventShare, picture: Buffer | null): Promise<Buffer> {
  const a = await assetsOnce();
  const ratio = picture && share.picture ? share.picture.ratio : null;
  const pw = ratio ? pictureWidth(ratio) : 0;
  const jpeg = ratio && (await jpegAt(picture!, pw, PH));
  const { title, when, where, price: p } = share.words;
  const size = title ? titleSize(title) : 56;
  const width = column(ratio);
  const [indicTitle, indicWhere] = await Promise.all([
    title && scriptOf(title) ? block(title, { sizes: [56, 44, 36], width, max: 3, color: INK, latin: latinFace(title) }) : null,
    where && scriptOf(where) ? block(where, { sizes: [24], width, max: 2, color: MUTE }) : null,
  ]);

  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width, display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    indicTitle
      ? lines(indicTitle, { marginBottom: below(indicTitle, 28) })
      : title && h("div", { style: { ...(titleFont(title) === "Inverter" ? inv(size) : { ...dm, fontSize: size }), ...cut(titleLines(size)), lineHeight: 1.04, wordBreak: "break-word", marginBottom: 28 } }, title),
    h("div", { style: { ...inv(30), lineHeight: 1.2 } }, when),
    indicWhere
      ? lines(indicWhere, { marginTop: 8 })
      : where && h("div", { style: { ...dm, ...cut(venueLines(where)), lineHeight: 1.3, color: MUTE, marginTop: 8 } }, where),
    p && price(p),
  );
  const frame = h(
    "div",
    { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
    jpeg
      ? h("img", { src: jpeg, width: pw, height: PH, style: at({ right: PAD, top: PAD, borderRadius: 6 }) })
      : h("img", { src: a.heart, width: HEART.width, height: HEART.height, style: at({ left: HEART.left, top: HEART.top }) }),
    h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
    words,
  );
  return render(frame);
}

// The verified tick, as the boards draw it beside a name.
const TICK_SVG = `data:image/svg+xml;base64,${Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${TICK}" height="${TICK}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="${LILAC}"/><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="${BG}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
).toString("base64")}`;

/** A Hindi or Telugu line's pictures (pango.ts), one under another; the last holds the tick when there is one. */
function lines(b: Block, style: CSSProperties, tick = false): ReactNode {
  const n = b.lines.length;
  return h(
    "div",
    { style: { ...style, display: "flex", flexDirection: "column", alignItems: "flex-start" } },
    ...b.lines.map((l, i) => {
      const img = h("img", { key: i, src: l.src, width: l.width, height: l.height });
      if (!tick || i < n - 1) return img;
      return h("div", { key: i, style: { display: "flex", alignItems: "center" } }, img, h("img", { src: TICK_SVG, width: TICK, height: TICK, style: { marginLeft: Math.round(b.size * 0.2) } }));
    }),
  );
}

/** The gap under a Hindi or Telugu block that leaves `gap` under a Latin line's: its box reaches 0.52 em below the
 * baseline, the title's 1.04 line about 0.24. */
const below = (b: Block, gap: number) => Math.max(8, gap - Math.round(0.28 * b.size));

/** A name in words that wrap, the last one held to the tick: Satori won't set an image inside a line of text, so each
 * word is its own box, a space (Inverter's 0.22 em) apart. */
function name(text: string, size: number, tick: boolean, style: CSSProperties): ReactNode {
  const words = text.split(" ");
  const last = words.pop()!;
  const font = titleFont(text) === "Inverter" ? inv(size) : { ...dm, fontSize: size };
  const word = (w: string, i: number) => h("span", { key: i, style: { marginRight: Math.round(size * 0.22) } }, w);
  return h(
    "div",
    { style: { ...font, ...style, display: "flex", flexWrap: "wrap", alignItems: "center", lineHeight: 1.04 } },
    ...words.map(word),
    h(
      "div",
      { key: "last", style: { display: "flex", alignItems: "center" } },
      h("span", {}, last),
      tick && h("img", { src: TICK_SVG, width: TICK, height: TICK, style: { marginLeft: Math.round(size * 0.2) } }),
    ),
  );
}

/** A square of `side` px at a 6 px corner: the picture, else the initials in Resolution at 30% on Pearl (a host's), or
 * a circle on Plum (a performer's). */
function square(side: number, src: string | null, initials: string | null, style: CSSProperties = {}, round = false): ReactNode {
  if (src) return h("img", { src, width: side, height: side, style: { ...style, borderRadius: 6 } });
  const [radius, background, color] = round ? [side / 2, PLUM, INK] : [6, PEARL, BG];
  return h(
    "div",
    { style: { ...style, display: "flex", alignItems: "center", justifyContent: "center", width: side, height: side, borderRadius: radius, background, color } },
    initials && h("span", { style: { fontFamily: "Resolution", fontSize: side * 0.3, lineHeight: 1 } }, initials),
  );
}

/** A host's image as JPEG, from its logo's and banner's bytes (null for none, or one that couldn't be read). Throws on
 * bytes sharp can't read. */
export async function drawHost(share: HostShare, [logo, banner]: (Buffer | null)[]): Promise<Buffer> {
  const a = await assetsOnce();
  const wide = banner && share.banner ? await jpegAt(banner, pictureWidth("4:3"), PH) : null;
  const small = !!wide;
  const mark = logo && share.logo ? await jpegAt(logo, small ? LOGO : PH, small ? LOGO : PH) : null;
  const { name: n, size, tick, line } = share.words;
  const width = hostColumn(!!wide);
  const [indicName, indicLine] = await Promise.all([
    n && scriptOf(n) ? block(n, { sizes: [52, 44, 36], width, max: 3, color: INK, latin: latinFace(n), reserve: (s) => (tick ? TICK + Math.round(s * 0.2) : 0) }) : null,
    line && scriptOf(line) ? block(line, { sizes: [24], width, max: 2, color: MUTE }) : null,
  ]);
  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width, display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    small && square(LOGO, mark, share.monogram),
    indicName ? lines(indicName, { marginTop: small ? 28 : 0 }, tick) : n && name(n, size, tick, { marginTop: small ? 28 : 0 }),
    indicLine ? lines(indicLine, { marginTop: 14 }) : line && h("div", { style: { ...dm, lineHeight: 1.3, color: MUTE, marginTop: 14 } }, line),
  );
  return render(
    h(
      "div",
      { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
      wide
        ? h("img", { src: wide, width: pictureWidth("4:3"), height: PH, style: at({ right: PAD, top: PAD, borderRadius: 6 }) })
        : square(PH, mark, share.monogram, at({ right: PAD, top: PAD })),
      h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
      words,
    ),
  );
}

/** A performer's image as JPEG: the name (cut at 2 lines) and headline (at 3) beside the monogram circle. */
export async function drawPerson(share: PersonShare): Promise<Buffer> {
  const a = await assetsOnce();
  const { name, size, headline } = share.words;
  const width = hostColumn(false);
  const [indicName, indicHeadline] = await Promise.all([
    scriptOf(name) ? block(name, { sizes: [72, 56, 44], width, max: PERSON_LINES, color: INK, latin: latinFace(name) }) : null,
    headline && scriptOf(headline) ? block(headline, { sizes: [26], width, max: HEADLINE_LINES, color: MUTE }) : null,
  ]);
  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width, display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    indicName
      ? lines(indicName, {})
      : h("div", { style: { ...(titleFont(name) === "Inverter" ? inv(size) : { ...dm, fontSize: size }), ...cut(PERSON_LINES), lineHeight: 1.04, wordBreak: "break-word" } }, name),
    indicHeadline
      ? lines(indicHeadline, { marginTop: 18 })
      : headline && h("div", { style: { ...dm, fontSize: 26, ...cut(HEADLINE_LINES), lineHeight: 1.3, color: MUTE, marginTop: 18 } }, headline),
  );
  return render(
    h(
      "div",
      { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
      square(PH, null, share.monogram, at({ right: PAD, top: PAD }), true),
      h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
      words,
    ),
  );
}

/** Explore's image as JPEG: the view's title over its slots, left to right. A slot whose picture is null (couldn't be
 * read) is its colour alone, as a card is. Throws on bytes sharp can't read. */
export async function drawExplore(share: ExploreShare, pictures: (Buffer | null)[]): Promise<Buffer> {
  const a = await assetsOnce();
  const slots = await Promise.all(
    share.slots.map(async (slot, i) => {
      const bytes = pictures[i];
      const [w, ht] = slot.ratio === "4:3" ? [Math.round(SLOT_W), SLOT_H] : [Math.round((SLOT_H * 3) / 4), SLOT_H];
      return h(
        "div",
        { key: i, style: { display: "flex", alignItems: "center", justifyContent: "center", width: SLOT_W, height: SLOT_H, borderRadius: 6, overflow: "hidden", background: slot.tone } },
        bytes && h("img", { src: await jpegAt(bytes, w, ht), width: w, height: ht }),
      );
    }),
  );
  return render(
    h(
      "div",
      { style: { display: "flex", width: W, height: H, background: BG, color: INK, fontFamily: "DM Sans" } },
      h("img", { src: a.mark, width: MARK.width, height: MARK.height, style: at({ left: MARK.left, top: MARK.top }) }),
      h("div", { style: at({ left: PAD, right: PAD, bottom: 360, display: "flex", ...inv(64), lineHeight: 1.04 }) }, share.title),
      h("div", { style: at({ left: PAD, right: PAD, bottom: PAD, display: "flex", gap: SLOT_GAP }) }, ...slots),
    ),
  );
}
