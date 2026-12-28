// A venue's Week as the Console (WEB47) and Play Partner (PLAY15) both draw it: the hours a grid spans, each day's blocks in
// lanes, and the words on them, with the time and standing words they're made of. Pure, so week.test.ts runs it on Node.
// Times are the API's ISO instants, said in India time.
import type { CounterStation, SlotClaim, VenueDay, VenueWeek } from "./slots.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const IST = 330 * MIN;
const EARLY = 15 * MIN; // check-in opens this long before the start
export const NO_SHOW = 15 * MIN; // and a booking nobody came for can be released this long after it
const iso = (ms: number) => new Date(ms).toISOString();
const ms = (at: string) => Date.parse(at);
export type WeekDay = VenueWeek["days"][number];
type Opening = VenueDay["opening"];

// ---------- Time and station words ----------
// "7 PM" or "7:30 PM", India time.
export function clock(at: string) {
  const d = new Date(Date.parse(at) + IST);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
/** "PC" → "PCs", "pitch" → "pitches", "box" → "boxes". */
export const plural = (u: string) => (/(s|sh|ch|x|z)$/i.test(u) ? `${u}es` : `${u}s`);
/** "1 PC", "2 pitches". */
export const units = (s: Pick<CounterStation, "unit">, n: number) => `${n} ${n === 1 ? s.unit : plural(s.unit)}`;
/** A time as the page says it: "6 PM", "6:30 PM", "midnight". */
export const hourAt = (at: string) => (clock(at) === "12 AM" ? "midnight" : clock(at));
/** "6 to 8 PM", "11 AM to 1 PM", "10 PM to midnight": the first AM or PM goes when both share it. */
export function spanWords(from: string, to: string) {
  const a = hourAt(from);
  const b = hourAt(to);
  return a.slice(-2) === b.slice(-2) && b !== "midnight" ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`;
}
/** "Fri 11 Dec". */
export function dayWords(at: string) {
  const d = new Date(ms(at) + IST);
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`;
}
/** What a booking holds: "2 PCs", "PC", or the kind's name for one booked whole ("5-a-side football"). */
export const what = (s: Pick<CounterStation, "name" | "unit" | "whole">, n: number) => (n > 1 ? units(s, n) : s.whole ? s.name : s.unit);
/** An opening hour, as Opens lists them: "12 AM" to "11 PM". */
export const opensWord = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
/** Another day's hours, under its own title: "Open 6 AM to midnight", "Closed". */
export const hoursLine = (o: Opening) => (o.opens === o.closes ? "Closed" : `Open ${hourAt(o.opens)} to ${hourAt(o.closes)}`);

// ---------- Where a booking stands ----------
export type Dot = "in" | "soon" | "late" | "gone";
export type Standing = { word: string; dot: Dot; check: boolean; release: boolean };

/**
 * Where a booking stands: its word, its dot (in: lilac; soon: a lilac ring; late: amber; gone: grey), whether Check in
 * shows (check-in open and not everyone in) and whether it can be released (15 minutes on, nobody in). Null for a
 * lapsed hold, or anything that isn't a booking.
 */
export function stateOf(c: SlotClaim, now: number, charges = true): Standing | null {
  if (c.kind !== "booking") return null;
  const no = { check: false, release: false };
  if (c.status === "held") {
    if (!c.holdEndsAt || ms(c.holdEndsAt) <= now) return null;
    return { word: `${charges ? "Paying" : "Holding"}, ${Math.ceil((ms(c.holdEndsAt) - now) / MIN)} min left`, dot: "soon", ...no };
  }
  if (c.status === "released") return { word: "Released", dot: "gone", ...no };
  if (c.status === "refunded") return { word: "Refunded", dot: "gone", ...no };
  const start = ms(c.start);
  const end = ms(c.end);
  if (c.status === "checked_in" || c.admitted > 0) {
    if (c.admitted < c.count) return { word: `${c.admitted} of ${c.count} in`, dot: "in", check: now < end, release: false };
    return { word: c.checkedInAt ? `Checked in ${clock(c.checkedInAt)}` : "Checked in", dot: "in", ...no };
  }
  if (now >= end) return { word: "Never came", dot: "gone", ...no };
  if (now < start - EARLY) return { word: `Check-in opens ${clock(iso(start - EARLY))}`, dot: "soon", ...no };
  if (now < start) return { word: "Check-in open", dot: "soon", check: true, release: false };
  const m = Math.max(1, Math.floor((now - start) / MIN));
  return { word: `Late, ${m} minute${m === 1 ? "" : "s"}`, dot: "late", check: true, release: now >= start + NO_SHOW };
}

// ---------- Days ----------
/** An India day as the address has it: "2026-12-21". */
export const dayKey = (at: string) => new Date(ms(at) + IST).toISOString().slice(0, 10);
/** `n` days on from a day in the address. */
export const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** The Monday of a day's week. */
export const mondayOf = (key: string) => addDays(key, -((new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7));
/** The page's title: "21 to 27 Dec", "28 Dec to 3 Jan". */
export function rangeWords(days: readonly { opening: Pick<Opening, "day"> }[]) {
  const [a, b] = [days[0]!, days[days.length - 1]!].map((d) => dayWords(d.opening.day).slice(4)) as [string, string];
  return a.slice(-3) === b.slice(-3) ? `${a.slice(0, -4)} to ${b}` : `${a} to ${b}`;
}

// ---------- The grid ----------
/** The week's earliest opening and latest close, in hours from each day's own midnight (26 is 2 AM); null, closed all week. */
export function spanOf(days: readonly WeekDay[]): [number, number] | null {
  const open = days.map((d) => d.opening).filter((o) => o.opens !== o.closes);
  if (!open.length) return null;
  return [Math.min(...open.map((o) => (ms(o.opens) - ms(o.day)) / HOUR)), Math.max(...open.map((o) => (ms(o.closes) - ms(o.day)) / HOUR))];
}
/** An hour line's words: "6 PM", "midnight", "1 AM". */
export const hourWord = (h: number) => (h === 24 ? "midnight" : opensWord(h % 24));

/** Lanes side by side in a day; more than this at once and the last one is "+N". A third is too narrow for a name. */
export const LANES = 2;
const LEAST = 0.5; // the shortest a block is drawn, in hours: a walk-in freed after 5 minutes can still be read and tapped
type Box = { top: number; height: number };
export type Block = Box & { claim: SlotClaim; lane: number; lanes: number };
export type More = Box & { n: number; lanes: number; claims: SlotClaim[] };

const meet = (a: Box, b: Box) => a.top < b.top + b.height && b.top < a.top + a.height;
// Boxes in runs that touch, each run its own overlap group; soonest first.
function runs<T extends Box>(boxes: readonly T[]) {
  const out: T[][] = [];
  let end = -Infinity;
  for (const b of [...boxes].sort((x, y) => x.top - y.top)) {
    if (b.top >= end) out.push([]);
    out[out.length - 1]!.push(b);
    end = Math.max(end, b.top + b.height);
  }
  return out;
}

/**
 * A day's claims as blocks, in hours from the grid's first. Ones at the same time go side by side, as wide as their
 * group allows, a longer one first; past LANES at once, the last lane turns to "+N" over the rest. A released booking takes nothing any
 * more, so it's placed after the live ones and is the first to go under "+N". Refunded ones and archived kinds are left
 * out, as the day leaves them.
 */
export function column(d: WeekDay, live: ReadonlyMap<string, CounterStation>, first: number): { blocks: Block[]; more: More[] } {
  const zero = ms(d.opening.day) + first * HOUR;
  const opens = (ms(d.opening.opens) - zero) / HOUR;
  const closes = (ms(d.opening.closes) - zero) / HOUR;
  const boxes = d.claims
    .filter((c) => c.status !== "refunded" && live.has(c.stationId))
    .map((claim) => {
      const from = Math.max((ms(claim.start) - zero) / HOUR, opens);
      const top = Math.max(opens, Math.min(from, closes - LEAST));
      return { claim, top, height: Math.max(Math.min((ms(claim.end) - zero) / HOUR, closes) - top, LEAST), lane: 0 };
    });
  const blocks: Block[] = [];
  const more: More[] = [];
  for (const run of runs(boxes)) {
    const lanes: (typeof boxes)[] = [];
    for (const b of [...run].sort((x, y) => Number(x.claim.status === "released") - Number(y.claim.status === "released") || x.top - y.top || y.height - x.height)) {
      const free = lanes.findIndex((l) => !l.some((o) => meet(o, b)));
      b.lane = free < 0 ? lanes.length : free;
      (lanes[b.lane] ??= []).push(b);
    }
    const over = lanes.length > LANES;
    const n = over ? LANES : lanes.length;
    for (const b of run) if (!over || b.lane < LANES - 1) blocks.push({ ...b, lanes: n });
    if (over)
      for (const r of runs(run.filter((b) => b.lane >= LANES - 1))) {
        const top = r[0]!.top;
        // One alone there is itself, not "+1".
        if (r.length === 1) blocks.push({ ...r[0]!, lane: LANES - 1, lanes: n });
        else more.push({ n: r.length, lanes: n, claims: r.map((b) => b.claim), top, height: Math.max(...r.map((b) => b.top + b.height)) - top });
      }
  }
  return { blocks: blocks.sort((a, b) => a.top - b.top || a.lane - b.lane), more };
}

/** Where `now` falls on a day's column, in hours from the grid's first; null while that day isn't open. */
export function nowAt(d: WeekDay, first: number, now: number) {
  const o = d.opening;
  return ms(o.opens) <= now && now < ms(o.closes) ? (now - ms(o.day)) / HOUR - first : null;
}

// ---------- Words ----------
/** How a block is drawn; its words say the same. */
export type Look = "booking" | "held" | "released" | "walkin" | "block" | "event";
export type Said = { look: Look; who: string; flag: string; station: string; when: string; state: Standing };

/** A claim's words: who, its station ("Gaming PC × 2"), a short flag for the block, when, and where it stands. */
export function claimWords(c: SlotClaim, s: CounterStation, now: number): Said {
  const station = c.count > 1 ? `${s.name} × ${c.count}` : s.name;
  const when = `${dayWords(c.start).slice(0, -4)}, ${spanWords(c.start, c.end)}`;
  const over = ms(c.end) <= now;
  const still = (word: string, dot: Standing["dot"]): Standing => ({ word, dot, check: false, release: false });
  if (c.kind === "walkin")
    return { look: "walkin", who: "Walk-in", flag: "", station, when, state: c.status === "freed" ? still("Freed early", "gone") : over ? still("Left", "gone") : still("Here now", "in") };
  if (c.kind === "block") {
    const flag = c.event ? "Event" : "Blocked";
    const lifted = c.status === "ended";
    return {
      look: c.event ? "event" : "block", who: c.why?.trim() || flag, flag, station, when,
      state: still(lifted ? "Lifted early" : c.event ? "Held for an event" : `${units(s, c.count)} blocked`, over ? "gone" : "soon"),
    };
  }
  const state = stateOf(c, now, s.charges) ?? still("Hold ran out", "gone");
  const flag =
    c.status === "held" ? (s.charges ? "Paying" : "Holding")
    : c.status === "released" ? "Released"
    : state.dot === "in" ? (c.admitted < c.count ? state.word : "Checked in")
    : state.dot === "late" ? "Late"
    : over ? "Never came"
    : "";
  return { look: c.status === "held" ? "held" : c.status === "released" ? "released" : "booking", who: c.who?.trim() || "Someone", flag, station, when, state };
}
