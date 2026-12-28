// Venue's words and checks (Station take 4, approved 22 Nov 2026; Play Partner new look NB28 PLAY10), pure so
// venue.test.ts runs them on Node.
import { type FeePlan, feeTerms, plural, type VenueGone } from '@orbit/contract';

import { paiseFrom, rupees } from '../money.ts';
import { type Claim, HOUR, hourWord, outside, type StationType, timeLabel } from './day.ts';

const many = (t: Pick<StationType, 'unit'>, n: number) => `${n} ${n === 1 ? t.unit[0] : t.unit[1]}`;

/** A kind's row on Venue: "12 PCs · ₹162/hr". */
export const kindRow = (t: StationType) => `${many(t, t.count)} · ${rupees(t.price)}/hr`;

/**
 * The most of a kind booked at one moment from now on, and when (`at` is `now` when they're on now): live bookings,
 * held ones too, as the API counts them before it lets the count go down. Only the claims the app has (today's opening);
 * the API refuses for later days itself (409 inTheWay).
 */
export function mostBooked(claims: readonly Claim[], typeId: string, now: number): { n: number; at: number } | null {
  // A lapsed hold no longer counts (the API's liveBookings drops it).
  const mine = claims.filter((c) => c.type === typeId && c.kind === 'booking' && !c.released && !c.refunded && c.end > now && !(c.held && c.holdEnds !== undefined && c.holdEnds <= now));
  let most: { n: number; at: number } | null = null;
  for (const at of mine.map((c) => Math.max(c.start, now))) {
    const n = mine.reduce((sum, c) => sum + (c.start <= at && at < c.end ? c.count : 0), 0);
    if (!most || n > most.n || (n === most.n && at < most.at)) most = { n, at };
  }
  return most;
}

/** "10 PCs are booked at 9:30 PM. Keep at least 10.", when `count` is below the most booked at once; else null. */
export function countWhy(t: Pick<StationType, 'unit'>, count: number, most: { n: number; at: number } | null, now: number): string | null {
  if (!most || count >= most.n) return null;
  return `${many(t, most.n)} ${most.n === 1 ? 'is' : 'are'} booked ${most.at <= now ? 'now' : `at ${timeLabel(most.at)}`}. Keep at least ${most.n}.`;
}

/**
 * An hour at `paise` on the venue's fee plan, as the API charges a slot (contract feeTerms on the slot's total): what
 * players pay and what the venue gets, each with its math.
 */
export function hourMath(paise: number, plan: FeePlan, included: boolean) {
  const t = feeTerms(paise, 1, plan, included);
  const p = rupees(paise);
  const fee = `${rupees(t.buyerFeePaise)} buyer fee`;
  const cut = t.commissionPaise ? ` − ${rupees(t.commissionPaise)} commission` : '';
  return {
    pay: rupees(t.amountPaise),
    payMath: included ? `${p}, buyer fee included` : `${p} + ${fee}`,
    get: rupees(paise - t.commissionPaise - (included ? t.buyerFeePaise : 0)),
    getMath: included ? `${p} − ${fee}${cut}` : cut ? `${p}${cut}` : 'No commission',
  };
}

/** How a kind's slots go, which Orbit sets: "Every 30 min, one PC each", "On the hour, the whole pitch". */
export const slotsLine = (gaming: boolean, unit: string) => (gaming ? `Every 30 min, one ${unit || 'station'} each` : `On the hour, the whole ${unit || 'pitch'}`);

/** A day's hours as Venue writes them: "11 AM to 2 AM", or Closed. */
export const span = (open: readonly [number, number] | null) => (open ? `${hourWord(open[0])} to ${hourWord(open[1])}` : 'Closed');

// ---------- Hours and the cut-off (Play Partner NewHours, NewCutoff; plan NB28 PLAY11) ----------
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** The week Monday first, as Venue and the Hours sheet draw it; days are Sunday-first indices, as the API's week. */
export const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];
const SHORT = (d: number) => DAY_NAMES[d]!.slice(0, 3);

/** Days as the Hours sheet names them: "Every day", "Tuesday", "Mon to Thu" (three or more in a row), "Sat, Sun". */
export function daysName(days: readonly number[]): string {
  const at = MONDAY_FIRST.filter((d) => days.includes(d)).map((d) => MONDAY_FIRST.indexOf(d));
  if (!at.length) return 'Hours';
  if (at.length === 7) return 'Every day';
  if (at.length === 1) return DAY_NAMES[MONDAY_FIRST[at[0]!]!]!;
  const d = at.map((i) => SHORT(MONDAY_FIRST[i]!));
  return at.length > 2 && at[at.length - 1]! - at[0]! === at.length - 1 ? `${d[0]} to ${d[d.length - 1]}` : d.join(', ');
}

const same = (a: readonly [number, number] | null | undefined, b: readonly [number, number] | null | undefined) => (a ?? null) === (b ?? null) || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);
/** Venue's Hours rows: days with the same hours together, Monday first, each by its first day. */
export function hourGroups(week: readonly ([number, number] | null)[]): { days: number[]; open: [number, number] | null }[] {
  const groups: { days: number[]; open: [number, number] | null }[] = [];
  for (const d of MONDAY_FIRST) {
    const open = week[d] ?? null;
    const g = groups.find((x) => same(x.open, open));
    if (g) g.days.push(d);
    else groups.push({ days: [d], open });
  }
  return groups;
}

/** The week with `days` set to `open` (null: closed); the Hours sheet sends all seven. */
export const weekWith = (week: readonly ([number, number] | null)[], days: readonly number[], open: [number, number] | null) => week.map((w, i) => (days.includes(i) ? open : w));

/** Whether Save changes anything: a picked day whose hours aren't `open`. */
export const hoursChanged = (week: readonly ([number, number] | null)[], days: readonly number[], open: [number, number] | null) => days.some((d) => !same(week[d], open));

/** The picked days, after the first, whose hours differ from the first's: "Fri, Sat had other hours…". */
export function hoursOthers(week: readonly ([number, number] | null)[], days: readonly number[]): string | null {
  const [first, ...rest] = MONDAY_FIRST.filter((d) => days.includes(d));
  const others = first === undefined ? [] : rest.filter((d) => !same(week[d], week[first]));
  return others.length ? `${others.map(SHORT).join(', ')} had other hours. Save gives them these too.` : null;
}

/** An hour on the Hours sheet: "11 AM", "12 PM", "2 AM next day" (past 24 is the next morning). */
export const clockWord = (h: number, next = true) => `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}${next && h >= 24 ? ' next day' : ''}`;

/**
 * Why new hours for `days` can't go, while bookings on the opening of `day` (its India midnight, today's) would fall
 * outside them: "Tonight has a booking till 1:30 AM. Close at 2 AM or later." Null when today isn't picked or nothing's
 * in the way. The API checks every day itself (409 naming the bookings).
 */
export function hoursWhy(claims: readonly Claim[], day: number, days: readonly number[], open: [number, number] | null, now: number): string | null {
  const dow = new Date(day + 330 * 60_000).getUTCDay();
  if (!days.includes(dow)) return null;
  const out = outside(claims, day, open, now);
  if (!out.length) return null;
  const start = Math.min(...out.map((c) => c.start));
  const end = Math.max(...out.map((c) => c.end));
  const when = end - day >= 18 * HOUR ? 'Tonight' : 'Today';
  if (!open) return `${when} has a booking till ${timeLabel(end)}. Keep ${DAY_NAMES[dow]} open.`;
  if (start < day + open[0] * HOUR) return `Today has a booking at ${timeLabel(start)}. Open at ${clockWord(Math.floor((start - day) / HOUR))} or earlier.`;
  return `${when} has a booking till ${timeLabel(end)}. Close at ${clockWord(Math.ceil((end - day) / HOUR), false)} or later.`;
}

/** The cut-off's choices, in minutes before the start (the API takes 0 to 1440; 0 is till the start). */
export const CUTOFFS = [60, 120, 240, 720, 1440];
/** "1 hr", "2 hrs", "90 min", "1 day". */
export const cutoffWord = (m: number) => (m === 1440 ? '1 day' : m % 60 ? `${m} min` : `${m / 60} hr${m === 60 ? '' : 's'}`);
/** Venue's row: "Up to 2 hrs before", or "Till it starts". */
export const cutoffRow = (m: number) => (m ? `Up to ${cutoffWord(m)} before` : 'Till it starts');
/**
 * The last time a player can cancel a slot starting at `slot` (minutes after midnight, an 8 PM one by default), `m`
 * minutes before: "Till 6 PM", "Till 6:30 PM", "Till 8 PM the day before".
 */
export function cutoffTill(m: number, slot = 20 * 60): string {
  const at = slot - m;
  const t = ((at % 1440) + 1440) % 1440;
  const h = Math.floor(t / 60);
  const min = t % 60;
  return `Till ${h % 12 || 12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}${at < 0 ? ' the day before' : ''}`;
}
/**
 * A slot at `paise` cancelled in time, as the API refunds it: the player gets back what they paid less the buyer fee,
 * which Orbit keeps; the venue gets nothing and pays no commission.
 */
export function cancelMath(paise: number, plan: FeePlan, included: boolean) {
  const t = feeTerms(paise, 1, plan, included);
  return { back: rupees(t.amountPaise - t.buyerFeePaise), fee: t.buyerFeePaise ? rupees(t.buyerFeePaise) : null };
}

/** Days left on an invite, which ends by itself 14 days after it's sent (Hosts flow, Team and roles). */
export const daysLeft = (sent: number, now: number) => Math.max(14 - Math.floor((now - sent) / (24 * HOUR)), 0);

/** Whether an invite's contact reads as a phone number (10 to 13 digits, a + and spaces allowed) or an email. */
export const contactOk = (text: string) => {
  const t = text.trim();
  return /^\+?[\d\s-]+$/.test(t) ? (t.match(/\d/g) ?? []).length >= 10 && (t.match(/\d/g) ?? []).length <= 13 : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t);
};
/** A desk phone: a contact that is a phone number, never an email. */
export const phoneOk = (text: string) => /^\+?[\d\s-]+$/.test(text.trim()) && contactOk(text);

/** "3 bookings need more than 10: Meera P., 3 × Gaming PC, 7:30 to 10:30 PM; …, and 2 more": the first three named. */
export function inTheWay<T>(list: readonly T[], line: (x: T) => string): string {
  return list.slice(0, 3).map(line).join('; ') + (list.length > 3 ? `, and ${list.length - 3} more` : '');
}

/** Whether a day's hours read right: opens before it closes, at most a day long, closing by 6 AM the next morning. */
export const hoursOk = (open: readonly [number, number]) => open[0] >= 0 && open[0] <= 23 && open[1] > open[0] && open[1] - open[0] <= 24 && open[1] <= 30;

export type KindForm = { name: string; unit: string; count: number; price: string; coop: string; op: 'none' | 'weekdays' | 'every'; opFrom: number; opTo: number; opPrice: string; games: string };
const rupeeText = (paise?: number) => (paise ? String(paise / 100) : '');
/** The kind sheet's form as a kind is now (a new one blank, its off-peak five hours from opening). */
export const kindForm = (t: StationType | undefined, open: readonly [number, number]): KindForm => ({
  name: t?.name ?? '',
  unit: t?.unit[0] ?? '',
  count: t?.count ?? 1,
  price: rupeeText(t?.price),
  coop: rupeeText(t?.coop),
  op: t?.offPeak ? (t.offPeak.weekdays ? 'weekdays' : 'every') : 'none',
  opFrom: t?.offPeak?.from ?? open[0],
  opTo: t?.offPeak?.to ?? Math.min(open[0] + 5, open[1], 24),
  opPrice: rupeeText(t?.offPeak?.price),
  games: t?.games ?? '',
});
// Off-peak's hours and price count only while it's on.
const shown = (f: KindForm): KindForm => (f.op === 'none' ? { ...f, opFrom: 0, opTo: 0, opPrice: '' } : f);
const differ = (a: KindForm, b: KindForm, keys: readonly (keyof KindForm)[]) => keys.some((k) => shown(a)[k] !== shown(b)[k]);
const PRICES = ['price', 'coop', 'op', 'opFrom', 'opTo', 'opPrice'] as const;
/** Save shows only when something changed from `was` (kindForm). */
export const kindChanged = (f: KindForm, was: KindForm) => differ(f, was, Object.keys(was) as (keyof KindForm)[]);
/** A price changed (the price, co-op or off-peak): Orbit says booked hours keep what they paid. */
export const repriced = (f: KindForm, was: KindForm) => differ(f, was, PRICES);
/**
 * A kind from Venue's sheet (Play, Setting up a venue): a name, how many, the price an hour, co-op for two (gaming), one
 * off-peak window inside the opening and cheaper than the price, and games. A new one also says what one is called;
 * Orbit sets how it starts and whether it's booked whole, from the venue's kind. Otherwise, why not.
 * ponytail: off-peak stops at midnight; a café's window past it waits for the slots API's per-day prices.
 */
export function kindFrom(f: KindForm, was: StationType | undefined, open: readonly [number, number], gaming: boolean, id: string): { kind: StationType } | { why: string } {
  const name = f.name.trim();
  const unit = (was?.unit[0] ?? f.unit).trim();
  if (!name) return { why: 'Give it a name.' };
  if (!unit) return { why: 'Say what one is called, like PC or pitch.' };
  const price = paiseFrom(f.price);
  if (!price) return { why: 'Its price an hour, in rupees.' };
  const coop = gaming && f.coop.trim() ? paiseFrom(f.coop) : undefined;
  if (gaming && f.coop.trim() && !coop) return { why: 'The co-op price in rupees, or leave it empty.' };
  let offPeak: StationType['offPeak'];
  if (f.op !== 'none') {
    const p = paiseFrom(f.opPrice);
    if (!p) return { why: 'The off-peak price in rupees.' };
    if (p >= price) return { why: 'Off-peak is cheaper than the price an hour.' };
    if (f.opFrom < open[0] || f.opTo > Math.min(open[1], 24) || f.opFrom >= f.opTo) return { why: 'Off-peak hours sit inside your opening, before midnight.' };
    offPeak = { from: f.opFrom, to: f.opTo, weekdays: f.op === 'weekdays', price: p };
  }
  const base = was ?? { id, unit: [unit, plural(unit)] as [string, string], step: (gaming ? 30 : 60) as 30 | 60, whole: !gaming };
  return { kind: { ...base, name, count: f.count, price, coop, games: gaming ? f.games.trim() || undefined : undefined, offPeak } };
}

// ---------- The API's venue (S5): GET/PUT /venues/:hostId, its stations, and the host's team ----------
// Signed in, an Admin's Venue reads and edits the real venue. Prices are paise both here and in the API; only the sheet's
// text boxes are rupees (kindFrom). The contract's zod checks run in state.tsx (Node can't load the contract's .ts).

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type Res<T> = { ok: true; data: T } | { ok: false; status: number; error: { error: string; message: string } };
export type Authed = <T>(method: Method, path: string, body?: unknown) => Promise<Res<T>>;
/** GET /hosts/:id/team as an Admin reads it. */
export type TeamList = {
  members: { id: string; userId: string | null; name: string | null; role: string; owner: boolean }[];
  invites: { id: string; contact: string; role?: string; sentAt?: string; accepted: boolean; acceptedBy: string | null; addedBy: string }[];
};
/** The station fields the API takes and sends (contract NewStation / StationRow), money in paise. */
export type StationBody = { name: string; unit: string; count: number; pricePaise: number; coopPaise: number | null; offPeak: { from: number; to: number; weekdays: boolean; pricePaise: number } | null; games: string | null };
export type StationRowish = StationBody & { id: string; whole: boolean; step: 30 | 60; archived: boolean };
export type Pin = { lat: number; lng: number; placeId: string | null };
/** What PUT /venues/:hostId takes and GET answers (contract VenueSetup / VenueSettings), less the stations. */
export type Settings = { address: string; area: string; lat: number; lng: number; placeId: string | null; deskPhone: string; week: ([number, number] | null)[]; cutoffMinutes: number; logsWalkIns: boolean };
/** Someone on the team (`id` is their seat). */
export type Member = { id: string; name: string; role: 'Admin' | 'Desk'; you?: boolean; owner?: boolean };
/** An invite waiting (`id` is the seat it makes). An accepted Admin invite waits for its adder's confirm. */
export type Invite = { id: string; contact: string; role?: 'Admin' | 'Desk'; sent?: number; accepted?: boolean; acceptedBy?: string | null; addedBy?: string; byYou?: boolean; adder?: string | null };
/**
 * A venue's page and settings as Venue draws them, with its team and weekly hours (Sunday first). The API's area and map
 * pin ride along so a save sends them back; `archived` is the kinds put away, for Restore.
 * ponytail: no followers, "at your venue" asks or hosted events: they wait for the follows and event-venue links APIs.
 */
export type VenueSetup = {
  kind: string; address: string; deskPhone: string; logWalkIns: boolean; cutoff: number; week: ([number, number] | null)[];
  team: Member[]; invites: Invite[]; area?: string; pin?: Pin; archived?: StationType[];
};

export function venueApi(hostId: string, authed: Authed) {
  const at = `/venues/${hostId}`;
  const team = `/hosts/${hostId}/team`;
  return {
    get: () => authed<unknown>('GET', at),
    put: (b: unknown) => authed<unknown>('PUT', at, b),
    addStation: (b: object) => authed<unknown>('POST', `${at}/stations`, b),
    editStation: (id: string, b: object) => authed<unknown>('PATCH', `${at}/stations/${id}`, b),
    team: () => authed<TeamList>('GET', team),
    invite: (b: { to: string; role: 'admin' | 'desk' }) => authed<unknown>('POST', team, b),
    confirm: (seatId: string) => authed<unknown>('POST', `${team}/${seatId}/confirm`),
    remove: (seatId: string, withdraw = false) => authed<unknown>('DELETE', `${team}/${seatId}${withdraw ? '?withdraw=1' : ''}`), // withdraw: never a removal
  };
}

/** A kind as the API takes it. A pitch or court has no co-op or games (the API drops them anyway). */
export const toStation = (t: StationType): StationBody => ({
  name: t.name,
  unit: t.unit[0],
  count: t.count,
  pricePaise: t.price,
  coopPaise: t.coop ?? null,
  offPeak: t.offPeak ? { from: t.offPeak.from, to: t.offPeak.to, weekdays: t.offPeak.weekdays, pricePaise: t.offPeak.price } : null,
  games: t.games ?? null,
});

/** The API's station as Venue draws a kind. */
export const fromStation = (s: StationRowish): StationType => ({
  id: s.id,
  name: s.name,
  count: s.count,
  unit: [s.unit, plural(s.unit)],
  step: s.step,
  whole: s.whole,
  price: s.pricePaise,
  coop: s.coopPaise ?? undefined,
  offPeak: s.offPeak ? { from: s.offPeak.from, to: s.offPeak.to, weekdays: s.offPeak.weekdays, price: s.offPeak.pricePaise } : undefined,
  games: s.games ?? undefined,
});

/** One span for the whole week, for a kind's off-peak bounds: earliest opening to latest close; all closed is a full day. */
export function weekSpan(week: readonly (readonly [number, number] | null)[]): [number, number] {
  const open = week.filter((d): d is readonly [number, number] => !!d);
  return open.length ? [Math.min(...open.map((d) => d[0])), Math.max(...open.map((d) => d[1]))] : [0, 24];
}

/**
 * A map pin from what Google Maps copies: "17.4401, 78.3489" (the whole text), or a link. A link's place (!3d…!4d…)
 * beats its view (@lat,lng), which is where the map was looking. Whole numbers count; 117.44 is never read as 17.44;
 * off the globe is no pin.
 */
const PAIR = String.raw`(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)`;
export function pinFrom(text: string): { lat: number; lng: number } | undefined {
  const m =
    text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) ??
    (/^\s*https?:\/\//i.test(text) ? text.match(new RegExp(String.raw`(?<![\d.])${PAIR}(?![\d.])`)) : text.match(new RegExp(String.raw`^\s*${PAIR}\s*$`)));
  const pin = m && { lat: Number(m[1]), lng: Number(m[2]) };
  return pin && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180 ? pin : undefined;
}

/**
 * What a refused request says: the API's own line (a 409's names the bookings in the way), or no answer. A write with no
 * answer (`sent`) may have landed, so it says to look first.
 * ponytail: every refusal reads alike; telling a booking in the way from a closed host apart needs the API's error codes.
 */
export const refusal = (r: { status: number; error: { message: string } }, sent = false) =>
  r.status !== 0 ? r.error.message : sent ? 'It may have gone through. Check before trying again.' : 'Can’t reach Orbit. Try again.';

/** A 404 from GET /venues/:hostId or its /day saying the seat is there but the venue isn't set up yet. */
const NO_VENUE: VenueGone = 'noVenue';
export const notSetUp = (r: { status: number; error: { error: string } | null }) => r.status === 404 && r.error?.error === NO_VENUE;
/** Any other 404 there: no seat (removed from the team, or the host no longer a Venue). */
export const LOST_SEAT = 'You’re no longer on this venue’s team.';
/** Why Today or the Week couldn't load, in a line; undefined when Orbit didn't answer, which Failed says itself. */
export const whyNot = (r: { status: number; error: { error: string; message: string } | null }) =>
  !r.error || r.status === 0 ? undefined : notSetUp(r) ? 'This venue isn’t set up yet. Its Admin sets it up in Venue.' : r.status === 404 ? LOST_SEAT : r.error.message;
/**
 * GET /venues/:hostId's answer: a venue not set up yet is null; a payload `check` can't read is an error. Any other 404
 * (notFound) is the seat gone, an error the screen says as such.
 */
export function readVenue<T>(r: Res<unknown>, check: (x: unknown) => T | undefined): Res<T | null> {
  if (!r.ok) return notSetUp(r) ? { ok: true, data: null } : r;
  const d = check(r.data);
  return d === undefined ? { ok: false, status: 200, error: { error: 'unreadable', message: 'Orbit sent a venue this app can’t read. Update the app.' } } : { ok: true, data: d };
}

/** The setup Venue draws from the API's venue, with the team. */
export function setupFrom(v: Settings & { stations: StationRowish[] }, team: { team: Member[]; invites: Invite[] }): VenueSetup {
  return {
    kind: 'Venue', address: v.address, area: v.area, deskPhone: v.deskPhone, logWalkIns: v.logsWalkIns, cutoff: v.cutoffMinutes, week: v.week,
    pin: { lat: v.lat, lng: v.lng, placeId: v.placeId }, archived: v.stations.filter((s) => s.archived).map(fromStation), ...team,
  };
}

/**
 * The PUT for an edit, made on the venue as the API has it now (`fresh`, just fetched), so one Admin's save never puts
 * back what another changed meanwhile. Only what the edit touched changes; a moved pin drops its Google place.
 */
export function putFor(fresh: Settings & { stations: StationRowish[] }, edit: (s: VenueSetup) => VenueSetup): Settings {
  const s = edit(setupFrom(fresh, { team: [], invites: [] }));
  const lat = s.pin?.lat ?? fresh.lat;
  const lng = s.pin?.lng ?? fresh.lng;
  const moved = lat !== fresh.lat || lng !== fresh.lng;
  return {
    address: s.address, area: s.area ?? fresh.area, lat, lng, placeId: moved ? null : (s.pin?.placeId ?? fresh.placeId),
    deskPhone: s.deskPhone, week: s.week, cutoffMinutes: s.cutoff, logsWalkIns: s.logWalkIns,
  };
}

/**
 * A kind's request: an edit (what one is called is set once, so no unit) or a new one, which says its tile. `kinds` is
 * every kind the venue has, archived ones too, so a kind just restored is still an edit.
 */
export function kindBody(t: StationType, kinds: readonly { id: string }[], tile: 'gaming' | 'sports') {
  const body = toStation(t);
  if (kinds.some((x) => x.id === t.id)) {
    const { unit: _unit, ...edit } = body;
    return { edit } as const;
  }
  return { add: { ...body, tile } } as const;
}

/** An invite's request: Desk is the API's desk seat (crew), an Admin its admin. */
export const inviteBody = (contact: string, role: 'Admin' | 'Desk') => ({ to: contact.trim(), role: role === 'Desk' ? ('desk' as const) : ('admin' as const) });

const FIELDS: Record<string, string> = {
  name: 'the name', unit: 'what one is called', count: 'how many', pricePaise: 'the price', coopPaise: 'the co-op price', offPeak: 'off-peak',
  games: 'the games', address: 'the address', area: 'the area', lat: 'the map pin', lng: 'the map pin', placeId: 'the map pin',
  deskPhone: 'the desk phone', week: 'the hours', cutoffMinutes: 'the cancel time', to: 'the phone or email',
};
/** A zod refusal as one line: a rule's own words ("Off-peak is cheaper…"), else which field to look at. */
export function fieldWhy(e: { issues: readonly { code: string; path: readonly PropertyKey[]; message: string }[] }): string {
  const i = e.issues[0];
  if (!i) return 'Check what you typed.';
  if (i.code === 'custom') return i.message;
  const f = FIELDS[String(i.path[0])];
  return f ? `Check ${f}.` : 'Check what you typed.';
}

/** The team as Venue draws it: Admins and Desk (the API's crew seat) only, the owner first, you marked. */
export function teamFrom(list: TeamList, meId: string): { team: Member[]; invites: Invite[] } {
  const team = list.members
    .filter((m) => m.role === 'admin' || m.role === 'crew')
    .map((m): Member => ({ id: m.id, name: m.name ?? 'Someone', role: m.role === 'admin' ? 'Admin' : 'Desk', you: m.userId === meId || undefined, owner: m.owner || undefined }))
    .sort((a, b) => Number(!!b.owner) - Number(!!a.owner));
  // Only whoever sent an Admin invite confirms it (api/src/roles/rules.ts confirmSeatRule): `byYou`, else who to wait for.
  // An older API sends no role or sent time: they're left out, and the row says Waiting.
  const adder = (id: string) => list.members.find((m) => m.userId === id)?.name ?? null;
  const sent = (at: string | undefined) => (at && Number.isFinite(Date.parse(at)) ? Date.parse(at) : undefined);
  return {
    team,
    invites: list.invites.map((x) => ({
      id: x.id, contact: x.contact, role: x.role === 'admin' ? 'Admin' : x.role === 'crew' ? 'Desk' : undefined, sent: sent(x.sentAt), accepted: x.accepted,
      acceptedBy: x.acceptedBy, addedBy: x.addedBy, byYou: x.addedBy === meId, adder: adder(x.addedBy),
    })),
  };
}
