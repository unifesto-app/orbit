// A venue's Week in the Console (WEB47, UI pattern 27): seven openings side by side. The address's days, the hours the
// grid spans, each day's blocks in lanes, the words on them and where the popover sits, worked out here so they're tested
// without a browser. Times are the API's ISO instants, said in India time. The rest of a booking's words are venue.ts's.
import type { CounterStation, SlotClaim, VenueWeek } from "@orbit/contract";
import { dayWords, opensWord, spanWords, type Standing, stateOf, units } from "./venue.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
const ms = (at: string) => Date.parse(at);
export type WeekDay = VenueWeek["days"][number];

// ---------- Days in the address ----------
/** An India day as the address has it: "2026-12-21". */
export const dayKey = (at: string) => new Date(ms(at) + IST).toISOString().slice(0, 10);
/** A day from the address, or undefined for anything that isn't a real one the API takes. */
export function dayParam(x: unknown) {
  if (typeof x !== "string" || !/^2[01]\d\d-\d\d-\d\d$/.test(x) || x > "2100-01-01") return undefined;
  const t = Date.parse(`${x}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === x ? x : undefined;
}
/** `n` days on from a day in the address. */
export const addDays = (key: string, n: number) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** The Monday of a day's week. */
export const mondayOf = (key: string) => addDays(key, -((new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7));
/** Noon that day: always in the day's own opening, as the one before closes by 6 AM. What GET …/day takes. */
export const noonOf = (key: string) => `${key}T12:00:00+05:30`;

/** The page's title: "21 to 27 Dec", "28 Dec to 3 Jan". */
export function rangeWords(days: readonly WeekDay[]) {
  const [a, b] = [days[0], days[days.length - 1]].map((d) => dayWords(d.opening.day).slice(4));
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
export type More = Box & { n: number; lanes: number };

const meet = (a: Box, b: Box) => a.top < b.top + b.height && b.top < a.top + a.height;
// Boxes in runs that touch, each run its own overlap group; soonest first.
function runs<T extends Box>(boxes: readonly T[]) {
  const out: T[][] = [];
  let end = -Infinity;
  for (const b of [...boxes].sort((x, y) => x.top - y.top)) {
    if (b.top >= end) out.push([]);
    out[out.length - 1].push(b);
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
        const top = r[0].top;
        // One alone there is itself, not "+1".
        if (r.length === 1) blocks.push({ ...r[0], lane: LANES - 1, lanes: n });
        else more.push({ n: r.length, lanes: n, top, height: Math.max(...r.map((b) => b.top + b.height)) - top });
      }
  }
  return { blocks: blocks.sort((a, b) => a.top - b.top || a.lane - b.lane), more };
}

/** Where `now` falls on a day's column, in hours from the grid's first; null while that day isn't open. */
export function nowAt(d: WeekDay, first: number, now: number) {
  const o = d.opening;
  return ms(o.opens) <= now && now < ms(o.closes) ? (now - ms(o.day)) / HOUR - first : null;
}

/** An hour's height on the page, in px; the stylesheet's --hour is set from it. */
export const HOUR_PX = 56;
/** How many of a block's 16px lines go to who and to the rest: half an hour has one line, for both. */
export function linesIn(height: number) {
  const all = Math.floor((height * HOUR_PX - 8) / 16);
  const who = all > 3 ? 2 : 1;
  return { who, rest: all - who };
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

// ---------- The popover ----------
type Rect = { left: number; top: number; width: number; height: number };
const GAP = 10;
/**
 * The popover's corner beside its block, on screen: to the right, else the left, else under it, else over it. All in the
 * window's own coordinates.
 */
export function place(at: Rect, pop: { width: number; height: number }, win: { width: number; height: number }) {
  const inX = (x: number) => Math.max(GAP, Math.min(x, win.width - GAP - pop.width));
  const inY = (y: number) => Math.max(GAP, Math.min(y, win.height - GAP - pop.height));
  const right = at.left + at.width + GAP;
  const left = at.left - GAP - pop.width;
  if (right + pop.width <= win.width - GAP) return { left: right, top: inY(at.top) };
  if (left >= GAP) return { left, top: inY(at.top) };
  const under = at.top + at.height + GAP;
  return { left: inX(at.left), top: under + pop.height <= win.height - GAP ? under : inY(at.top - GAP - pop.height) };
}
