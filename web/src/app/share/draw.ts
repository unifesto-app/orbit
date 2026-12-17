// Any change to what this draws bumps DESIGN in rules.ts, or cached previews keep the old look.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og.js";
import { createElement as h, type CSSProperties, type ReactNode } from "react";
import sharp from "sharp";
import { BG, column, type EventShare, H, INK, MUTE, PAD, PH, pictureWidth, titleFont, titleLines, titleSize, venueLines, W } from "./rules.ts";

// Draws an event's link-preview image, 1200 × 630 JPEG, as the W-Z boards (wz.py). Satori lays it out: every element
// with more than one child is display flex. next/og.js, not next/og: plain Node (the tests) can't resolve the latter.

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
  const [inverter, dm, mark, heart] = await Promise.all([
    readFile(path.join(FONTS, "Inverter-Bold.otf")),
    readFile(path.join(FONTS, "DMSans-Medium.ttf")),
    png("wordmark.png"),
    png("heart.png"),
  ]);
  return { inverter, dm, mark, heart };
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
  const a = await (assets ??= load().catch((err) => ((assets = undefined), Promise.reject(err))));
  const ratio = picture && share.picture ? share.picture.ratio : null;
  const pw = ratio ? pictureWidth(ratio) : 0;
  // next/og draws WebP as nothing, so every picture becomes JPEG first.
  const jpeg = ratio && (await sharp(picture!).resize(pw, PH, { fit: "cover" }).jpeg({ quality: 90 }).toBuffer());
  const { title, when, where, price: p } = share.words;
  const size = title ? titleSize(title) : 56;
  const at = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });

  const words = h(
    "div",
    { style: at({ left: PAD, top: PAD, bottom: PAD, width: column(ratio), display: "flex", flexDirection: "column", justifyContent: "flex-end" }) },
    title && h("div", { style: { ...(titleFont(title) === "Inverter" ? inv(size) : { ...dm, fontSize: size }), ...cut(titleLines(size)), lineHeight: 1.04, wordBreak: "break-word", marginBottom: 28 } }, title),
    h("div", { style: { ...inv(30), lineHeight: 1.2 } }, when),
    where && h("div", { style: { ...dm, ...cut(venueLines(where)), lineHeight: 1.3, color: MUTE, marginTop: 8 } }, where),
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
  const png = await new ImageResponse(frame, {
    width: W,
    height: H,
    fonts: [
      { name: "Inverter", data: a.inverter, weight: 700, style: "normal" },
      { name: "DM Sans", data: a.dm, weight: 500, style: "normal" },
    ],
  }).arrayBuffer();
  return sharp(Buffer.from(png)).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
}
