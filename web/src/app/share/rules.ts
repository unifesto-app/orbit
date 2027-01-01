import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { allCities, categories, type EventCard, formatPrice, HOST_KINDS, type PublicEvent, type PublicHost, type PublicPerson } from "@orbit/contract";
import { type Params, seo } from "../(new)/_explore/params.ts";
import { priceRange, when } from "../format.ts";

// What a page's link-preview image says and where its parts go: an event's, a host's, a performer's and Explore's (plan
// NB25 WZ2, WZ4–WZ7; Take W-Z, 17 Dec 2026, drawn by docs/context/artifacts/orbit-share-wz/wz.py). No drawing, so
// share.test.ts runs it on Node; only font() reads files (each font once). draw.ts draws it.

export const W = 1200, H = 630, PAD = 56, GAP = 48;
export const PH = H - 2 * PAD; // the picture's height: 518
export const INK = "#DFDAD7", MUTE = "#959291", BG = "#121215";
// Bump on a redesign: every image gets a new address, so no cached preview keeps the old look.
export const DESIGN = "wz1";

export type Ratio = "4:3" | "3:4";

/** 691 for 4:3, 388 for 3:4 (the board rounds half to even: 388.5 → 388). */
export const pictureWidth = (r: Ratio) => (r === "4:3" ? Math.round((PH * 4) / 3) : Math.floor((PH * 3) / 4));

/** The words' column: beside the picture, or 560 beside the heart art when there's none. */
export const column = (r: Ratio | null) => (r ? W - 2 * PAD - pictureWidth(r) - GAP : 560);

/** The title's size by its length: 56, 44 or 36 px for up to 30, up to 60 and more characters. */
export function titleSize(title: string): number {
  const n = [...title].length;
  return n <= 30 ? 56 : n <= 60 ? 44 : 36;
}

/** The title is cut at 3 lines once it's smaller than 56 px, the venue at 2 once it's over 28 characters. */
export const titleLines = (size: number) => (size < 56 ? 3 : null);
export const venueLines = (where: string) => ([...where].length > 28 ? 2 : null);

// What the two fonts draw: Basic Latin, Latin-1 (less the soft hyphen), the Latin Extended-A/B letters DM Sans has,
// dashes, quotes, daggers, the bullet, the ellipsis and ₹ (share.test.ts checks it against both fonts). Anything
// else makes next/og fetch a font mid-render.
export const DRAWABLE =
  /^[\x20-\x7E\xA0-\xAC\xAE-\xFF\u0100-\u0107\u010A-\u011B\u011E-\u0123\u0126-\u0133\u0136\u0137\u0139-\u0148\u014A-\u015B\u015E-\u0165\u0168-\u017E\u018F\u0192\u01FC\u01FD\u0218-\u021B\u0237\u2013\u2014\u2018\u2019\u201A\u201C-\u201E\u2020-\u2022\u2026\u20B9]$/u;
// The part of it Inverter has. A title with anything else is set wholly in DM Sans: Satori fills a missing glyph from
// the other font one character at a time, and the spacing breaks.
export const INVERTER =
  /^[\x20-\x23\x25-\x29\x2B-\x3B\x3D\x3F-\x5D\x61-\x7A\xA0\xB7\xC0-\xC2\xC4\xC7-\xCA\xCD\xD1\xD3\xD6\xD7\xDA\xDC\xE0-\xE2\xE4\xE7-\xEA\xED\xF1\xF3\xF6\xFA\xFC\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20B9]$/u;
const PICTURE = /[\p{Extended_Pictographic}\uFE00-\uFE0F\u200D\u20E3\u{1F3FB}-\u{1F3FF}\u{1F1E6}-\u{1F1FF}\u{E0020}-\u{E007F}\u{E0100}-\u{E01EF}]/u;

/** The scripts next/og breaks (it joins no conjuncts), so sharp draws them (plan NB25 WZ7; draw.ts), each in one font that
 * has Latin too. */
export const SCRIPTS = {
  Devanagari: { file: "NotoSansDevanagari-Bold.ttf", family: "Noto Sans Devanagari", has: /\p{Script=Devanagari}/u },
  Telugu: { file: "NotoSansTelugu-Bold.ttf", family: "Noto Sans Telugu", has: /\p{Script=Telugu}/u },
};
export type Script = keyof typeof SCRIPTS;

/** The script a line is in: any Devanagari or Telugu in it, Latin and digits beside it or not; null for neither. (Both in
 * one line is the first, whose font lacks the other's letters, so drawable() leaves it out.) */
export const scriptOf = (s: string): Script | null => (Object.keys(SCRIPTS) as Script[]).find((k) => SCRIPTS[k].has.test(s)) ?? null;

/** A line from people, as the image can draw it: emoji and other symbols become spaces, format characters go (but the
 * joiners that shape a Hindi or Telugu cluster); null if a letter of another script, a number or a currency sign its
 * font lacks is left, as half a line would mislead ("€5" without the €), or if nothing is. */
export function drawable(s: string): string | null {
  const script = scriptOf(s);
  const has = script ? (ch: string) => /[^\p{C}\p{Z}]| /u.test(ch) && font(SCRIPTS[script].file).has(ch) : (ch: string) => DRAWABLE.test(ch);
  let out = "";
  for (const ch of s.normalize("NFC").replace(/[0-9#*]\uFE0F?\u20E3/gu, " ")) {
    if (has(ch) || (script && /[\u200C\u200D]/.test(ch) && /\p{M}$/u.test(out))) out += ch;
    else if (PICTURE.test(ch)) out += " ";
    else if (/[\p{L}\p{M}\p{N}\p{Sc}]/u.test(ch)) return null;
    else if (!/\p{Cf}/u.test(ch)) out += " ";
  }
  return out.replace(/\s+/g, " ").replace(/ ([,;:])/g, "$1").replace(/^[\s,;:]+|[\s,;:]+$/g, "") || null;
}

/** The title's font: Inverter when it has every character, else DM Sans for the whole title. */
export const titleFont = (title: string) => ([...title].every((ch) => INVERTER.test(ch)) ? "Inverter" : "DM Sans");

/** As the event page's description: none with no tiers, "Free", "Free to ₹499", or "From ₹299". */
export function priceWords(tiers: PublicEvent["tiers"]): string | null {
  const prices = tiers.map((t) => t.pricePaise);
  if (!prices.length) return null;
  const lo = Math.min(...prices);
  return prices.every((p) => p === 0) ? "Free" : lo === 0 ? priceRange(tiers) : `From ${formatPrice(lo)}`;
}

export type EventShare = {
  words: { title: string | null; when: string; where: string | null; price: string | null };
  picture: { url: string; ratio: Ratio } | null;
  path: string;
  alt: string;
};

export function eventShare(e: PublicEvent): EventShare {
  const words = {
    title: drawable(e.title),
    when: when(e.startsAt),
    where: e.place ? drawable(`${e.place.venue}, ${e.place.city}`) : "Online",
    price: [priceWords(e.tiers), e.minAge === 21 && "21+"].filter(Boolean).join(" · ") || null, // with its age tag (APP17)
  };
  const picture = e.wide ? { url: e.wide, ratio: "4:3" as const } : e.poster ? { url: e.poster, ratio: "3:4" as const } : null;
  // The address changes with what's drawn, so a changed title, date, price or picture is a new preview.
  const version = createHash("sha256").update(JSON.stringify([DESIGN, words, picture])).digest("hex").slice(0, 10);
  return { words, picture, path: `/share/event/${e.slug}/${version}.jpg`, alt: e.title };
}

/** What an image answer is, for its Cache-Control (plan NB25 WZ3): the current version is the same image for good;
 * an old version gets today's for 5 minutes; a cancelled event's, or a host's whose name can't be drawn, the site's
 * own image, as long; the no-picture state when a picture couldn't be read, a minute, so the next ask tries it again;
 * the site's image when the event or host couldn't be read, never kept. */
export type Answer = "current" | "old" | "cancelled" | "noPicture" | "fallback";
export const cacheControl = (a: Answer) =>
  ({
    current: "public, max-age=31536000, immutable",
    old: "public, max-age=300",
    cancelled: "public, max-age=300",
    noPicture: "public, max-age=60",
    fallback: "no-store",
  })[a];

/** An event picture's or a host's logo or banner's key under one of `bases` (the API's public /media addresses), or
 * null: only such a file is fetched, never any other address from event or host data. */
export function mediaKey(url: string, bases: string[]): string | null {
  const at = bases.find((b) => url.startsWith(b));
  const key = at ? url.slice(at.length) : "";
  return /^(events|hosts)\/[0-9a-f-]{36}\/[\w-]{22}\.webp$/.test(key) ? key : null;
}

// A host's image (plan NB25 WZ4; the WZHost boards): its logo, name, tick and kind · city on the left, its 4:3 banner
// on the right. With no banner the logo, square, takes the banner's place and the small one goes. No logo: the
// monogram, as the page draws it.

/** Where the parts go, with or without the banner: the picture's size, the words' column, the small logo's side. */
export const hostLayout = (banner: boolean) =>
  banner
    ? { picture: [pictureWidth("4:3"), PH] as const, column: W - 2 * PAD - pictureWidth("4:3") - GAP, small: 96 }
    : { picture: [PH, PH] as const, column: W - 2 * PAD - PH - GAP, small: null };

/** A font in tokens/fonts: whether it has a character, and a line's advance width in em, from its cmap (formats 4 and
 * 12) and hmtx, read once on first use (cwd web/, as draw.ts). No kerning, so a line measures a little wide. */
const fonts = new Map<string, { has: (ch: string) => boolean; em: (s: string) => number }>();
export function font(file: string) {
  let f = fonts.get(file);
  if (f) return f;
  const b = readFileSync(path.join(process.cwd(), "..", "tokens", "fonts", file));
  const t: Record<string, number> = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) t[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const glyph = new Map<number, number>();
  const off = t.cmap!;
  for (let i = 0; i < b.readUInt16BE(off + 2); i++) {
    const s = off + b.readUInt32BE(off + 8 + i * 8);
    if (b.readUInt16BE(s) === 4) {
      const n = b.readUInt16BE(s + 6) / 2;
      const [ends, starts, deltas, ranges] = [s + 14, s + 16 + n * 2, s + 16 + n * 4, s + 16 + n * 6];
      for (let k = 0; k < n; k++) {
        const [end, start, delta, range] = [b.readUInt16BE(ends + k * 2), b.readUInt16BE(starts + k * 2), b.readInt16BE(deltas + k * 2), b.readUInt16BE(ranges + k * 2)];
        for (let c = start; c <= end && c !== 0xffff; c++) {
          const g = range ? b.readUInt16BE(ranges + k * 2 + range + (c - start) * 2) : c;
          if (g && (g + delta) & 0xffff) glyph.set(c, (g + delta) & 0xffff);
        }
      }
    } else if (b.readUInt16BE(s) === 12) {
      for (let g = 0; g < b.readUInt32BE(s + 12); g++) {
        const [start, end, first] = [b.readUInt32BE(s + 16 + g * 12), b.readUInt32BE(s + 20 + g * 12), b.readUInt32BE(s + 24 + g * 12)];
        for (let c = start; c <= end; c++) glyph.set(c, first + c - start);
      }
    }
  }
  const [upm, metrics] = [b.readUInt16BE(t.head! + 18), b.readUInt16BE(t.hhea! + 34)];
  const advance = (g: number) => b.readUInt16BE(t.hmtx! + 4 * Math.min(g, metrics - 1)) / upm;
  f = {
    has: (ch) => glyph.has(ch.codePointAt(0)!),
    em: (line) => [...line].reduce((sum, ch) => sum + advance(glyph.get(ch.codePointAt(0)!) ?? 0), 0),
  };
  fonts.set(file, f);
  return f;
}

/** The name's size step by its length: 52, 44 or 36 px for up to 30, up to 60 and more characters. */
export const nameSize = (name: string) => [52, 44, 36][[...name].length <= 30 ? 0 : [...name].length <= 60 ? 1 : 2]!;

/** The most characters of a name that still fit 3 lines with "…" and the tick, by size and column (349 beside the
 * banner, 522 without): a name of up to 30 at 52 px, or up to 60 at 44 px in the wide column, always fits. Measured
 * with Inverter's widths on 3000 names of long host words (Entrepreneurship, Sustainability…), where about 1 in 100
 * still takes a 4th line.
 * ponytail: a character budget, not a measured cut; a 4th line still clears the wordmark. Measure the line if it shows. */
export const nameBudget = (size: number, banner: boolean) => (banner ? { 52: 30, 44: 40, 36: 54 } : { 52: 30, 44: 60, 36: 90 })[size as 52 | 44 | 36];

/** A name past `budget` cut at its last whole word and "…", as lineClamp cuts, when that keeps more than half the
 * budget; else cut at the budget itself. */
export function cutName(name: string, budget: number): string {
  const ch = [...name];
  if (ch.length <= budget) return name;
  const head = ch.slice(0, budget + 1).join("");
  const at = head.lastIndexOf(" ");
  const kept = at > 0 && [...head.slice(0, at)].length > budget / 2 ? head.slice(0, at) : ch.slice(0, budget).join("");
  return `${kept.replace(/[\s,;:&(/+\u2013\u2014-]+$/u, "")}\u2026`;
}

/** The tick's room after the last word: 0.2em and 34 px. */
export const TICK_ROOM = (size: number) => 0.2 * size + 34;

/** The name as drawn and its size: the largest of 52, 44 and 36 px, no bigger than its step, at which every word fits
 * the column and the last one the tick too, the name cut to that size's budget. A word too wide even at 36 px is cut
 * with "…" where it fits, and the name ends there, the tick after it. */
export function fitName(name: string, banner: boolean, verified: boolean): { name: string; size: number } {
  const { column } = hostLayout(banner);
  const fits = (w: string, size: number, last: boolean, all: string) =>
    font(titleFont(all) === "Inverter" ? "Inverter-Bold.otf" : "DMSans-Medium.ttf").em(w) * size + (last && verified ? TICK_ROOM(size) : 0) <= column;
  const tooWide = (cut: string, size: number) => cut.split(" ").findIndex((w, i, ws) => !fits(w, size, i === ws.length - 1, cut));
  for (const size of [52, 44, 36].filter((s) => s <= nameSize(name))) {
    const cut = cutName(name, nameBudget(size, banner));
    if (tooWide(cut, size) < 0) return { name: cut, size };
  }
  const cut = cutName(name, nameBudget(36, banner));
  const ws = cut.split(" ");
  const i = tooWide(cut, 36);
  const word = [...ws[i]!.replace(/\u2026$/u, "")];
  const end = (w: string[]) => [...ws.slice(0, i), `${w.join("")}\u2026`].join(" ");
  while (word.length > 1 && !fits(`${word.join("")}\u2026`, 36, true, end(word))) word.pop();
  return { name: end(word), size: 36 };
}

/** The monogram's letters, as the page's initials: each word's first character in capitals, for the first two words,
 * but only characters DRAWABLE and Resolution both have, so it never sends next/og for a font. A word whose first isn't
 * gives its first that is ("µTech ƒorum": "TO"); none at all, "" and a plain Pearl square. A Hindi or Telugu name's are the
 * letters its own font has, and a Latin one Resolution too, as two Latin ones are drawn in it. */
export function monogram(name: string): string {
  const script = scriptOf(name);
  const has = (c: string) => (script ? /[\p{L}\p{N}]/u.test(c) && font(SCRIPTS[script].file).has(c) && (scriptOf(c) !== null || font("Resolution.otf").has(c)) : DRAWABLE.test(c) && font("Resolution.otf").has(c));
  return name
    .split(/\s+/)
    .map((w) => [...w].map((c) => c.toUpperCase()).find((c) => [...c].length === 1 && has(c)))
    .filter(Boolean)
    .slice(0, 2)
    .join("");
}

export type HostShare = {
  /** name: null when it can't be drawn, so the image is the site's own. */
  words: { name: string | null; size: number; verified: boolean; kind: string | null; initials: string };
  logo: string | null;
  banner: string | null;
  path: string;
  alt: string;
};

export function hostShare(h: PublicHost): HostShare {
  const name = drawable(h.name);
  // A Hindi or Telugu name is measured as it's drawn (draw.ts), from its size step down.
  const fit = !name ? { name: null, size: 52 } : scriptOf(name) ? { name, size: nameSize(name) } : fitName(name, !!h.banner, h.verified);
  const words = {
    ...fit,
    verified: h.verified,
    initials: name ? monogram(name) : "",
    kind: drawable(`${HOST_KINDS[h.kind]} \u00b7 ${h.city}`),
  };
  const version = createHash("sha256").update(JSON.stringify([DESIGN, words, h.logo, h.banner])).digest("hex").slice(0, 10);
  return { words, logo: h.logo, banner: h.banner, path: `/share/host/${h.slug}/${version}.jpg`, alt: h.name };
}

// A performer's image (plan NB25 WZ5; the WZPerson boards): the name and headline on the left, the page's round monogram,
// 518 across, on the right.

const graphemes = new Intl.Segmenter();

/** `text` broken into at most `max` lines that each pass `fits`, a word wider than a line broken inside; past `max`, the
 * last line is cut at a whole word and "…" (inside a word only when it's alone on the line). `whole`: nothing was cut or
 * broken. */
export async function wrap(text: string, max: number, fits: (line: string) => boolean | Promise<boolean>): Promise<{ lines: string[]; whole: boolean }> {
  const dots = (s: string) => `${s.replace(/[\s,;:&(/+\u2013\u2014-]+$/u, "")}\u2026`;
  // The most of a word that fits, with `end` after it, by halves; at least one character, so the loop always moves on.
  const head = async (word: string, end: (s: string) => string) => {
    const g = [...graphemes.segment(word)].map((x) => x.segment);
    let [lo, hi] = [1, g.length];
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (await fits(end(g.slice(0, mid).join("")))) lo = mid;
      else hi = mid - 1;
    }
    return g.slice(0, lo).join("");
  };
  const lines: string[] = [];
  const words = text.split(" ");
  let line: string[] = [];
  let whole = true;
  while (words.length) {
    if (await fits([...line, words[0]].join(" "))) line.push(words.shift()!);
    else if (lines.length === max - 1) {
      while (line.length && !(await fits(dots(line.join(" "))))) line.pop();
      return { lines: [...lines, dots(line.length ? line.join(" ") : await head(words[0]!, dots))], whole: false };
    } else if (line.length) {
      lines.push(line.join(" "));
      line = [];
    } else {
      const part = await head(words[0]!, (s) => s);
      lines.push(part);
      whole = false;
      if (part === words[0]) words.shift();
      else words[0] = words[0]!.slice(part.length);
    }
  }
  return { lines: line.length ? [...lines, line.join(" ")] : lines, whole };
}

/** A performer's name's size by its length: 72, 56 or 44 px for up to 30, up to 60 and more characters. */
export const personSize = (name: string) => [72, 56, 44][[...name].length <= 30 ? 0 : [...name].length <= 60 ? 1 : 2]!;

/** Whether a line fits `width` at `size` px, in the title's font or DM Sans. */
export const fitsIn = (width: number, size: number, family: "Inverter" | "DM Sans") => (line: string) =>
  font(family === "Inverter" ? "Inverter-Bold.otf" : "DMSans-Medium.ttf").em(line) * size <= width;

/** `text` in `max` lines at the first of `sizes` (largest first) that keeps it whole; else cut at the last. */
export async function fit(text: string, sizes: number[], max: number, fits: (size: number) => Parameters<typeof wrap>[2]): Promise<{ lines: string[]; size: number }> {
  const [size, ...smaller] = sizes;
  const r = await wrap(text, max, fits(size!));
  return r.whole || !smaller.length ? { lines: r.lines, size: size! } : fit(text, smaller, max, fits);
}

/** The name in 2 lines, at 72, 56 or 44 px, no bigger than its step. */
export const personSizes = (name: string) => [72, 56, 44].filter((s) => s <= personSize(name));
export const fitPerson = (name: string) => fit(name, personSizes(name), 2, (size) => fitsIn(hostLayout(false).column, size, titleFont(name)));

export type PersonShare = {
  /** name: null when it can't be drawn, so the image is the site's own. */
  words: { name: string | null; line: string | null; initials: string };
  path: string;
  alt: string;
};

export function personShare(p: Pick<PublicPerson, "id" | "name" | "headline">): PersonShare {
  const name = drawable(p.name);
  const words = { name, line: drawable(p.headline ?? ""), initials: name ? monogram(name) : "" };
  const version = createHash("sha256").update(JSON.stringify([DESIGN, words])).digest("hex").slice(0, 10);
  return { words, path: `/share/person/${p.id}/${version}.jpg`, alt: p.name };
}

// Explore's image for a kind, a city or both (plan NB25 WZ6; the WZExplore boards): the view's title, over the first
// three of its events that have a picture. Fewer sit left at the same size.

/** A slot: 4:3, three across the frame with 24 between. */
export const SLOT = { width: 346, height: 260, gap: 25 };

/** The view an image is of: the kind and the city only, as its canonical (params.ts seo()): the words, the day and Free
 * share it. */
export const exploreView = (p: Params): Params => ({ ...(p.category && { category: p.category }), ...(p.in && { in: p.in }) });

const slugOf = (city: string) => city.toLowerCase().replaceAll(" ", "-");

/** The view an image's address names ("comedy", "navi-mumbai"; "all" for none), or null when it isn't one of ours. */
export function exploreAt(kind: string, city: string): Params | null {
  const category = categories.find((c) => c.slug === kind)?.slug;
  const name = allCities.find((c) => slugOf(c.name) === city)?.name;
  if ((!category && kind !== "all") || (!name && city !== "all") || (!category && !name)) return null;
  return exploreView({ category, in: name });
}

/** `tone`: behind a poster, which is whole in its slot, as Art (cards.tsx) draws it; null for a 4:3 picture, which fills it. */
export type Slot = { url: string; tone: string | null };
export type ExploreShare = { title: string; pictures: Slot[]; path: string; alt: string };

/** Null for plain Explore, or when none of its events has a picture: the image is the site's own. */
export function exploreShare(p: Params, events: Pick<EventCard, "wide" | "poster" | "tone">[]): ExploreShare | null {
  const view = exploreView(p);
  const pictures = events
    .flatMap((e): Slot[] => (e.wide ? [{ url: e.wide, tone: null }] : e.poster ? [{ url: e.poster, tone: /^#[0-9a-f]{6}$/i.test(e.tone ?? "") ? e.tone! : "#2A2342" }] : []))
    .slice(0, 3);
  if ((!view.category && !view.in) || !pictures.length) return null;
  const { title } = seo(view);
  const version = createHash("sha256").update(JSON.stringify([DESIGN, title, pictures])).digest("hex").slice(0, 10);
  return { title, pictures, path: `/share/explore/${view.category ?? "all"}/${view.in ? slugOf(view.in) : "all"}/${version}.jpg`, alt: title };
}
