import { type DocAudience, PLACEHOLDERS, type Placeholder } from "@orbit/contract";

// Document signing's decisions (contract/src/sign.ts), pure so each is tested as a table in rules.test.ts. Who manages
// a document in Galaxy is the contract's DOC_FEATURE.

// What pdf.ts can write: Windows-1252, the PDF's WinAnsiEncoding. That is Latin-1's printable characters, which keep
// their own byte, and these 27 in its 0x80 to 0x9F, where Latin-1 has control codes: the curly quotes, dashes, bullet
// and ellipsis that text pasted from Google Docs or Word is full of.
export const WIN_ANSI: Readonly<Record<string, number>> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b,
  "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99,
  "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};

// The first character a signed copy can't hold, as `"₹" (U+20B9)`, or null. Line breaks and tabs are fine; other
// control characters aren't, and are named by their code alone.
export function notWinAnsi(s: string): string | null {
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c === 9 || c === 10 || (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || Object.hasOwn(WIN_ANSI, ch)) continue;
    const code = `U+${c.toString(16).toUpperCase().padStart(4, "0")}`;
    return c < 0x20 || (c >= 0x7f && c < 0xa0) ? code : `"${ch}" (${code})`;
  }
  return null;
}

// A blank as written: {{name}}, spaces inside allowed.
const BLANK = /\{\{\s*([^{}]*?)\s*\}\}/g;
const BLANKS = PLACEHOLDERS.map((p) => `{{${p}}}`).join(", ");

// Why a draft can't be published, or null: a character a signed copy can't hold, a blank Orbit can't fill (or {{host}}
// on a staff paper), a brace left over, or a title on more than one line (the signed copy's block shows it as one).
export function publishIssue(d: { title: string; body: string; audience: DocAudience }): string | null {
  if (/\p{Cc}/u.test(d.title)) return "The title is one line. Take out its line breaks and tabs.";
  for (const [where, text] of [["title", d.title], ["text", d.body]] as const) {
    const bad = notWinAnsi(text);
    if (bad) return `The ${where} has ${bad}, which a signed copy can't hold yet. Use Latin letters, digits and punctuation.`;
  }
  if (/\{\{|\}\}/.test(d.title)) return `Blanks go in the text, not the title.`;
  for (const [, name] of d.body.matchAll(BLANK)) {
    if (!(PLACEHOLDERS as readonly string[]).includes(name!)) return `{{${name}}} isn't a blank Orbit can fill. Use ${BLANKS}.`;
    if (name === "host" && d.audience !== "host") return "{{host}} is for host documents only.";
  }
  if (/\{\{|\}\}/.test(d.body.replace(BLANK, ""))) return "A blank is missing a brace. Write each one as {{name}} is.";
  return null;
}

// A value kept to one line: line breaks, tabs and other control characters become one space. A name with a line break
// in it (an account's or a host's allow one) must never write a line of its own into a paper or its signature block.
export const oneLine = (v: string) => v.replace(/[\s\p{Cc}]+/gu, " ").trim();

// The text with its blanks filled, each value on one line (oneLine), or the blanks nothing fills. One pass: a value that
// looks like a blank stays as typed.
export function fill(body: string, values: Partial<Record<Placeholder, string>>): { body: string } | { missing: Placeholder[] } {
  const missing = new Set<Placeholder>();
  const out = body.replace(BLANK, (_, name: Placeholder) => {
    const v = values[name];
    return v === undefined ? (missing.add(name), "") : oneLine(v);
  });
  return missing.size ? { missing: [...missing] } : { body: out };
}

// Whom a document may be asked of: a staff paper from anyone, with no host; a host paper from the host's owner, for it.
export function askIssue(audience: DocAudience, userId: string, hostId: string | undefined, host: { ownerId: string } | null): string | null {
  if (audience === "staff") return hostId ? "Staff documents aren't signed for a host. Leave the host out." : null;
  if (!host) return "Host documents are signed for a host. Give the host's id from its page.";
  return host.ownerId === userId ? null : "Only the host's owner signs for it.";
}

// Current: signed a version at or after the latest one published with resign (any version, when none was). Wording
// fixes publish without resign and keep everyone current.
export function isCurrent(published: { version: number; resign: boolean }[], signed: number[]): boolean {
  const floor = Math.max(1, ...published.filter((v) => v.resign).map((v) => v.version));
  return signed.some((v) => v >= floor);
}

const IST = 5.5 * 3600_000; // India's fixed UTC+5:30
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// {{date}}: the day in India, "4 December 2026".
export const istDay = (ms: number) => {
  const d = new Date(ms + IST);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
// "2026-12-04 15:04:05" in India's time, or UTC with `offset` 0.
export const stamp = (ms: number, offset = IST) => new Date(ms + offset).toISOString().replace("T", " ").slice(0, 19);
