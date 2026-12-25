// Console Home's words and numbers (WEB15, plan F42 B38; boards Main.dc.html, Takes 1, 18 and 19): what the page shows,
// worked out here so it can be tested without a browser. The page reads; these only shape.
import { AskPayout, type EventRow, type HostMoney, type HostStats, indiaDay, isRepeat, MoneyReason, type RefundAsk, REPEAT } from "@orbit/contract";
import type { Result } from "./session";

// ---------- Days, from host/src/launch/day.ts (Event Partner's Events), copied: the Console doesn't import the app ----------
const IST = 19_800_000; // +05:30, all year
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const istDay = (t: number) => Math.floor((t + IST) / DAY);
const night = (t: number) => {
  const hour = new Date(t + IST).getUTCHours();
  return hour >= 17 || hour < 5;
};
// Check-in is open from 24 hours before the start until 3 hours after the end (Event day doc).
export const checkInOpen = (startsAt: string, endsAt: string, now: number) =>
  now >= Date.parse(startsAt) - 24 * HOUR && now <= Date.parse(endsAt) + 3 * HOUR;

// "Today", "Tonight" or "Tomorrow" in India time. Night is 5 PM to 5 AM; an event begun on an earlier day takes its word
// from now, so a show still going at 12:30 AM is still tonight's.
export type DayWord = "Today" | "Tonight" | "Tomorrow";
export function dayWord(startsAt: string, now: number): DayWord {
  const start = Date.parse(startsAt);
  if (istDay(start) > istDay(now)) return "Tomorrow";
  return night(istDay(start) < istDay(now) ? now : start) ? "Tonight" : "Today";
}

// ---------- Money and time words ----------
// "₹11,063", or "₹499.50" when it isn't a whole rupee.
export const rupees = (paise: number) =>
  "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const count = (n: number) => n.toLocaleString("en-IN");

// "7 PM" or "7:30 PM", India time.
export function clock(at: string) {
  const d = new Date(Date.parse(at) + IST);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
// "Fri 25 Dec, 7 PM".
export const when = (at: string) => `${indiaDay(at)}, ${clock(at)}`;

const soldWords = (e: EventRow) => (e.capacity === null ? `${count(e.sold)} sold` : `${count(e.sold)} of ${count(e.capacity)} sold`);
// The bar's fill, 0 to 100; null with no capacity.
export const soldPct = (e: EventRow) => (e.capacity ? Math.min(100, (e.sold / e.capacity) * 100) : e.capacity === 0 ? 0 : null);

// ---------- Tonight ----------
type Timed = EventRow & { startsAt: string; endsAt: string };
// Published events whose check-in is open, under their day word; the word whose first event starts soonest first.
export function tonight(events: readonly EventRow[], now: number) {
  const open = events
    .filter((e): e is Timed => e.status === "published" && !!e.startsAt && !!e.endsAt && checkInOpen(e.startsAt, e.endsAt, now))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const groups: { word: DayWord; events: Timed[] }[] = [];
  for (const e of open) {
    const word = dayWord(e.startsAt, now);
    const group = groups.find((g) => g.word === word);
    if (group) group.events.push(e);
    else groups.push({ word, events: [e] });
  }
  return groups;
}

// A Tonight card's line: "Today, 8 PM" (or "Tomorrow, 8 PM", or the date for one begun on an earlier day).
export function tonightWhen(startsAt: string, now: number) {
  const d = istDay(Date.parse(startsAt)) - istDay(now);
  return d === 0 ? `Today, ${clock(startsAt)}` : d === 1 ? `Tomorrow, ${clock(startsAt)}` : when(startsAt);
}
// "31 of 40 sold" and what follows it: "₹9,269 · 1 Crew on it", each left out at 0.
export function tonightSold(e: EventRow, earningsPaise: number, crew: number) {
  const rest = [earningsPaise ? rupees(earningsPaise) : "", crew ? `${count(crew)} Crew on it` : ""].filter(Boolean);
  return { sold: soldWords(e), rest: rest.join(" · ") };
}

// ---------- Coming up ----------
// Drafts and upcoming events not under Tonight, soonest first, those without a date last; three at most. Cancelled
// events and drafts whose date has passed are left out.
export function comingUp(drafts: readonly EventRow[], upcoming: readonly EventRow[], tonightIds: ReadonlySet<string>, now: number) {
  const at = (e: EventRow) => (e.startsAt ? Date.parse(e.startsAt) : Infinity);
  return [...drafts.filter((e) => at(e) > now), ...upcoming.filter((e) => e.status === "published")]
    .filter((e) => !tonightIds.has(e.id))
    .sort((a, b) => at(a) - at(b))
    .slice(0, 3)
    .map((e) => ({
      id: e.id,
      title: e.title,
      draft: e.status === "draft",
      line: `${e.startsAt ? when(e.startsAt) : "No date yet"} · ${e.status === "draft" ? "Draft" : soldWords(e)}`,
      pct: e.status === "draft" ? 0 : (soldPct(e) ?? 0),
    }));
}

// ---------- Waiting on you ----------
export type WaitingRow =
  | { kind: "refund"; id: string; text: string; detail: string; why: string }
  | { kind: "payout"; id: string; text: string; detail: string; amountPaise: number };

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || null;

// The events one ask with no event id takes from now: money left, no ask open on it, its 3 days over (Money, WEB20, too).
export const readyEvents = (money: HostMoney, now: number) =>
  money.events.filter((e) => e.availablePaise > 0 && e.requestedPaise === 0 && (!e.opensAt || Date.parse(e.opensAt) <= now));

// The asks Home can answer: open, the host's call, its time not up, something to give back; oldest first. Then a payout
// ready to ask for (readyPaise already leaves out events with an ask open), keyed by its amount: a different amount later
// is a new row, not one already asked for.
export function waiting(asks: readonly RefundAsk[], money: HostMoney, now: number): WaitingRow[] {
  const rows: WaitingRow[] = asks
    .filter((a) => a.status === "open" && a.decides === "host" && Date.parse(a.hostUntil) > now && a.amountPaise > 0)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    .map((a) => {
      const first = firstName(a.buyerName);
      return {
        kind: "refund",
        id: a.id,
        text: `${a.buyerName?.trim() || "A buyer"} asked for ${rupees(a.amountPaise)} back`,
        detail: `${a.eventTitle}, ${indiaDay(a.startsAt)} · you decide until ${when(a.hostUntil)}`,
        why: `Why? ${first || "The buyer"} reads this`,
      };
    });
  const ready = money.readyPaise ?? 0;
  if (ready > 0 && money.account?.state === "verified") {
    const from = readyEvents(money, now);
    const source =
      from.length === 1 ? `From ${from[0].eventTitle}${from[0].endsAt ? `, ${indiaDay(from[0].endsAt)}` : ""} · ` : from.length > 1 ? `From ${from.length} events · ` : "";
    rows.push({
      kind: "payout",
      id: `payout:${ready}`,
      text: `${rupees(ready)} is ready to pay out`,
      detail: `${source}to ${money.account.bankName} ••${money.account.last4}`,
      amountPaise: ready,
    });
  }
  return rows;
}

// What a row does with the API's answer to Approve, Decline or Request. Done: its line in place of the second. Settled:
// the API's reason, when the ask or the money has already gone another way (answered elsewhere, now Orbit's, nothing
// left): the row is over, nothing to retry. Failed: the amber line, the buttons stay. `spent`: the row's Request key
// went on another amount (keyUsed, API28), so the next press makes a new one. `repeat`: done earlier, nothing new (API33).
export type Verb = "approve" | "decline" | "request";
export type Answer = { state: "done" | "settled" | "failed"; line: string; spent?: true; repeat?: true };
export const FAILED: Record<Verb, string> = {
  approve: "Couldn't approve. Try again.",
  decline: "Couldn't decline. Try again.",
  request: "Couldn't request. Try again.",
};
const ENDS = new Set(["answered", "withOrbit", "closed", "ended", "nothingReady", "askOpen", "hostClosed", "accountNotVerified", "notYet", "tooMuch"]);

export function answerOf(verb: Verb, r: Result<unknown>): Answer {
  if (r.ok) {
    if (verb === "request") return isRepeat(r.data) ? { state: "done", line: REPEAT, repeat: true } : { state: "done", line: "Requested. We'll tell you when it's sent." };
    const a = r.data as RefundAsk; // the ask as it reads now
    const first = firstName(a.buyerName);
    return verb === "approve"
      ? { state: "done", line: `Approved. ${rupees(a.amountPaise)} goes back to ${first ?? "the buyer"}.` }
      : { state: "done", line: `Declined. ${first ?? "The buyer"} keeps the ticket.` };
  }
  const { error, message } = r.error;
  if ((r.status === 409 || r.status === 400) && ENDS.has(error)) return { state: "settled", line: message };
  if (error === "agreementNeeded") return { state: "failed", line: "Sign the payout agreement first." };
  // An earlier press of this row asked for another amount (the row read again since): that ask stands.
  if (error === "keyUsed") return { state: "failed", line: "Already requested for another amount. Reload to see it.", spent: true };
  // weekly is a Venue's rule (an event host has none), and its body carries no date of its own: its message as is.
  if (error === "weekly") return { state: "failed", line: message };
  // Nothing to give back: Decline is still the answer, so the buttons stay (the API says "Decline it.").
  if (error === "nothingBack") return { state: "failed", line: message };
  if (error === "checkedIn") return { state: "failed", line: "This ticket was checked in, so it can't be refunded. Decline it instead." };
  return { state: "failed", line: FAILED[verb] };
}

// ---------- Bars ----------
// One bar lit (pattern 25): the last bar is today's, or this week's, in Lilac with its figure on a glass tag; the rest are
// grey. `up`: how high the tag sits, clear of the bars it could cover (a fifth of the chart, or `cover`).
export type Lit = { d: string; tag: string; up: number };
export const clearOf = (heights: readonly number[], cover = 0.2) => Math.round(Math.max(...heights.slice(-Math.ceil(heights.length * cover)))) + 8;

// ---------- Sales ----------
export type Range = "week" | "month";
export type SalesView = {
  amount: string; change: string | null; line: string; chart: boolean;
  path: string; area: string; dotTop: number; label: string; ax0: string; ax1: string;
};

const shortDay = (day: string) => indiaDay(`${day}T12:00:00Z`); // "Sat 5 Dec"
// The range's earnings, its change on the range before, its line and its chart (a 600 × 160 box, as the board's).
export function sales(stats: HostStats, range: Range): SalesView {
  const n = range === "week" ? 7 : 30;
  const days = stats.days.slice(-n);
  const earned = days.reduce((s, d) => s + d.earningsPaise, 0);
  const tickets = days.reduce((s, d) => s + d.tickets, 0);
  const [cur, before] = range === "week" ? [stats.week.earningsPaise, stats.lastWeek.earningsPaise] : [earned, stats.lastDays.earningsPaise];
  const pct = before > 0 ? Math.round(((cur - before) / before) * 100) : 0;
  const never =
    stats.days.every((d) => d.tickets === 0) && stats.lastDays.tickets === 0 && stats.weeks.every((w) => w.earningsPaise === 0);
  const hi = Math.max(1, ...days.map((d) => d.tickets));
  const y = (v: number) => 152 - (v / hi) * 140;
  const path = "M" + days.map((d, i) => `${((i * 600) / Math.max(1, days.length - 1)).toFixed(1)},${y(d.tickets).toFixed(1)}`).join(" L");
  const mid = days[Math.floor(days.length / 2)]?.day ?? "";
  const axis = (day: string) => (day ? (range === "week" ? shortDay(day) : shortDay(day).split(" ").slice(1).join(" ")) : "");
  return {
    amount: rupees(earned),
    change: pct === 0 || Math.abs(pct) > 999 ? null : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`,
    line:
      tickets > 0
        ? `Earned in the last ${n} days · ${count(tickets)} ticket${tickets === 1 ? "" : "s"}`
        : never
          ? "No tickets sold yet"
          : `No tickets sold in the last ${n} days`,
    chart: stats.days.some((d) => d.tickets > 0),
    path,
    area: `${path} L600,160 L0,160 Z`,
    dotTop: Math.round(y(days.at(-1)?.tickets ?? 0) - 5),
    label: `Tickets sold a day over the last ${n} days, ${count(tickets)} in all`,
    ax0: axis(days[0]?.day ?? ""),
    ax1: axis(mid),
  };
}

// ---------- When people book (pattern 55) ----------
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourWord = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const HOURS_MIN = 8; // columns at least
// Fewer tickets than this, or all in a few of the week's hours, say nothing about when people book.
const TICKETS_MIN = 20;
const CELLS_MIN = 5;
/** The last 4 weeks' tickets by weekday and hour, trimmed to the hours with bookings; `on` is each cell's share of the
 * peak. null with too few to read a pattern from, or an API that doesn't send them. */
export function bookHours(hours: HostStats["hours"]) {
  if (hours?.length !== 7) return null;
  const all = hours.flat();
  const tickets = all.reduce((s, n) => s + n, 0);
  if (tickets < TICKETS_MIN || all.filter((n) => n > 0).length < CELLS_MIN) return null;
  const busy = Array.from({ length: 24 }, (_, h) => h).filter((h) => hours.some((d) => d[h] > 0));
  let [from, to] = [busy[0], busy.at(-1)!];
  while (to - from + 1 < HOURS_MIN) {
    if (to < 23) to++;
    if (to - from + 1 < HOURS_MIN && from > 0) from--;
  }
  const peak = Math.max(...all);
  const top = all.indexOf(peak); // the first, when two tie
  const n = to - from + 1;
  const at = `${DAYS[Math.floor(top / 24)]}, ${hourWord(top % 24)}`; // the comma: "Wed 8" alone reads as a date (figs.tsx)
  const each = hours.map((d) => d.reduce((s, x) => s + x, 0));
  return {
    rows: hours.map((d, i) => ({ day: DAYS[i], cells: d.slice(from, to + 1).map((v, h) => ({ on: v / peak, peak: i * 24 + from + h === top })) })),
    n,
    note: `${at} · ${count(peak)} tickets`,
    x: ((top % 24) - from + 0.5) / n, // the peak's middle, across the cells
    // A word every quarter, on the hours it falls on.
    axis: [0, 1, 2, 3].map((q) => hourWord(from + Math.floor((q * n) / 4))),
    label: `Tickets by the hour they were booked, last 4 weeks: ${count(tickets)} in all, most on ${at}, ${count(peak)}. By day: ${DAYS.map((d, i) => `${d} ${count(each[i])}`).join(", ")}.`,
  };
}

// ---------- The Server Actions' input checks (they're public endpoints) ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);
export const reasonOf = (s: unknown) => {
  const r = MoneyReason.safeParse({ reason: s });
  return r.success ? r.data.reason : null;
};
export const amountOf = (n: unknown) => {
  const r = AskPayout.safeParse({ amountPaise: n });
  return r.success ? r.data.amountPaise : null;
};
