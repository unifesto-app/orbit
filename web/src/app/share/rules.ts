import { createHash } from "node:crypto";
import { categories, type EventCard, formatPrice, HOST_KINDS, type PublicEvent, type PublicHost, type PublicPerson } from "@orbit/contract";
import { cityNamed, type Params, seo } from "../(home)/explore/params.ts";
import { initials, priceRange, when } from "../format.ts";

// What an event's link-preview image says and where its parts go (plan NB25 WZ2; Take W-Z, 17 Dec 2026, drawn by
// docs/context/artifacts/orbit-share-wz/wz.py). Pure, so share.test.ts runs it on Node; draw.ts draws it.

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

/** A line from people, as the image can draw it: emoji and other symbols become spaces, format characters go; null if
 * a letter of another script (Hindi, Telugu…), a number or a currency sign the fonts lack is left, as half a line
 * would mislead ("€5" without the €), or if nothing is. */
export function drawable(s: string): string | null {
  let out = "";
  for (const ch of chars(s)) {
    if (DRAWABLE.test(ch)) out += ch;
    else if (PICTURE.test(ch)) out += " ";
    else if (/[\p{L}\p{M}\p{N}\p{Sc}]/u.test(ch)) return null;
    else if (!/\p{Cf}/u.test(ch)) out += " ";
  }
  return tidy(out);
}

const chars = (s: string) => s.normalize("NFC").replace(/[0-9#*]\uFE0F?\u20E3/gu, " ");
const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/ ([,;:])/g, "$1").replace(/^[\s,;:]+|[\s,;:]+$/g, "") || null;

// Hindi and Telugu lines (plan NB25 WZ7, Q1 (a)). next/og can't shape either script, so Pango draws them (pango.ts):
// their letters in Noto Sans Devanagari or Telugu Bold, Latin words among them in DM Sans, as neither Noto has Latin
// letters. What each Noto draws of its own block, and what all three share (share.test.ts checks them).
export const DEVANAGARI = /^[\u0900-\u097F]$/u;
export const TELUGU =
  /^[\u0C00-\u0C0C\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3C-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55\u0C56\u0C58-\u0C5A\u0C5D\u0C60-\u0C63\u0C66-\u0C6F\u0C77-\u0C7F]$/u;
export const COMMON = /^[\x20-\x23\x25\x27-\x3F\x5B-\x5F\x7B-\x7E\xA0\xD7\xF7\u2013\u2014\u2018\u2019\u201C\u201D\u2026\u20B9]$/u;
const JOINER = /^[\u200C\u200D]$/u; // ZWNJ and ZWJ: part of how some words are spelled in both scripts

export type Script = "deva" | "telu";

/** Which Noto a line is set in: the script most of its Hindi or Telugu letters are in. Null for a line with neither,
 * which next/og draws. */
export function scriptOf(line: string): Script | null {
  let deva = 0, telu = 0;
  for (const ch of line) {
    if (!/\p{L}/u.test(ch)) continue;
    if (DEVANAGARI.test(ch)) deva++;
    else if (TELUGU.test(ch)) telu++;
  }
  return deva + telu === 0 ? null : deva > telu ? "deva" : "telu";
}

/** A line with Hindi or Telugu in it, as Pango can draw it: as drawable(), but keeping both scripts and the joiners
 * inside their words. Null without either script, or with a letter, number or currency sign none of the fonts has. */
export function indic(s: string): string | null {
  let out = "";
  for (const ch of chars(s)) {
    if (DEVANAGARI.test(ch) || TELUGU.test(ch) || DRAWABLE.test(ch)) out += ch;
    else if (JOINER.test(ch) && /[\u0900-\u097F\u0C00-\u0C7F]$/u.test(out)) out += ch;
    else if (PICTURE.test(ch)) out += " ";
    else if (/[\p{L}\p{M}\p{N}\p{Sc}]/u.test(ch)) return null;
    else if (!/\p{Cf}/u.test(ch)) out += " ";
  }
  const line = tidy(out);
  return line && scriptOf(line) ? line : null;
}

/** A line from people as the image draws it: by next/og, else by Pango; null when neither can. */
export const drawn = (s: string) => drawable(s) ?? indic(s);

export type Font = "dm" | Script;

/** The face for the Latin words in a Hindi or Telugu title: Inverter when it has all of them, as titleFont(). */
export const latinFace = (line: string) => (runs(line).every(([f, s]) => f !== "dm" || titleFont(s) === "Inverter") ? "inv" : "dm");

/** A Hindi or Telugu line in runs by font: each script in its Noto, Latin in DM Sans ("dm"), and spaces, digits and
 * punctuation (which all three have) in the run they're in, or in `first`'s Noto at the start. */
export function runs(line: string, first: Script = scriptOf(line) ?? "telu"): [Font, string][] {
  const out: [Font, string][] = [];
  for (const ch of line) {
    const own: Font | null = DEVANAGARI.test(ch) ? "deva" : TELUGU.test(ch) ? "telu" : COMMON.test(ch) || JOINER.test(ch) ? null : "dm";
    const last = out.at(-1);
    if (last && (!own || own === last[0])) last[1] += ch;
    else out.push([own ?? first, ch]);
  }
  return out;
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

/** How long an answer at /share/… may be kept (plan NB25, Decision): a current address never changes, so a year; an
 * old version in the address gets today's image for 5 minutes; a picture that couldn't be read gives the no-picture
 * state for a minute; the site default, when the API can't be read in time, is not kept at all. */
export const CACHE = {
  current: "public, max-age=31536000, immutable",
  old: "public, max-age=300",
  noPicture: "public, max-age=60",
  fallback: "no-store",
} as const;

/** The version an address names: the 10 hex characters before .jpg, or null if it isn't one. */
export const versionOf = (file: string) => /^([0-9a-f]{10})\.jpg$/.exec(file)?.[1] ?? null;

/** An upload's path on the API, or null for anything but one: the share route fetches only these. */
export const mediaPath = (url: string): string | null => {
  try {
    const p = new URL(url).pathname;
    return /^\/media\/(users|hosts|content|events)\/[0-9a-f-]{36}\/[\w-]{22}\.webp$/.test(p) ? p : null;
  } catch {
    return null;
  }
};

export type EventShare = {
  words: { title: string | null; when: string; where: string | null; price: string | null };
  picture: { url: string; ratio: Ratio } | null;
  path: string;
  alt: string;
};

export function eventShare(e: PublicEvent): EventShare {
  const words = {
    title: drawn(e.title),
    when: when(e.startsAt),
    where: e.place ? drawn(`${e.place.venue}, ${e.place.city}`) : "Online",
    price: priceWords(e.tiers),
  };
  const picture = e.wide ? { url: e.wide, ratio: "4:3" as const } : e.poster ? { url: e.poster, ratio: "3:4" as const } : null;
  // The address changes with what's drawn, so a changed title, date, price or picture is a new preview.
  const version = createHash("sha256").update(JSON.stringify([DESIGN, words, picture])).digest("hex").slice(0, 10);
  return { words, picture, path: `/share/event/${e.slug}/${version}.jpg`, alt: e.title };
}

// A host's (plan NB25 WZ4; boards WZHost, WZHostLong, WZHostNoBanner): the 96 px logo, the name with the tick, kind ·
// city, and the banner at 4:3; no banner: the logo, or the monogram, as the 518 square, and no small one.

export const LOGO = 96, TICK = 34;
/** The words' column: beside the banner, or 522 beside the 518 square when there's none. */
export const hostColumn = (banner: boolean) => (banner ? column("4:3") : W - 2 * PAD - PH - GAP);
export const PEARL = "#F5EEE0", LILAC = "#BEB6E8";

/** The name's size by its length: 52, 44 or 36 px for up to 30, up to 60 and more characters. */
export function nameSize(name: string): number {
  const n = [...name].length;
  return n <= 30 ? 52 : n <= 60 ? 44 : 36;
}

// Characters a name keeps at each size before it's cut: three lines in the 349 px column at Inverter's 0.38 em a
// character, less the tick (the long-name board cuts at "…Musicians, Poets…"). Only past 60, at 36 px, does it cut.
const NAME_BUDGET: Record<number, number> = { 52: 30, 44: 60, 36: 56 };

/** A name cut to its size's budget at a word, ending "…": Satori's own line cut would drop the tick after it. */
export function cutName(name: string): string {
  const ch = [...name];
  const budget = NAME_BUDGET[nameSize(name)]!;
  if (ch.length <= budget) return name;
  const head = ch.slice(0, budget).join("");
  // A whole word when the cut falls between words, else back to the last space.
  const word = /[\s,;:.!?–—-]/.test(ch[budget]!) ? head : head.replace(/\s+\S*$/, "");
  return `${(word || head).replace(/[\s,;:.–—-]+$/, "")}…`;
}

// Resolution's capitals and digits (share.test.ts checks them against the font): the monogram's initials.
export const RESOLUTION = /^[A-Z0-9\xC0-\xD6\xD8-\xDE\u0100-\u0125\u0128-\u0131\u0134-\u0137\u0139-\u013E\u0141-\u0148\u014C-\u0165\u0168-\u017E]$/u;

/** The page's monogram, "TA", in what Resolution draws; null when none of it is. */
export const monogram = (name: string) => [...initials(name)].filter((c) => RESOLUTION.test(c)).join("") || null;

export type HostShare = {
  words: { name: string | null; size: number; tick: boolean; line: string | null };
  logo: string | null;
  banner: string | null;
  monogram: string | null;
  path: string;
  alt: string;
};

export function hostShare(h: PublicHost): HostShare {
  const name = drawn(h.name);
  // The size is the whole name's: a cut one is still a long one. A Hindi or Telugu name is sized and cut as it's drawn.
  const words = {
    name: name && (scriptOf(name) ? name : cutName(name)),
    size: nameSize(name ?? ""),
    tick: h.verified,
    line: drawn(`${HOST_KINDS[h.kind]} · ${h.city}`),
  };
  const share = { words, logo: h.logo, banner: h.banner, monogram: monogram(h.name) };
  const version = createHash("sha256").update(JSON.stringify([DESIGN, share])).digest("hex").slice(0, 10);
  return { ...share, path: `/share/host/${h.slug}/${version}.jpg`, alt: h.name };
}

// A performer's (plan NB25 WZ5; boards WZPerson, WZPersonLong): the name and headline beside the monogram circle at 518,
// until the API has people's photos.

export const PLUM = "#493F6F";

/** The name's size by its length: 72, 56 or 44 px for up to 20, up to 40 and more characters; cut at 2 lines. */
export function personSize(name: string): number {
  const n = [...name].length;
  return n <= 20 ? 72 : n <= 40 ? 56 : 44;
}
export const PERSON_LINES = 2, HEADLINE_LINES = 3;

export type PersonShare = { words: { name: string; size: number; headline: string | null }; monogram: string | null; path: string; alt: string };

/** Null when the name can't be drawn (a script but Latin, Hindi and Telugu): the page keeps the site's image (Q1). */
export function personShare(p: PublicPerson): PersonShare | null {
  const name = drawn(p.name);
  if (!name) return null;
  const share = { words: { name, size: personSize(name), headline: drawn(p.headline) }, monogram: monogram(p.name) };
  const version = createHash("sha256").update(JSON.stringify([DESIGN, share])).digest("hex").slice(0, 10);
  return { ...share, path: `/share/person/${p.id}/${version}.jpg`, alt: p.name };
}

// Explore's (plan NB25 WZ6; boards WZExplore, WZExploreFew): the view's title over up to three of its events' pictures,
// 4:3 each, sitting left. A category and a city make the view (as its canonical); words, a day or Free share its image.

export const SLOTS = 3, SLOT_GAP = 24;
export const SLOT_W = (W - 2 * PAD - (SLOTS - 1) * SLOT_GAP) / SLOTS; // 346.67
export const SLOT_H = (SLOT_W * 3) / 4; // 260
export const FILL = "#2A2342";
// Only the API's own #rrggbb, as cards.tsx takes it.
const tone = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : FILL);

export type View = Pick<Params, "category" | "in">;
/** The view a page's image is for: its category and city, the parts its canonical keeps. */
export const viewOf = (p: Params): View => ({ ...(p.category && { category: p.category }), ...(p.in && { in: p.in }) });

/** "comedy-in-hyderabad", "comedy", "in-new-delhi": the view in an address. */
export const exploreKey = (v: View) => [v.category, v.in && `in-${v.in.toLowerCase().replaceAll(" ", "-")}`].filter(Boolean).join("-");

/** The view an address names, or null when it isn't one (an unknown category or city, or neither). */
export function viewNamed(key: string): View | null {
  const c = categories.find((c) => key === c.slug || key.startsWith(`${c.slug}-in-`));
  const rest = c ? key.slice(c.slug.length) : `-${key}`;
  if (!rest) return { category: c!.slug };
  const city = rest.startsWith("-in-") ? cityNamed(rest.slice(4).replaceAll("-", " ")) : undefined;
  return city ? { ...(c && { category: c.slug }), in: city } : null;
}

export type Slot = { url: string; ratio: Ratio; tone: string };
export type ExploreShare = { title: string; slots: Slot[]; path: string; alt: string };

/** The view's card from its events, in their order: the first three with a picture (Q3), the 4:3 before the poster.
 * Null for plain /explore, or with no pictures: the site's own image. */
export function exploreShare(v: View, events: EventCard[]): ExploreShare | null {
  if (!v.category && !v.in) return null;
  const slots = events
    .filter((e) => e.status !== "cancelled" && (e.wide || e.poster))
    .slice(0, SLOTS)
    .map((e): Slot => ({ url: (e.wide ?? e.poster)!, ratio: e.wide ? "4:3" : "3:4", tone: tone(e.tone) }));
  if (!slots.length) return null;
  const title = seo(v).title;
  const version = createHash("sha256").update(JSON.stringify([DESIGN, title, slots])).digest("hex").slice(0, 10);
  return { title, slots, path: `/share/explore/${exploreKey(v)}/${version}.jpg`, alt: title };
}
