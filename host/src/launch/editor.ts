// The event editor in Event Partner (X1): a draft's fields as typed, the PATCH body they make (only what changed from
// the event as loaded, so what the form can't show, an end not on the hour or a place's coordinates, is never
// overwritten), prices typed in whole rupees, and publish's 409 `missing` list in plain words. Pure, so it's tested
// under node; the screens are app/edit.tsx, launch/editSheets.tsx and app/new.tsx. The rules are the contract's own
// schemas, never copied here.
import { askView, categories, cutoffAt, DETAIL_KEYS, EditEvent, EventDetails, type EventLanguage, type FeePlan, feeTerms, FEST_TYPES, formatLines, formatPrice, mediaRatio, parseLines, type PlaceCard, PUBLISH_MISSING, type PublishMissing, REFUND_CUTOFF_WORDS, type RefundCutoff, type TeamEvent, type TeamSize, type VenueAsk, venueMatch } from '@orbit/contract';

import { dayLabel, istDate, momentLabel } from './money.ts';
import { indiaAt } from './refund.ts';
import { atIst, partsOf, timeLabel } from './request.ts';

export type FestType = (typeof FEST_TYPES)[number];

export type Form = {
  title: string;
  category: string | null;
  startsAt: string | null;
  minutes: number | null; // how long it lasts; endsAt is startsAt plus this
  venue: string;
  address: string;
  area: string;
  city: string | null;
  online: boolean; // with a place, "Also online"; its link goes to ticket holders only
  onlineLink: string;
  about: string;
  // Details, as typed: every stored key, so switching category shows what's kept for that one. Lists are "A | B" lines.
  seating: string;
  style: string;
  bring: string;
  onSite: string;
  teamMin: string;
  teamMax: string;
  tracks: string;
  prizes: string;
  rounds: string;
  criteria: string;
  festType: FestType | null;
  highlights: string; // one per line
  inRoom: boolean;
  minAge: 18 | 21 | null;
  languages: EventLanguage[];
  refundCutoffHours: RefundCutoff | null; // null: an older API doesn't send it, and the row stays hidden
};

export const LASTS = [1, 2, 3, 4, 6, 8].map((h) => h * 60); // the chips, in minutes

const MIN = 60_000;
export const formOf = (e: TeamEvent): Form => ({
  title: e.title,
  category: e.category,
  startsAt: e.startsAt,
  minutes: e.startsAt && e.endsAt ? Math.round((Date.parse(e.endsAt) - Date.parse(e.startsAt)) / MIN) : null,
  venue: e.place?.venue ?? '',
  address: e.place?.address ?? '',
  area: e.place?.area ?? '',
  city: e.place?.city ?? null,
  online: !!e.online,
  onlineLink: e.onlineLink ?? '',
  about: e.about ?? '',
  ...detailsForm(e.details ?? {}),
  inRoom: !!e.inRoom,
  minAge: e.minAge ?? null,
  languages: e.languages ?? [], // an older API doesn't send it
  refundCutoffHours: e.refundCutoffHours ?? null,
});

const detailsForm = (d: EventDetails) => ({
  seating: d.seating ?? '',
  style: d.style ?? '',
  bring: d.bring ?? '',
  onSite: d.onSite ?? '',
  teamMin: d.teamMin?.toString() ?? '',
  teamMax: d.teamMax?.toString() ?? '',
  tracks: formatLines((d.tracks ?? []).map((r) => [r.name, r.brief])),
  prizes: formatLines((d.prizes ?? []).map((r) => [r.place, r.prize])),
  rounds: formatLines((d.rounds ?? []).map((r) => [r.name, r.when])),
  criteria: formatLines((d.criteria ?? []).map((r) => [r.name, r.weight])),
  festType: d.festType ?? null,
  highlights: (d.highlights ?? []).join('\n'),
});

// The category's own details as typed, unchecked: blanks left out; a number that isn't one stays NaN, so the schema
// refuses it (and Save stays off) rather than the field quietly vanishing.
export function detailsOf(f: Form): Record<string, unknown> {
  const num = (t: string) => (t.trim() ? Number(t.trim()) : undefined);
  const lines = <K extends string, L extends string>(t: string, a: K, b: L) => {
    const rows = parseLines(t).map(([x, y]) => ({ [a]: x, [b]: y }) as Record<K | L, string>);
    return rows.length ? rows : undefined;
  };
  const highlights = f.highlights.split('\n').map((l) => l.trim()).filter(Boolean);
  const all: Record<string, unknown> = {
    seating: f.seating.trim() || undefined,
    style: f.style.trim() || undefined,
    bring: f.bring.trim() || undefined,
    onSite: f.onSite.trim() || undefined,
    teamMin: num(f.teamMin),
    teamMax: num(f.teamMax),
    tracks: lines(f.tracks, 'name', 'brief'),
    prizes: lines(f.prizes, 'place', 'prize'),
    rounds: lines(f.rounds, 'name', 'when'),
    criteria: lines(f.criteria, 'name', 'weight')?.map((c) => ({ name: c.name, weight: c.weight ? Number(c.weight) : NaN })),
    festType: f.festType ?? undefined,
    highlights: highlights.length ? highlights : undefined,
  };
  const keys = DETAIL_KEYS[f.category as keyof typeof DETAIL_KEYS] ?? [];
  return Object.fromEntries(keys.filter((k) => all[k] !== undefined).map((k) => [k, all[k]]));
}
// Why the details can't be saved, in the schema's words (weights not adding to 100), or null.
// The contract's own words for its checks (weights, team sizes); Zod's type and length wording reads as "Check <field>".
const NAMES: Record<string, string> = {
  seating: 'the seating', style: 'what’s played', bring: 'what to bring', onSite: 'what’s there already',
  teamMin: 'the smallest team (1 to 10)', teamMax: 'the biggest team (1 to 10)', tracks: 'the tracks (8 at most, each “Name | brief”)',
  prizes: 'the prizes (10 at most, each “Place | prize”)', rounds: 'the rounds (3 at most, each “Name | when”)',
  criteria: 'Judged on (8 at most, each “Name | weight”)', festType: 'the kind of fest', highlights: 'What’s on (6 at most)',
};
export const detailsProblem = (f: Form) => {
  const i = EventDetails.safeParse(detailsOf(f)).error?.issues[0];
  if (!i) return null;
  return i.code === 'custom' ? i.message : `Check ${NAMES[String(i.path[0])] ?? 'the details'}.`;
};

// The place goes only whole (venue, address, area and city), or as null when none is typed; half of one is `null` here
// and `placeHalf` says so.
const placeOf = (f: Form) => {
  const [venue, address, area] = [f.venue.trim(), f.address.trim(), f.area.trim()];
  return venue && address && area && f.city ? { venue, address, area, city: f.city } : null;
};
export const placeHalf = (f: Form) => !placeOf(f) && !!(f.venue.trim() || f.address.trim() || f.area.trim());

// PATCH /events/:id: only the keys changed from `was` (the form as the event loaded). A retyped place is sent typed by
// hand, with no coordinates: the event then matches by its city.
export function bodyOf(f: Form, was: Form) {
  const b: Record<string, unknown> = {};
  if (f.title.trim() !== was.title) b.title = f.title.trim();
  if (f.category !== was.category) b.category = f.category;
  // The same instant written another way (the When sheet's +05:30 against the API's Z) isn't a change.
  const moved = f.startsAt !== was.startsAt && !(f.startsAt && was.startsAt && Date.parse(f.startsAt) === Date.parse(was.startsAt));
  if (moved) b.startsAt = f.startsAt;
  if (moved || f.minutes !== was.minutes) b.endsAt = f.startsAt && f.minutes ? new Date(Date.parse(f.startsAt) + f.minutes * MIN).toISOString() : null;
  if (f.venue !== was.venue || f.address !== was.address || f.area !== was.area || f.city !== was.city) b.place = placeOf(f);
  if (f.online !== was.online) b.online = f.online;
  if (f.onlineLink.trim() !== was.onlineLink) b.onlineLink = f.onlineLink.trim() || null;
  if ((f.about.trim() || null) !== (was.about || null)) b.about = f.about.trim() || null;
  // Details replace the saved category's own keys, so they go whole, and only when what that category shows changed.
  const details = detailsOf(f);
  if (JSON.stringify(details) !== JSON.stringify(detailsOf({ ...was, category: f.category }))) b.details = details;
  if (f.inRoom !== was.inRoom && f.category === 'meetups') b.inRoom = f.inRoom;
  if (f.minAge !== was.minAge) b.minAge = f.minAge;
  if (f.languages.join() !== was.languages.join()) b.languages = f.languages;
  if (f.refundCutoffHours !== was.refundCutoffHours) b.refundCutoffHours = f.refundCutoffHours;
  return b;
}
// Why a sheet's Done can't save this, in words, or null (nothing changed is fine: Done just closes).
export function saveProblem(f: Form, was: Form): string | null {
  const b = bodyOf(f, was);
  if (!Object.keys(b).length) return null;
  if ('place' in b && placeHalf(f)) return 'Add the venue, address, area and city, or none of them.';
  if (('online' in b || 'onlineLink' in b) && f.online && !f.onlineLink.trim()) return 'Add the link, or turn Also online off.';
  const i = EditEvent.safeParse(b).error?.issues[0];
  if (!i) return null;
  if (i.path[0] === 'title') return 'Add a name.';
  if (i.path[0] === 'onlineLink') return 'The link starts with https://';
  if (i.path[0] === 'details') return detailsProblem(f) ?? 'Check the details.';
  return i.message;
}
export const saveable = (f: Form, was: Form) => {
  const b = bodyOf(f, was);
  return Object.keys(b).length > 0 && !placeHalf(f) && EditEvent.safeParse(b).success;
};

// Whole rupees as typed ("499", "" or "0" for free) in paise, or null when it isn't a price (Rs 10 lakh at most).
export function paiseOf(rupees: string): number | null {
  const t = rupees.trim().replace(/,/g, '');
  if (t === '') return 0;
  if (!/^\d{1,7}$/.test(t) || Number(t) > 1_000_000) return null;
  return Number(t) * 100;
}
export const priceLabel = (paise: number) => (paise === 0 ? 'Free' : `₹${(paise / 100).toLocaleString('en-IN')}`);
export const lastsLabel = (min: number) => (min % 60 ? `${Math.floor(min / 60)} hr ${min % 60} min` : `${min / 60} hr`);

// ---------- The page's rows ----------

// What Publish still needs, in the API's own order and by its own checks (api/src/events/routes.ts, publish).
export function missingOf(
  e: Pick<TeamEvent, 'poster' | 'title' | 'startsAt' | 'endsAt' | 'place' | 'online' | 'onlineLink' | 'category'> & Partial<Pick<TeamEvent, 'venueAsk' | 'venueWaits'>>,
  tickets: number,
  now: number,
): PublishMissing[] {
  const ask = e.venueAsk;
  const has: Record<PublishMissing, boolean> = {
    poster: !!e.poster,
    when: !!e.title && !!e.startsAt && !!e.endsAt && Date.parse(e.endsAt) > now,
    where: !!e.place || (e.online && !!e.onlineLink),
    category: !!e.category,
    tickets: tickets > 0,
    // Asked an Orbit venue: its yes (API3). The API says so itself (API25); one that doesn't yet goes by the place's text.
    venue: e.venueWaits !== undefined ? !e.venueWaits : !ask || ask.status === 'held' || e.place?.venue !== ask.venueName || e.place?.address !== ask.address,
  };
  return PUBLISH_MISSING.filter((m) => !has[m]);
}
const LEFT: Record<PublishMissing, string> = { poster: 'a poster', when: 'a date', where: 'a place', category: 'a category', tickets: 'a ticket', venue: 'the venue’s yes' };
export const and = (w: string[]) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`);
// The one line over Publish: "Add a poster and a date to publish". Also says Publish's 409 `missing`. `passed`: the
// event has a date that's over, so "when" asks for a new one.
export function leftLine(missing: readonly string[], passed = false) {
  if (!missing.length) return 'Ready to publish';
  const words = missing.map((m) => (m === 'when' && passed ? 'a new date' : (LEFT[m as PublishMissing] ?? 'what’s missing')));
  return `${passed && missing.includes('when') ? 'The date has passed. ' : ''}Add ${and(words)} to publish`;
}
export const datePassed = (e: Pick<TeamEvent, 'startsAt' | 'endsAt'>, now: number) => !!e.startsAt && Date.parse(e.endsAt ?? e.startsAt) <= now;

// "2 hours", "1 hour", "1 hr 30 min".
export const hoursLabel = (min: number) => (min % 60 ? lastsLabel(min) : `${min / 60} ${min === 60 ? 'hour' : 'hours'}`);
// The When row: "Sat 9 Jan · 9:00 PM · 2 hours", or '' (reads Add).
export function whenRow(f: Pick<Form, 'startsAt' | 'minutes'>) {
  if (!f.startsAt) return '';
  const { day, min } = partsOf(f.startsAt);
  return [dayLabel(day), timeLabel(min), f.minutes && hoursLabel(f.minutes)].filter(Boolean).join(' · ');
}
// The Where row: "Punchline Studio, Indiranagar", "Online", or '' (reads Add). Half a place reads as typed.
export const whereRow = (f: Pick<Form, 'venue' | 'area' | 'online' | 'onlineLink'>) =>
  [f.venue.trim(), f.area.trim()].filter(Boolean).join(', ') || (f.online && f.onlineLink.trim() ? 'Online' : '');
export const categoryLabel = (slug: string | null) => categories.find((c) => c.slug === slug)?.label ?? '';

// ---------- When (India time, +05:30, never the phone's zone) ----------

// Every half hour of a day that's still ahead, as minutes after midnight.
export const startTimes = (day: string, now: number) => Array.from({ length: 48 }, (_, i) => i * 30).filter((m) => Date.parse(atIst(day, m)) > now);
// "Sat 9 Jan · 9:00 PM to 11:00 PM", with "next day" when it ends past midnight.
export function whenSummary(day: string, min: number, lasts: number) {
  const end = min + lasts;
  return `${dayLabel(day)} · ${timeLabel(min)} to ${timeLabel(end % 1440)}${end >= 1440 ? ' next day' : ''}`;
}

// ---------- Where: asking an Orbit venue (EVENT6b, board WhereVenue) ----------

const NO_TIME = 'Pick the day and hours first: they’re what the venue holds.'; // the API's 409 noTime
const ASK_REPEAT = 'This draft repeats, and a venue holds one date’s hours. Remove the repeat to ask a venue.'; // and venueRepeat
const STARTED = 'The start has passed. Pick a new day and hours to ask a venue.'; // and started
type AtVenue = { id: string; name: string; area: string };
// What the Where sheet shows: the rows as typed (`note`: why an Orbit venue can't be asked yet, and what saving another
// place does to a live ask), or, at the Orbit venue the typed name is, the form that asks it (`note`: the ask it takes
// back) or where the event's latest ask stands.
export type WhereView = { k: 'typed'; note: string | null } | { k: 'form'; venue: AtVenue; note: string | null } | { k: 'asked' | 'held' | 'declined'; venue: AtVenue };
type Asking = Pick<TeamEvent, 'status' | 'startsAt' | 'endsAt' | 'place' | 'venueAsk' | 'series'>;
/** `places`: GET /public/places. `again`: the declined ask whose Ask again was tapped. The ask's own venue is matched by
 * its name too, so one no longer listed still shows its state. A hold stays up while another Orbit venue is typed: the
 * API wants it let go first. Only a draft asks; a published event only shows a hold, whatever is typed. An Event lead
 * never asks: always the typed rows. */
export function whereView(e: Asking, typed: string, places: readonly PlaceCard[], now: number, { lead = false, again = null }: { lead?: boolean; again?: string | null } = {}): WhereView {
  const draft = e.status === 'draft';
  const state = askView(e);
  if (lead || (!draft && state !== 'held')) return { k: 'typed', note: null };
  const listed = draft ? venueMatch(places, typed) : null;
  const ask = e.venueAsk;
  const own = !!ask && (!draft || sameName(ask.venueName, typed));
  const areaOf = (at: { area: string; city: string | null } | null) => (at ? [at.area, at.city].filter(Boolean).join(', ') : '');
  const ownArea = own ? areaOf(listed ?? (!draft || e.place?.venue === ask.venueName ? e.place : null)) : '';
  if (ask && state !== 'form' && (own ? state !== 'declined' || ask.id !== again : state === 'held' && listed))
    return { k: state, venue: { id: ask.venueHostId, name: ask.venueName, area: ownArea } };

  const left = !own && ask && (state === 'asked' || state === 'held') ? ask.venueName : null; // the live ask another place ends
  const saving = !left ? null : state === 'held' ? `Saving another place lets ${left}’s hold go.` : `Saving another place takes back your ask to ${left}.`;
  const venue = own ? { id: ask.venueHostId, name: ask.venueName, area: ownArea } : listed && { id: listed.id, name: listed.name, area: areaOf(listed) };
  if (!venue) return { k: 'typed', note: saving };
  const why = e.series ? ASK_REPEAT : !e.startsAt || !e.endsAt ? NO_TIME : Date.parse(e.startsAt) <= now ? STARTED : null;
  if (why) return { k: 'typed', note: saving ? `${why} ${saving}` : why };
  return { k: 'form', venue, note: left && `Asking ${venue.name} takes back your ask to ${left}.` };
}
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Whether the event's ask is still the one a card showed: the venue may have answered since, and a yes isn't withdrawn
 * by a tap on Waiting. */
export const sameAsk = (now: Pick<VenueAsk, 'id' | 'status'> | null | undefined, shown: Pick<VenueAsk, 'id' | 'status'>) => now?.id === shown.id && now.status === shown.status;
export type WhereRows = Pick<Form, 'venue' | 'address' | 'area' | 'city' | 'online' | 'onlineLink'>;
export const whereRows = ({ venue, address, area, city, online, onlineLink }: WhereRows): WhereRows => ({ venue, address, area, city, online, onlineLink });
/** The sheet's rows once the saved event moved under them (`was` to `now`): what the host changed stays, the rest
 * follows. After an ask to the venue typed (`asked`), the place is the venue's. */
export const followRows = (w: WhereRows, was: WhereRows, now: WhereRows, asked: boolean): WhereRows => {
  const next = { ...now, ...Object.fromEntries((Object.keys(was) as (keyof WhereRows)[]).filter((k) => w[k] !== was[k]).map((k) => [k, w[k]])) };
  return asked ? { ...now, online: next.online, onlineLink: next.onlineLink } : next;
};
/** What the Where sheet saves: all of it as typed, or only Also online at an Orbit venue, whose place is the ask's (sent
 * again typed by hand, it could end the ask). */
export const whereBody = (v: WhereView, w: WhereRows): Partial<Form> =>
  v.k === 'typed' ? w : { online: w.online, onlineLink: w.onlineLink };

// "Sun 20 Dec, 6 to 8 AM", as a venue holds them; "Sat 19 Dec, 10 PM to Sun 20 Dec, 1 AM" past midnight.
export function hoursLine(startsAt: string, endsAt: string) {
  const [s, t] = [momentLabel(Date.parse(startsAt)), momentLabel(Date.parse(endsAt))];
  const [[day, from], [endDay, to]] = [s.split(', '), t.split(', ')] as [[string, string], [string, string]];
  return day === endDay ? `${day}, ${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} to ${to}` : `${s} to ${t}`;
}
// A time alone, "7 AM", and when something happened, "today, 4:20 PM" or "Sun 13 Dec, 4:20 PM".
export const clockLabel = (at: string) => momentLabel(Date.parse(at)).split(', ')[1]!;
export const atLabel = (at: string, now: number) => (istDate(Date.parse(at)) === istDate(now) ? `today, ${clockLabel(at)}` : momentLabel(Date.parse(at)));

// ---------- New ticket: Buyers pay and You keep ----------

// One ticket's price on the host's fee plan (contract feeTerms, the sums checkout makes): what a buyer pays and what the
// host keeps, each with its math, so the two lines add up on the screen.
export function ticketMath(paise: number, plan: FeePlan, included: boolean) {
  const t = feeTerms(paise, 1, plan, included);
  const pct = (bps: number) => `${bps / 100}%`;
  const p = formatPrice(paise);
  // An included fee is carved out: it's b% of what's left, so the label names that base and the line adds up.
  const of = included ? ` of ${formatPrice(paise - t.buyerFeePaise)}` : '';
  const fee = `${formatPrice(t.buyerFeePaise)} fee (${pct(t.buyerFeeBps)}${of})`;
  const cut = t.commissionPaise ? ` − ${formatPrice(t.commissionPaise)} to Orbit (${pct(t.commissionBps)}${of})` : '';
  const keep = paise - t.commissionPaise - (included ? t.buyerFeePaise : 0);
  return {
    buyers: formatPrice(t.amountPaise),
    buyersMath: included ? `${p} · fee included` : `${p} + ${fee}`,
    keep: formatPrice(keep),
    keepMath: included ? `${p} − ${fee}${cut}` : cut ? `${p}${cut}` : `${p} · nothing to Orbit`,
  };
}
/** A hackathon's team size from its details, 1 to 10 where the host gave no number (`set`: they gave one); null on any
 * other event, which has no team tickets (APP23). */
export type EventTeam = TeamSize & { set: boolean };
export const teamOf = (e: { category: string | null; details?: EventDetails | null }): EventTeam | null =>
  e.category === 'hackathons' ? { min: e.details?.teamMin ?? 1, max: e.details?.teamMax ?? 10, set: (e.details?.teamMin ?? e.details?.teamMax) !== undefined } : null;
const sizeWord = (s: TeamSize) => (s.min === s.max ? `${s.min}` : `${s.min} to ${s.max}`);
/** Under the Team ticket switch. */
export const teamTicketLine = (s: EventTeam) => `One booking is one team of ${sizeWord(s)}. The price is per person.${s.set ? '' : ' Set your team size in Details.'}`;
// A ticket type's row: "₹399 · 80 tickets", "Free"; a team ticket's says the team (`team`, the event's).
export const ticketRow = (t: { pricePaise: number; quantity: number | null; team?: boolean }, team?: TeamSize | null) => [priceLabel(t.pricePaise), t.quantity && `${t.quantity.toLocaleString('en-IN')} ${t.quantity === 1 ? 'ticket' : 'tickets'}`, t.team && team && `Team of ${sizeWord(team)}`].filter(Boolean).join(' · ');
// A ticket's POST body (`was` null), or its PATCH body: only what changed, so a renamed ticket keeps its price.
export type TicketDraft = { name: string; pricePaise: number; quantity: number | null; perPersonLimit: number; note: string; team?: boolean };
export function ticketBody(d: TicketDraft, was: { name: string; pricePaise: number; quantity: number | null; perPersonLimit: number; note: string | null; team?: boolean } | null) {
  const all: Record<string, unknown> = { name: d.name.trim(), pricePaise: d.pricePaise, quantity: d.quantity, perPersonLimit: d.perPersonLimit, note: d.note.trim() || null };
  if (!!d.team !== !!was?.team) all.team = !!d.team;
  if (!was) return all;
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== was[k as keyof typeof was]));
}
// "How many" as typed: blank is no limit (null), else 1 to 1,00,000; NaN when it isn't one, so Add stays off.
export const quantityOf = (t: string) => {
  const v = t.trim().replace(/,/g, '');
  if (!v) return null;
  return /^\d{1,6}$/.test(v) && Number(v) >= 1 && Number(v) <= 100_000 ? Number(v) : NaN;
};

// ---------- You decide refunds (EVENT21) ----------

/** The page's row: "Until 1 day before", or null with nothing to show: every ticket is free, or an older API. */
export const cutoffRow = (f: Pick<Form, 'refundCutoffHours'>, tickets: readonly { pricePaise: number }[]) =>
  f.refundCutoffHours !== null && tickets.some((t) => t.pricePaise > 0) ? `Until ${REFUND_CUTOFF_WORDS[f.refundCutoffHours]} before` : null;
/** You decide until: "Fri 8 Jan, 9:00 PM", "Already passed", or "1 day before it starts" with no start yet. */
export const cutoffUntil = (startsAt: string | null, hours: RefundCutoff, now: number) => {
  if (!startsAt) return `${REFUND_CUTOFF_WORDS[hours]} before it starts`;
  const at = cutoffAt({ startsAt, refundCutoffHours: hours });
  return at.getTime() <= now ? 'Already passed' : indiaAt(at.toISOString());
};

// ---------- New event ----------

// The category a new event starts on, from the host's kind.
const KIND_CATEGORY: Record<string, string> = {
  'comedy-group': 'comedy', performer: 'comedy', 'jam-circle': 'jams', 'cafe-meetup': 'meetups', 'startup-community': 'meetups',
  'workshop-studio': 'workshops', college: 'fests', 'college-club': 'fests',
};
export const firstCategory = (kind: string | null | undefined) => KIND_CATEGORY[kind ?? ''] ?? 'events';
// Or copy one: "Tonight", "Today" or "Fri 4 Dec", India time; '' with no date.
export function copyWhen(startsAt: string | null, now: number) {
  if (!startsAt) return '';
  const { day, min } = partsOf(startsAt);
  return day === istDate(now) ? (min >= 17 * 60 ? 'Tonight' : 'Today') : dayLabel(day);
}

// The biggest centred box of a poster (3:4) or wide (4:3) inside a picked image, or null when the API will take it as
// is (its 1% slack). iOS's picker crops square whatever `aspect` asks, so the phone cuts the shape before uploading.
export function centreCrop(width: number, height: number, shape: 'poster' | 'wide') {
  const want = shape === 'poster' ? '3:4' : '4:3';
  if (mediaRatio(width, height) === want) return null;
  const [rw, rh] = shape === 'poster' ? [3, 4] : [4, 3];
  const side = Math.min(width / rw, height / rh);
  const w = Math.floor(side * rw);
  const h = Math.floor(side * rh);
  return { originX: Math.floor((width - w) / 2), originY: Math.floor((height - h) / 2), width: w, height: h };
}
