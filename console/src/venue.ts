// A venue's Today and Venue in the Console (WEB25, docs/context/web25-console-venue.md; VenueToday.dc.html,
// VenueSetup.dc.html): the day's bars, Next up, the state words, the kind and hours forms and the PUT, worked out here
// so they're tested without a browser. Rules ported from Play Partner (host/src/station/day.ts, venue.ts, words.ts):
// the Console can't import the app. Times are the API's ISO instants, said in India time; money is paise.
import { EditStation, NewStation, type CounterStation, type SlotClaim, type StationRow, type VenueDay, type VenueEventAsk, type VenueSettings, type VenueSetup, Week } from "@orbit/contract";
import { clock, rupees } from "./home.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const IST = 330 * MIN;
const EARLY = 15 * MIN; // check-in opens this long before the start
const NO_SHOW = 15 * MIN; // and a booking nobody came for can be released this long after it
const SOON = 2 * HOUR; // Next up looks this far ahead
const iso = (ms: number) => new Date(ms).toISOString();
const ms = (at: string) => Date.parse(at);

// ---------- Words ----------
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

// ---------- The day ----------
export type Opening = VenueDay["opening"];
export type State = "closed" | "before" | "open" | "after";
/** Where `now` is against the opening; a closed day opens and closes at its midnight. */
export const stateNow = (o: Opening, now: number): State =>
  o.opens === o.closes ? "closed" : now < ms(o.opens) ? "before" : now < ms(o.closes) ? "open" : "after";

/** Another day's hours, under its own title: "Open 6 AM to midnight", "Closed". */
export const hoursLine = (o: Opening) => (o.opens === o.closes ? "Closed" : `Open ${hourAt(o.opens)} to ${hourAt(o.closes)}`);
/** Whether an opening is the one now is in, or the India day now is on; any other is another day's (from Week). */
export const isToday = (o: Opening, now: number) => stateNow(o, now) === "open" || Math.floor((ms(o.day) + IST) / DAY) === Math.floor((now + IST) / DAY);

/** The header's grey line, before "· As of …": "Fri 11 Dec · open 6 AM to midnight". */
export function openLine(o: Opening, now: number) {
  const day = dayWords(o.day);
  const s = stateNow(o, now);
  if (s === "closed") return `${day} · Closed today`;
  if (s === "before") return `${day} · opens ${hourAt(o.opens)}`;
  if (s === "after") return `${day} · closed at ${hourAt(o.closes)}`;
  return `${day} · open ${hourAt(o.opens)} to ${hourAt(o.closes)}`;
}

// A claim that takes its stations: refunded and released take nothing; a hold only while it's live.
const takes = (c: SlotClaim, now: number) =>
  c.status !== "refunded" && c.status !== "released" && (c.status !== "held" || (!!c.holdEndsAt && ms(c.holdEndsAt) > now));
const covers = (c: SlotClaim, at: number) => ms(c.start) <= at && at < ms(c.end);

export type CellKind = "booked" | "walkin" | "block" | "free";
export type Tally = Record<CellKind, number>;
export type Column = { at: string; past: boolean; now: boolean; n: Tally; cells: { kind: CellKind; flex: number }[] };
export type Bar = { station: CounterStation; columns: Column[]; now: Tally | null; ticks: { label: string; left: number }[]; nowLeft: number | null };
const ORDER: CellKind[] = ["booked", "walkin", "block", "free"];

/** What's on a station at `at`: booked (live holds too), walk-ins and blocks from the claims, free as the API counts it. */
function tally(day: VenueDay, s: CounterStation, at: number, now: number): Tally {
  const n: Tally = { booked: 0, walkin: 0, block: 0, free: 0 };
  for (const c of day.claims)
    if (c.stationId === s.id && takes(c, now) && covers(c, at)) n[c.kind === "booking" ? "booked" : c.kind] += c.count;
  const list = day.free[s.id] ?? [];
  const f = list.find((x) => ms(x.at) <= at && at < ms(x.at) + 30 * MIN);
  n.free = f ? f.free : Math.max(s.count - n.booked - n.walkin - n.block, 0);
  return n;
}

/**
 * A bar a live kind: a column a step (60 minutes for pitches and courts, 30 for gaming), each the kind's count as stacked
 * cells. The column `now` is in reads as it is now (a station freed early this step is free again). Over 16 of a kind,
 * each column splits by share. Ticks every 3 hours from opening; the now line while open.
 */
export function bars(day: VenueDay, now: number): Bar[] {
  const opens = ms(day.opening.opens);
  const closes = ms(day.opening.closes);
  const open = stateNow(day.opening, now) === "open";
  const span = closes - opens;
  const ticks: Bar["ticks"] = [];
  for (let t = opens; t < closes; t += 3 * HOUR) ticks.push({ label: hourAt(iso(t)), left: ((t - opens) / span) * 100 });
  return day.stations
    .filter((s) => !s.archived)
    .map((s) => {
      const step = s.step * MIN;
      const columns: Column[] = [];
      for (let t = opens; t < closes; t += step) {
        const isNow = t <= now && now < t + step;
        const n = tally(day, s, isNow ? now : t, now);
        const on = ORDER.filter((k) => n[k] > 0);
        const cells = s.count > 16 ? on.map((kind) => ({ kind, flex: n[kind] })) : on.flatMap((kind) => Array.from({ length: n[kind] }, () => ({ kind, flex: 1 })));
        columns.push({ at: iso(t), past: t + step <= now, now: isNow, n, cells });
      }
      const cur = open ? (columns.find((c) => c.now)?.n ?? null) : null;
      return { station: s, columns, now: cur, ticks, nowLeft: open ? ((now - opens) / span) * 100 : null };
    });
}

/** Under a kind's name: "1 of 2 pitches free now", "Free now" / "In use now" for one; shut, "2 pitches". */
export function freeNow(s: Pick<CounterStation, "count" | "unit">, n: Tally | null) {
  if (!n) return units(s, s.count);
  if (s.count === 1) return n.free > 0 ? "Free now" : "In use now";
  return `${n.free} of ${s.count} ${plural(s.unit)} free now`;
}

/** The bar's spoken line: "5-a-side football now: 1 booked, 1 free"; shut, "5-a-side football: 2 pitches, closed now". */
export function barLabel(b: Bar) {
  const s = b.station;
  if (!b.now) return `${s.name}: ${units(s, s.count)}, closed now`;
  const n = b.now;
  const parts = [n.booked && `${n.booked} booked`, n.walkin && `${n.walkin} walk-in${n.walkin > 1 ? "s" : ""}`, n.block && `${n.block} blocked`, `${n.free} free`];
  return `${s.name} now: ${parts.filter(Boolean).join(", ")}`;
}

/** The step a walk-in or block starts at: the one `now` is in, floored in India time. */
export const stepStart = (step: number, now: number) => Math.floor((now + IST) / (step * MIN)) * step * MIN - IST;
/** Block's Till closing: whole hours from the current step to closing, while that's 14 hours or less; else null. */
export function tillClosing(step: number, closes: string, now: number) {
  const h = Math.ceil((ms(closes) - stepStart(step, now)) / HOUR);
  return h >= 1 && h <= 14 ? h : null;
}

// ---------- Bookings: Next up, the nudge, search ----------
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

/** Next up: bookings starting within two hours and not yet ended (checked-in and released ones too), and live holds; soonest first. */
export function nextUp(claims: readonly SlotClaim[], now: number) {
  return claims
    .filter((c) => {
      if (c.kind !== "booking" || c.status === "refunded" || ms(c.end) <= now) return false;
      if (c.status === "held") return !!c.holdEndsAt && ms(c.holdEndsAt) > now;
      return ms(c.start) <= now + SOON;
    })
    .sort((a, b) => ms(a.start) - ms(b.start));
}

/** The nudge's booking: the first paid one 15 minutes past its start with nobody in, while open and not waited on. */
export const noShow = (claims: readonly SlotClaim[], now: number, open: boolean, waited: ReadonlySet<string>) =>
  open ? claims.find((c) => c.kind === "booking" && c.status === "paid" && c.admitted === 0 && now >= ms(c.start) + NO_SHOW && now < ms(c.end) && !waited.has(c.id)) : undefined;

/** What Release does, said before it: "Release it and it's free again; Rahul is told, with no refund." */
export const releaseLine = (c: SlotClaim) =>
  `Release ${c.count > 1 ? "them and they're" : "it and it's"} free again; ${(c.who?.trim() || "Someone").split(/\s+/)[0]} is told, with no refund.`;
/** The nudge's words: "Rahul hasn't come", "Rahul Verma booked a pitch from 6 PM, 15 minutes ago. Release it …". */
export function nudge(c: SlotClaim, s: Pick<CounterStation, "unit">, now: number) {
  const who = c.who?.trim() || "Someone";
  const first = who.split(/\s+/)[0]!;
  const m = Math.floor((now - ms(c.start)) / MIN);
  const held = c.count > 1 ? units(s, c.count) : `${/^[aeiou]/i.test(s.unit) ? "an" : "a"} ${s.unit}`;
  return {
    title: `${first} hasn't come`,
    line: `${who} booked ${held} from ${clock(c.start)}, ${m} minute${m === 1 ? "" : "s"} ago. ${releaseLine(c)}`,
  };
}

/** A whole day's bookings, soonest first, for a day that isn't today: refunded ones and lapsed holds left out. */
export const booked = (claims: readonly SlotClaim[], now: number) =>
  claims.filter((c) => c.kind === "booking" && c.status !== "refunded" && stateOf(c, now) !== null).sort((a, b) => ms(a.start) - ms(b.start));

/** Today's bookings whose name holds `text`, any case; nothing for an empty search. */
export function find(claims: readonly SlotClaim[], text: string, now: number) {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  return claims.filter((c) => c.kind === "booking" && c.status !== "refunded" && (c.who ?? "").toLowerCase().includes(t) && (c.status !== "held" || stateOf(c, now) !== null));
}

// ---------- Venue: kinds ----------
/** "2 pitches · ₹1,200 an hour · ₹900 on weekdays, 6 AM to 4 PM". */
export function kindLine(s: Pick<StationRow, "count" | "unit" | "pricePaise" | "offPeak">) {
  const o = s.offPeak;
  const hr = (h: number) => (h % 24 === 0 ? "midnight" : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`);
  const off = o ? ` · ${rupees(o.pricePaise)} ${o.weekdays ? "on weekdays" : "every day"}, ${hr(o.from)} to ${hr(o.to)}` : "";
  return `${units(s, s.count)} · ${rupees(s.pricePaise)} an hour${off}`;
}

/** Typed rupees to paise: "1200", "1,200", "499.50"; anything else undefined. */
export function paiseFrom(text: string): number | undefined {
  if (/,\d{1,2}$/.test(text.trim())) return undefined; // a decimal comma: Indian grouping never ends so
  const t = text.replace(/[\s,₹]/g, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : undefined;
}
const rupeeText = (p: number | null | undefined) => (p ? String(p / 100) : "");

/** One span for the whole week, for off-peak's bounds: earliest opening to latest close; all closed is a full day. */
export function weekSpan(week: Week): [number, number] {
  const o = week.filter((d): d is [number, number] => !!d);
  return o.length ? [Math.min(...o.map((d) => d[0])), Math.max(...o.map((d) => d[1]))] : [0, 24];
}

export type KindDraft = {
  tile: "gaming" | "sports"; name: string; unit: string; count: string; price: string;
  off: string; from: number; to: number; weekdays: boolean; coop: string; games: string;
};
/** The form as a kind is now, or blank for Add a kind (its off-peak five hours from the week's first opening). */
export function kindDraft(s: StationRow | undefined, week: Week): KindDraft {
  const [o, c] = weekSpan(week);
  return {
    tile: s?.tile ?? "sports",
    name: s?.name ?? "",
    unit: s?.unit ?? "",
    count: String(s?.count ?? 1),
    price: rupeeText(s?.pricePaise),
    off: rupeeText(s?.offPeak?.pricePaise),
    from: s?.offPeak?.from ?? o,
    to: s?.offPeak?.to ?? Math.min(o + 5, c, 24),
    weekdays: s?.offPeak?.weekdays ?? true,
    coop: rupeeText(s?.coopPaise),
    games: s?.games ?? "",
  };
}

type KindOut = { body: NewStation | EditStation } | { why: string };
const MAX_PAISE = 10_000_000; // the contract's most for an hour (StationFields.pricePaise)
const FIELDS: Record<string, string> = {
  name: "the name", unit: "what one is called", count: "how many", pricePaise: "the price", coopPaise: "the co-op price", offPeak: "off-peak", games: "the games",
};
// A zod refusal as one line, as Play Partner's fieldWhy: a rule's own words, else which field to look at. Never zod's text.
function fieldWhy(e: { issues: readonly { code: string; path: readonly PropertyKey[]; message: string }[] }) {
  const i = e.issues[0];
  if (!i) return "Check what you typed.";
  if (i.code === "custom") return i.message;
  const f = FIELDS[String(i.path[0])];
  return f ? `Check ${f}.` : "Check what you typed.";
}
/**
 * The request from the form, or its line in Play Partner's words. A new kind is NewStation; an edit sends only what
 * changed and never the unit (set once). A pitch or court sends no co-op or games. An empty off-peak price is no
 * off-peak (null). No free kinds from the Console: a price is ₹1 or more.
 */
export function kindBody(d: KindDraft, week: Week, was?: StationRow): KindOut {
  const name = d.name.trim();
  const unit = d.unit.trim();
  if (!name) return { why: "Give it a name." };
  if (!was && !unit) return { why: "Say what one is called, like PC or pitch." };
  const count = Number(d.count);
  if (!Number.isInteger(count) || count < 1 || count > 200) return { why: "How many, 1 to 200." };
  const price = paiseFrom(d.price);
  if (!price || price < 100) return { why: "Its price an hour, in rupees." };
  if (price > MAX_PAISE) return { why: `The price an hour is ${rupees(MAX_PAISE)} at most.` };
  const gaming = (was?.tile ?? d.tile) === "gaming";
  let coopPaise: number | null = null;
  if (gaming && d.coop.trim()) {
    const c = paiseFrom(d.coop);
    if (!c) return { why: "The co-op price in rupees, or leave it empty." };
    if (c > MAX_PAISE) return { why: `The co-op price is ${rupees(MAX_PAISE)} at most.` };
    coopPaise = c;
  }
  let offPeak: NewStation["offPeak"] = null;
  if (d.off.trim()) {
    const p = paiseFrom(d.off);
    if (!p) return { why: "The off-peak price in rupees." };
    if (p >= price) return { why: "Off-peak is cheaper than the price an hour." };
    const [o, c] = weekSpan(week);
    if (d.from < o || d.to > Math.min(c, 24) || d.from >= d.to) return { why: "Off-peak hours sit inside your opening, before midnight." };
    offPeak = { from: d.from, to: d.to, weekdays: d.weekdays, pricePaise: p };
  }
  const extra = gaming ? { coopPaise, games: d.games.trim() || null } : {};
  if (!was) {
    const r = NewStation.safeParse({ tile: d.tile, name, unit, count, pricePaise: price, offPeak, ...extra });
    return r.success ? { body: r.data } : { why: fieldWhy(r.error) };
  }
  const all: Record<string, unknown> = { name, count, pricePaise: price, offPeak, ...extra };
  const old: Record<string, unknown> = { name: was.name, count: was.count, pricePaise: was.pricePaise, offPeak: was.offPeak, coopPaise: was.coopPaise, games: was.games };
  const changed = Object.fromEntries(Object.entries(all).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(old[k])));
  const r = EditStation.safeParse(changed);
  return r.success ? { body: r.data } : { why: fieldWhy(r.error) };
}

/** Orbit's part, under the form: "Orbit sets the rest: 1-hour slots, each pitch booked whole." */
export function slotsLine(gaming: boolean, unit: string, count: number) {
  const u = unit.trim() || (gaming ? "station" : "pitch");
  if (gaming) return `Orbit sets the rest: 30-minute slots, one ${u} each.`;
  return `Orbit sets the rest: 1-hour slots, ${count === 1 ? "the" : "each"} ${u} booked whole.`;
}

// ---------- Venue: hours and rules ----------
export const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export type DayRow = { d: number; open: number; close: number; closed: boolean };
/** An opening hour, as Opens lists them: "12 AM" to "11 PM". */
export const opensWord = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
/** A closing hour: "11 PM", "midnight", "2 AM next day" (past 24 is the next morning). */
export const closesWord = (h: number) => (h === 24 ? "midnight" : h > 24 ? `${opensWord(h - 24)} next day` : opensWord(h));
/** Closes' choices after an opening: the hours after it, up to a day long and 6 AM next day. */
export const closeHours = (open: number) => Array.from({ length: Math.min(open + 24, 30) - open }, (_, i) => open + 1 + i);

/** The API's week (Sunday first) as seven rows, Monday first; a closed day keeps the week's first hours to open with. */
export function weekDraft(week: Week): DayRow[] {
  const first = MONDAY_FIRST.map((d) => week[d]).find((h) => !!h) ?? [6, 24];
  return MONDAY_FIRST.map((d) => {
    const h = week[d] ?? first;
    return { d, open: h[0], close: h[1], closed: !week[d] };
  });
}
/** The rows back to the API's week, Sunday first, or the contract's own line. */
export function weekBody(rows: readonly DayRow[]): { week: Week } | { why: string } {
  const w = Array.from({ length: 7 }, (_, i) => {
    const r = rows.find((x) => x.d === i);
    return !r || r.closed ? null : ([r.open, r.close] as [number, number]);
  });
  const p = Week.safeParse(w);
  return p.success ? { week: p.data } : { why: p.error.issues[0]?.message ?? "Check the hours." };
}

/** Players can cancel: Play Partner's choices, in minutes before the start. */
export const CUTOFFS = [60, 120, 240, 720, 1440];
const cutoffWord = (m: number) => (m === 0 ? "Till it starts" : m % 60 ? `Up to ${m} minutes before` : `Up to ${m / 60} hour${m === 60 ? "" : "s"} before`);
/** The select's options; a stored value outside the set is added as its own. */
export const cutoffOptions = (stored: number) =>
  [...new Set([...CUTOFFS, stored])].sort((a, b) => a - b).map((value) => ({ value, label: cutoffWord(value) }));

export type VenueEdit = { week: Week } | { cutoffMinutes: number; logsWalkIns: boolean };
/** The PUT for an edit, on the venue as the API has it now: only the edit changes; place, pin and desk phone go back as read. */
export function putBody(fresh: VenueSettings, edit: VenueEdit): VenueSetup {
  const { address, area, lat, lng, placeId, deskPhone, week, cutoffMinutes, logsWalkIns } = fresh;
  return { address, area, lat, lng, placeId, deskPhone, week, cutoffMinutes, logsWalkIns, ...edit };
}
/** An edit from the browser, as the action takes it, or null. */
export function editOf(x: unknown): VenueEdit | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if ("week" in o) {
    const w = Week.safeParse(o.week);
    return w.success ? { week: w.data } : null;
  }
  const c = o.cutoffMinutes;
  if (typeof c !== "number" || !Number.isInteger(c) || c < 0 || c > 1440 || typeof o.logsWalkIns !== "boolean") return null;
  return { cutoffMinutes: c, logsWalkIns: o.logsWalkIns };
}

// ---------- Venue: events at your venue ----------
/** An ask's title and line: "Gachibowli Runners asked to hold Sunday Run Club here", "Sun 20 Dec, 6 to 8 AM · Pitch 1, Pitch 2"; a held one "by" its host. */
export function askLine(a: VenueEventAsk) {
  const when = `${dayWords(a.startsAt)}, ${spanWords(a.startsAt, a.endsAt)}`;
  return a.status === "held"
    ? { title: a.event.title, line: `${when} · by ${a.event.hostName}` }
    : { title: `${a.event.hostName} asked to hold ${a.event.title} here`, line: `${when} · ${a.units.map((u) => u.name).join(", ")}` };
}

/** A setup change refused for bookings in its way: the API's line, then who can refund. */
export const REFUND = "Only Orbit can refund a booking.";
export const refusal = (e: { error: string; message: string }) => (e.error === "inTheWay" ? `${e.message} ${REFUND}` : e.message);
