import { formatPrice, indiaDay, type LinkedTicket } from "@orbit/contract";
import { days, timeUp } from "../../format.ts";
import { dayNo, endTime, endWords, lastMoment, sameNight, wordFor } from "../_event/rules.ts";
import { ADMITS, FREE, NO_SIGNAL, READ_OUT, SCANNED, TILL_DOOR } from "./words.ts";

// A ticket's page by the clock (docs/design/website/ticket/, README "Rules for the ticket page"), pure so ticket.test.ts
// runs it on Node. Every day and hour is India's, and `now` is always passed in.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR;
/** How long after the end the door can still scan: the API's own (api/src/roles/rules.ts DOOR_CLOSES_AFTER). */
export const DOOR_CLOSES_AFTER = 3 * HOUR;
const EARLY = 6 * HOUR; // the code comes first on a phone by then, for one that starts just after midnight

/** What the page shows of a ticket, and nothing else the API sends. */
export type Shown = {
  title: string;
  slug: string;
  host: { name: string; slug: string | null; verified: boolean; logo: string | null }; // no slug: its page isn't for everyone
  place: { venue: string; address: string; lat: number | null; lng: number | null } | null; // null: online
  startsAt: string;
  endsAt: string;
  photo: string | null;
  poster: string | null;
  minAge: number | null;
  quantity: number;
  admitted: number;
  qr: string;
  code: string;
  type: string;
  team: string | null;
  teamOpen: number;
  paidPaise: number | null;
  says: { text: string; at: string } | null;
  join: string | null;
};

export function shownOf(t: LinkedTicket): Shown {
  const e = t.event;
  return {
    title: e.title,
    slug: e.slug,
    host: { name: e.host.name, slug: e.visibility === "public" ? e.host.slug : null, verified: e.host.verified, logo: e.host.logo },
    place: e.place && { venue: e.place.venue, address: e.place.address || [e.place.area, e.place.city].filter(Boolean).join(", "), lat: e.place.lat, lng: e.place.lng },
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    photo: e.wide,
    poster: e.poster,
    minAge: e.minAge ?? null,
    quantity: t.quantity,
    admitted: t.admitted,
    qr: t.qr,
    code: t.code,
    type: t.ticketType.name,
    team: t.teamName ?? null,
    teamOpen: t.teamOpen ?? 0,
    paidPaise: t.paidPaise,
    says: t.hostSays && { text: t.hostSays.text, at: t.hostSays.at },
    join: !e.place && t.onlineLink && /^https:\/\//i.test(t.onlineLink) ? t.onlineLink : null,
  };
}

// ---------- The clock ----------

type When = Pick<Shown, "startsAt" | "endsAt" | "quantity" | "admitted">;
/** ahead; near: the day itself, when getting in comes before getting there; on: it's on; some: a few are in; in: everyone
 * is; over: it has ended, and the door can still scan; shut: the door has closed. */
export type State = "ahead" | "near" | "on" | "some" | "in" | "over" | "shut";

/** The last moment the door can scan. */
export const shutsAt = (t: Pick<Shown, "endsAt">) => Date.parse(t.endsAt) + DOOR_CLOSES_AFTER;
const midnightOf = (at: number) => dayNo(at) * DAY - IST;
/** From the start's own day in India, or 6 hours before it if that's earlier. */
const nearAt = (t: When) => Math.min(midnightOf(Date.parse(t.startsAt)), Date.parse(t.startsAt) - EARLY);

export function stateOf(t: When, now: number): State {
  if (now > shutsAt(t)) return "shut";
  if (t.admitted >= t.quantity) return "in";
  if (now >= Date.parse(t.endsAt)) return "over";
  if (t.admitted > 0) return "some";
  if (now >= Date.parse(t.startsAt)) return "on";
  return now >= nearAt(t) ? "near" : "ahead";
}

/** Whether a phone shows the code before the rest: on the day, while there's someone still to get in. */
export const codeFirst = (s: State) => s === "near" || s === "on" || s === "some" || s === "over";

/** The next moment (ms) the page changes by the clock alone, null once it never will. */
export function nextAt(t: When, now: number): number | null {
  if (now > shutsAt(t)) return null;
  return Math.min(...[midnightOf(now) + DAY, nearAt(t), Date.parse(t.startsAt), Date.parse(t.endsAt), shutsAt(t) + 1].filter((at) => at > now));
}

// ---------- The title ----------

/** How they came, when it was just now: from booking, or from a friend's link, with the friend's first name. */
export type Just = { as: "booked" } | { as: "claimed"; from: string | null };

/** The page's title, in parts that each stand on a line of their own. `many`: what a phone says in `lead`'s place. */
export type Greeting = { lead: string; many?: string; word?: string; time?: string };

/** "8 to 10 PM", "8 PM to 1 AM"; the start alone when it goes on past its first night, which `till` then says. */
function hours(t: When): string {
  const from = timeUp(t.startsAt);
  if (!sameNight(t, Date.parse(t.startsAt))) return from;
  const to = endTime(t);
  const half = / [AP]M$/.exec(to)?.[0]; // said once when both have it
  return `${half && from.endsWith(half) ? from.slice(0, -half.length) : from} to ${to}`;
}

export function greet(t: When, now: number, just?: Just | null): Greeting {
  switch (stateOf(t, now)) {
    case "shut":
      return { lead: "That was", word: sameNight(t, Date.parse(t.startsAt)) ? indiaDay(t.startsAt) : days(t.startsAt, lastMoment(t)) };
    case "in":
      return { lead: "You’re in" };
    case "over":
      return { lead: `It ended at ${endTime(t)}` };
    case "some":
      return { lead: `${t.admitted} of ${t.quantity} in` };
    case "on":
      return { lead: "It’s on now", time: `Till ${endWords(t, now)}` };
    default: {
      const when = { word: wordFor(t.startsAt, now).word, time: hours(t) };
      if (!just) return { lead: "See you", ...when };
      if (just.as === "claimed") return { lead: "It’s yours, see you", many: "It’s yours, see you", ...when };
      return { lead: "Booked, see you", many: t.quantity > 1 ? `Booked for ${t.quantity}, see you` : "Booked, see you", ...when };
    }
  }
}
/** The same in one line, for whoever hears the page. */
export const spoken = (g: Greeting, title: string) => [[g.lead, g.word].filter(Boolean).join(" "), g.time, title].filter(Boolean).join(", ");

/** "Till 9 PM on Sunday", under the address, when it goes on past its first night, and the title doesn't say so itself. */
export const till = (t: When, now: number): string | null =>
  sameNight(t, Date.parse(t.startsAt)) || ["on", "over", "shut"].includes(stateOf(t, now)) ? null : `Till ${endWords(t, Date.parse(t.startsAt))}`;

// ---------- The card, and what can be done ----------

/** The code to be let in by, where to join, or the one dark line it folds to. Null: nothing stands there. */
export type Card =
  | { kind: "code"; admits: string; line: string; age: number | null }
  | { kind: "join"; title: string; line: string; href: string | null }
  | { kind: "used"; line: string }
  | { kind: "went"; title: string };

export function cardOf(t: Shown, now: number, saved = false): Card | null {
  const s = stateOf(t, now);
  if (!t.place) {
    if (s === "over" || s === "shut") return null;
    return t.join
      ? { kind: "join", title: `Join at ${timeUp(t.startsAt)}`, line: "It opens the host’s own link.", href: t.join }
      : { kind: "join", title: "No link yet", line: "The host hasn’t added it. It’ll be here when they do.", href: null };
  }
  if (s === "shut") return { kind: "went", title: `${t.admitted} of ${t.quantity} went in` };
  if (s === "in") return { kind: "used", line: SCANNED(t.quantity) };
  return {
    kind: "code",
    admits: ADMITS(t.quantity - t.admitted, t.admitted > 0),
    line: saved ? NO_SIGNAL : s === "over" ? TILL_DOOR(endTime({ endsAt: new Date(shutsAt(t)).toISOString() })) : READ_OUT,
    age: t.minAge,
  };
}

export type Way = "calendar" | "directions" | "event" | "share";
export function waysOf(t: Shown, now: number): Way[] {
  const s = stateOf(t, now);
  if (s === "shut") return ["event", "share"];
  if (s === "in") return ["share"];
  if (s === "over") return [];
  return [...(s === "ahead" ? (["calendar"] as const) : []), ...(t.place ? (["directions"] as const) : [])];
}

// ---------- What was booked ----------

/** "2 Early bird", "Team seat on Late Commit". */
export const typeOf = (t: Shown) => (t.team ? `${t.type} on ${t.team}` : `${t.quantity} ${t.type}`);
/** What was paid. Nothing was for a free ticket, nor by whoever claimed a seat: then whose it was, while that's news. */
export const paidOf = (t: Shown, just?: Just | null) => (t.paidPaise !== null ? `${formatPrice(t.paidPaise)} paid` : just?.as === "claimed" && just.from ? `From ${just.from}` : FREE);
export const openOf = (n: number) => (n === 1 ? "1 seat open on your team" : `${n} seats open on your team`);

// ---------- Reading it again ----------

/** The ticket as it is now, and when that was. `gone`: its link has stopped working. */
export type Again = { now: number; ticket: Shown } | { gone: true };

const AGAIN = 20_000; // at the door, while the page is looked at
const AFTER = 60_000; // once everyone is in, as the door can take one back
const STALE = 60_000; // on the way back to it
const QUIET = 20 * 60_000; // a page nobody has touched for this long stops asking

/** How long till it's read again while it's in view, null for not by itself: only on the day, till the door closes. `quiet`:
 * how long since it was touched or come back to. */
export function againIn(t: Shown, now: number, quiet: number): number | null {
  const s = stateOf(t, now);
  return !t.place || quiet >= QUIET ? null : codeFirst(s) ? AGAIN : s === "in" ? AFTER : null;
}
/** Whether what's shown is old enough to read again on the way back to it. */
export const stale = (since: number) => since > STALE;

/** What has changed between two moments of a page that stayed open, for its moves (ticket-motion) and for whoever hears it. */
export type Moved = {
  /** A phone's halves have changed places. */
  swapped?: boolean;
  /** How many it admitted before. */
  was?: string;
  /** Everyone is in, and the code's light goes out. */
  dims?: boolean;
  /** The host has said something new. */
  said?: boolean;
  /** The title says something else. */
  told?: boolean;
};
export function movedOf(was: { t: Shown; now: number }, is: { t: Shown; now: number }): Moved {
  const [a, b] = [cardOf(was.t, was.now), cardOf(is.t, is.now)];
  const code = a?.kind === "code" ? a : null;
  const heard = (x: { t: Shown }) => (x.t.says ? Date.parse(x.t.says.at) : 0);
  const all: Moved = {
    swapped: codeFirst(stateOf(was.t, was.now)) !== codeFirst(stateOf(is.t, is.now)),
    was: code && b?.kind === "code" && code.admits !== b.admits ? code.admits : undefined,
    dims: !!code && b?.kind === "used",
    said: heard(is) > heard(was), // an older one can take its place, as some are only for whoever isn't in yet
    told: spoken(greet(was.t, was.now), "") !== spoken(greet(is.t, is.now), ""),
  };
  return Object.fromEntries(Object.entries(all).filter(([, x]) => x));
}
