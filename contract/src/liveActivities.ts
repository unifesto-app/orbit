// iPhone Live Activities (API44): what a phone tells the API it's running, and the cards themselves, so the ones the API
// pushes while an app is closed are the ones the app draws. A card sits on the lock screen, so each is a closed list,
// flat: never a QR, a code, an amount or anyone's name. Pure, so liveActivities.test.ts runs it on Node.
import { z } from "zod";
import { clock, dayWords, units } from "./week.ts";

const token = z.string().regex(/^[0-9a-f]+$/i).max(512);
export const LIVE_KINDS = ["ticket", "slot", "door", "due"] as const;
export type LiveKind = (typeof LIVE_KINDS)[number];
const APP_KINDS: Record<"orbit" | "launch" | "station", readonly LiveKind[]> = { orbit: ["ticket", "slot"], launch: ["door"], station: ["due"] };

/**
 * PUT /me/live-activities: every Live Activity this app runs on this phone now, whole each time. `start`: iOS's
 * push-to-start token (the Orbit app only). `running`: each one's own push token and what it's on, by id: a ticket, a
 * slot, an event (its door), or a venue's host (its next booking due, with `at` that booking's start).
 */
export const LiveActivities = z
  .object({
    app: z.enum(["orbit", "launch", "station"]),
    env: z.enum(["sandbox", "production"]),
    start: token.optional(),
    running: z.array(z.object({ token, on: z.enum(LIVE_KINDS), id: z.uuid(), at: z.iso.datetime({ offset: true }).optional() })).max(4),
  })
  .refine((b) => !b.start || b.app === "orbit")
  .refine((b) => b.running.every((r) => APP_KINDS[b.app].includes(r.on) && (r.on === "due") === !!r.at))
  .refine((b) => new Set([b.start, ...b.running.map((r) => r.token)]).size === b.running.length + 1);
export type LiveActivities = z.infer<typeof LiveActivities>;

const MIN = 60_000;
const HOUR = 60 * MIN;
const EARLY = 15 * MIN; // check-in at a venue opens this long before the start
const NO_SHOW = 15 * MIN;
/** How long a count is fresh: iPhone then says when it's from. */
export const LIVE_STALE = 15 * MIN;
const iso = (at: number) => new Date(at).toISOString();
const hm = (at: number) => clock(iso(at)); // "8 PM", "8:30 PM"
const time = (at: number) => hm(at).replace(/^(\d+) /, "$1:00 "); // "8:00 PM"
/** "7 to 8 PM", "11 AM to 1 PM". */
const span = (start: number, end: number) => {
  const [from, to] = [hm(start), hm(end)];
  return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} to ${to}`;
};
const till = (start: number, end: number) => `till ${end - start < 24 * HOUR ? "" : `${dayWords(iso(end))}, `}${hm(end)}`;

// ---------- the Orbit app's "Plan" ----------
/** iPhone draws it again by itself only once, at `at` (the start, or an event's end), so it carries both halves. Till then
 * a countdown to `at` over `small`, or `big` in its place. From then `then` over `thenSmall`, or a countdown to `end`:
 * words that stay true, as they can be up for hours. `photo`: a file on the phone, so never in a push. */
export type LiveCard = {
  link: string; title: string; line: string; photo?: string;
  under?: string; // the island's line, when it says more than `line`
  since: number; at: number; // what the bar runs between
  drains?: true; // a hold's bar empties
  small: string; big?: string;
  n?: number; foot?: string; button?: string; // the foot goes at `at`, unless it's a ticket's (`n`)
  thenLine?: string; then?: string; thenSmall: string; end?: number;
};
/** `quantity`: how many it lets in. `venue` null: online. `was`: the start it had, once the host moved it within its day. */
export type LiveTicket = { id: string; title: string; venue: string | null; start: number; end: number; was?: number; quantity: number; admitted: number };
/** A ticket's card is up from an hour before the start to 30 minutes in, or to the start once anyone on it is in. */
export const ticketLeaves = (t: Pick<LiveTicket, "start" | "end" | "admitted">) => (t.admitted > 0 ? t.start : Math.min(t.start + 30 * MIN, t.end));
export function ticketCard(t: LiveTicket, now: number): LiveCard {
  const { start, end, quantity: n } = t;
  const place = t.venue ?? "Online";
  const inside = t.admitted > 0 && (n === 1 ? "You’re in" : `${t.admitted < n ? `${t.admitted} of ${n}` : `All ${n}`} in`);
  const old = t.was !== undefined && t.was !== start;
  return {
    link: `heyorbit://ticket/${t.id}`, title: t.title,
    line: now >= start ? place : inside ? `Starts ${hm(start)}` : old ? `was ${hm(t.was!)}` : place,
    under: `${place}, ${hm(start)}`,
    since: start - HOUR, at: now < start ? start : end,
    ...(now >= start ? { big: "On now", small: till(start, end) } : inside ? { big: inside, small: "" } : old ? { big: hm(start), small: "new start" } : { small: "to start" }),
    ...(!inside && (!old || now >= start) && { n, foot: n === 1 ? "ticket" : "tickets", button: "View ticket" }),
    thenLine: place, then: "Started", thenSmall: hm(start),
  };
}
/** `station.whole`: a pitch or court, booked as one. Up to the slot's end. */
export type LiveSlot = { id: string; venue: string; station: { name: string; unit: string; whole: boolean }; count: number; start: number; end: number };
export function slotCard({ id, venue, station: s, count, start, end }: LiveSlot): LiveCard {
  const [what, many] = s.whole ? [s.name, units(s, count)] : [`${count} × ${s.unit}`, undefined];
  return {
    link: `heyorbit://slot-ticket/${id}`, title: venue, line: `${what}, ${span(start, end)}`,
    since: start - HOUR, at: start, small: "to start", ...(many && { foot: many }), button: "View ticket",
    thenLine: many ? `${what}, ${many}` : what, thenSmall: `left, ${till(start, end)}`, end,
  };
}

// ---------- Event Partner's "Door" ----------
/** `old`: when it was counted. */
export type DoorNow = { title: string; in: number; of: number; old: string };
export const doorNow = (title: string, door: { in: number; booked: number }, now: number): DoorNow => ({ title, in: door.in, of: door.booked, old: time(now) });

// ---------- Play Partner's "Due" ----------
/** iPhone draws it again by itself once, at its stale date: the `later` words are for then. */
export type DueNow = {
  title: string;
  line: string;
  name: string; // the kind, on the island and the watch
  head: string; // the open island's own line
  hours: string; // "7 to 8 PM"
  big: string; // '': a timer, down to the start, then up from it
  small: string; // the word under it
  foot: string; // '': its age instead
  aged: string; // before `old`, "As of"; '': no age to say
  old: string; // when the day was read
  laterTitle: string;
  laterSmall: string; // '': no number any more
  past: boolean; // the start has gone by
  share: number; // of a group in; 0 before anyone is
  start: number;
  end: number;
  opens: number; // when check-in opened, the bar's start
};
/** A booking at the counter: paid for, not released, not a hold. `checkedIn`: when the first of them was let in. */
export type DueBooking = { station: { name: string; unit: string }; count: number; start: number; end: number; in: number; checkedIn?: number };
/**
 * The booking the counter waits for at `at`: from check-in opening, the soonest nobody has come for, all at that start
 * together, one 15 minutes late after the rest; then a group partly in. `was`: the start the activity is on already, so once they're in it says so till the
 * next is due. Null: nobody's due.
 */
export function dueNow(bookings: readonly DueBooking[], at: number, was?: number): { start: number; end: number; stale: number; now: DueNow } | null {
  const on = bookings.filter((c) => c.end > at).sort((a, b) => a.start - b.start);
  const here = on.filter((c) => c.checkedIn !== undefined);
  const out = on.filter((c) => c.checkedIn === undefined && at >= c.start - EARLY);
  const some = here.find((c) => c.in < c.count);
  const due = out.find((c) => at < c.start + NO_SHOW) ?? out[0]; // one nobody released never hides the next
  const c = due ?? some ?? here.filter((x) => x.start === was).sort((a, b) => b.checkedIn! - a.checkedIn!)[0];
  if (!c) return null;
  const group = due ? out.filter((x) => x.start === c.start) : [c];
  const { start, station } = c;
  const end = Math.max(...group.map((x) => x.end));
  const hours = span(start, end);
  const ended = { laterTitle: `Ended ${hm(end)}`, laterSmall: "" };
  const base = { name: station.name, head: hours, hours, big: "", foot: "", aged: "", old: time(at), past: at >= start, share: 0, start, end, opens: start - EARLY };
  const is = (stale: number, now: Omit<DueNow, keyof typeof base> & Partial<DueNow>) => ({ start, end, stale, now: { ...base, ...now } });

  if (!due && c === some) {
    const title = units(station, c.count);
    return is(at + LIVE_STALE, { title, line: hours, head: title, big: `${c.in} of ${c.count}`, small: "in", foot: `${c.count - c.in} still to come`, aged: "As of", laterTitle: title, laterSmall: "in", share: c.in / c.count });
  }
  if (!due) {
    const title = `Checked in ${time(c.checkedIn!)}`;
    return is(end, { title, line: `${station.name}, ${units(station, c.count)}`, head: title, big: hm(end), small: "ends", ...ended });
  }
  const several = group.length > 1;
  const title = several ? `${group.length} due at ${hm(start)}` : `${station.name}, ${hm(start)}`;
  const kinds = [...new Set(group.map((x) => x.station.name))].join(", ").slice(0, 200); // one line on screen, and a push has 4 KB
  const face = { title, line: several ? kinds : `${units(station, c.count)}, till ${hm(end)}`, ...(several && { name: `${group.length} due`, head: kinds }) };
  // What's known may be old by the time it's read, so past the start it says when they weren't in, and once that's 15
  // minutes old it no longer calls them late.
  const since = { aged: "Not in as of", laterTitle: title, laterSmall: "since start" };
  if (at < start) return is(start, { ...face, small: "to start", foot: "Check-in open", ...since });
  const late = { ...face, small: "late", ...since, ...(at + LIVE_STALE >= end && ended) };
  const nobody = !several && at >= start + NO_SHOW && { title: "Nobody’s here yet", line: `${station.name}, ${hours}`, head: "Nobody’s here yet" };
  return is(Math.min(at + LIVE_STALE, end), { ...late, ...nobody });
}
