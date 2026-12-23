import { createHash } from "node:crypto";
import { formatPrice, type PublicEvent } from "@orbit/contract";
import { priceRange, when } from "../format.ts";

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
  for (const ch of s.normalize("NFC").replace(/[0-9#*]\uFE0F?\u20E3/gu, " ")) {
    if (DRAWABLE.test(ch)) out += ch;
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
    price: priceWords(e.tiers),
  };
  const picture = e.wide ? { url: e.wide, ratio: "4:3" as const } : e.poster ? { url: e.poster, ratio: "3:4" as const } : null;
  // The address changes with what's drawn, so a changed title, date, price or picture is a new preview.
  const version = createHash("sha256").update(JSON.stringify([DESIGN, words, picture])).digest("hex").slice(0, 10);
  return { words, picture, path: `/share/event/${e.slug}/${version}.jpg`, alt: e.title };
}

/** What an image answer is, for its Cache-Control (plan NB25 WZ3): the current version is the same image for good;
 * an old version gets today's for 5 minutes; a cancelled event's, the site's own image, as long; the no-picture state
 * when the picture couldn't be read, a minute, so the next ask tries it again; the site's image when the event couldn't
 * be read, never kept. */
export type Answer = "current" | "old" | "cancelled" | "noPicture" | "fallback";
export const cacheControl = (a: Answer) =>
  ({
    current: "public, max-age=31536000, immutable",
    old: "public, max-age=300",
    cancelled: "public, max-age=300",
    noPicture: "public, max-age=60",
    fallback: "no-store",
  })[a];

/** An event picture's key under one of `bases` (the API's public /media addresses), or null: only such a file is
 * fetched, never any other address from event data. */
export function mediaKey(url: string, bases: string[]): string | null {
  const at = bases.find((b) => url.startsWith(b));
  const key = at ? url.slice(at.length) : "";
  return /^events\/[0-9a-f-]{36}\/[\w-]{22}\.webp$/.test(key) ? key : null;
}
