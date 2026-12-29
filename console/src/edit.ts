// New event, Edit and Cancel in the Console (WEB19, plan F42 B42; docs/context/web19-console-edit.md; boards NewEvent,
// EditEvent, EditVenue*, EditCancel*): the rules, worked out here so they can be tested without a browser. Ported from
// Event Partner (host/src/launch/editor.ts, acts.ts, cancel.ts): the Console can't import the app. Ticket types use
// event.ts's ticketBody (WEB17), never a second copy. Times are India time; money is paise.
import {
  categories, CHOICE_MAX, couponRefusal, couponWorth, cutoffAt, datesOf, DETAIL_KEYS, EditEvent, EditQuestions, EventDetails, type EventLanguage, type EventRow, type EventStats, type FeePlan, feeTerms, FEST_TYPES, formatLines, type HostCard,
  indiaDay, isAsked, parseLines, type PublishMissing, type Question, type QuestionKind, type RefundCutoff, Repeat, type RestPreview, type Series, SERIES_AHEAD, type SetEventActs,
  type TeamAct, type TeamCoupon, type TeamEvent, type TeamQuestion, type TeamSize, type TicketType, toBox, unitsLine,
} from "@orbit/contract";
import { capacityOf, hoursLine, repeatsOf, teamLine, whenLine } from "./event.ts";
import { clock, count, istDay, isUuid, rupees, when } from "./home.ts";

const MIN = 60_000;

// ---------- The form ----------
export type FestType = (typeof FEST_TYPES)[number];
// Day and Starts at as the boxes hold them (India time): "2026-12-13", "18:00".
export type Form = {
  title: string;
  category: string | null;
  day: string;
  time: string;
  minutes: number | null; // how long it lasts; the end is the start plus this
  venue: string;
  address: string;
  area: string;
  city: string;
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
  refundCutoffHours: RefundCutoff | null; // null: an older API doesn't send it, and its pills stay hidden
  geo: Geo | null; // the stored place's coordinates and placeId, carried while its venue and address stay
};
type Geo = { lat: number | null; lng: number | null; placeId: string | null };

export const LASTS = [1, 2, 3, 4, 6, 8].map((h) => h * 60); // How long's six pills, in minutes
export const lastsLabel = (min: number) => (min % 60 ? `${Math.floor(min / 60)} hr ${min % 60} min` : `${min / 60} hr`);
export const categoryLabel = (slug: string | null) => categories.find((c) => c.slug === slug)?.label ?? "";

export const formOf = (e: TeamEvent): Form => {
  const box = toBox(e.startsAt ?? undefined);
  const d = e.details ?? {};
  return {
    title: e.title,
    category: e.category,
    day: box.slice(0, 10),
    time: box.slice(11, 16),
    minutes: e.startsAt && e.endsAt ? Math.round((Date.parse(e.endsAt) - Date.parse(e.startsAt)) / MIN) : null,
    venue: e.place?.venue ?? "",
    address: e.place?.address ?? "",
    area: e.place?.area ?? "",
    city: e.place?.city ?? "",
    about: e.about ?? "",
    seating: d.seating ?? "",
    style: d.style ?? "",
    bring: d.bring ?? "",
    onSite: d.onSite ?? "",
    teamMin: d.teamMin?.toString() ?? "",
    teamMax: d.teamMax?.toString() ?? "",
    tracks: formatLines((d.tracks ?? []).map((r) => [r.name, r.brief])),
    prizes: formatLines((d.prizes ?? []).map((r) => [r.place, r.prize])),
    rounds: formatLines((d.rounds ?? []).map((r) => [r.name, r.when])),
    criteria: formatLines((d.criteria ?? []).map((r) => [r.name, r.weight])),
    festType: d.festType ?? null,
    highlights: (d.highlights ?? []).join("\n"),
    inRoom: !!e.inRoom,
    minAge: e.minAge ?? null,
    languages: e.languages ?? [], // an older API doesn't send it
    refundCutoffHours: e.refundCutoffHours ?? null,
    geo: e.place ? { lat: e.place.lat, lng: e.place.lng, placeId: e.place.placeId } : null,
  };
};

/** The start the boxes say, India time; null unless both are filled and make a real instant in the contract's years,
 * 2000 to 2100 (a five-digit year doesn't). */
export const startsOf = (f: Pick<Form, "day" | "time">) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.day) || !/^\d{2}:\d{2}$/.test(f.time)) return null;
  const s = `${f.day}T${f.time}:00+05:30`;
  const y = Number(f.day.slice(0, 4));
  return Number.isFinite(Date.parse(s)) && y >= 2000 && y <= 2100 ? s : null;
};
/** The Day box's last day: the contract's When takes years 2000 to 2100. */
export const LAST_DAY = "2100-12-31";

// Details, by category: Event Partner's labels and samples (host/src/app/edit.tsx TEXT).
export type DetailField = { key: Exclude<keyof Form, "festType" | "inRoom" | "minAge" | "languages" | "refundCutoffHours" | "category" | "minutes" | "geo">; label: string; placeholder: string; max: number; lines?: boolean; number?: boolean };
const F: Record<string, DetailField> = {
  seating: { key: "seating", label: "Seating", placeholder: "Floor cushions up front, chairs behind", max: 120 },
  style: { key: "style", label: "Playing", placeholder: "Acoustic, Bollywood and indie", max: 120 },
  bring: { key: "bring", label: "Bring", placeholder: "Your own instrument", max: 120 },
  onSite: { key: "onSite", label: "There already", placeholder: "A cajon, two guitars and a mic", max: 120 },
  teamMin: { key: "teamMin", label: "Smallest team", placeholder: "1", max: 2, number: true },
  teamMax: { key: "teamMax", label: "Biggest team", placeholder: "4", max: 2, number: true },
  tracks: { key: "tracks", label: "Tracks", placeholder: "AI | Build with open models\nFintech | Payments for small shops", max: 2000, lines: true },
  prizes: { key: "prizes", label: "Prizes", placeholder: "First | ₹50,000\nSecond | ₹25,000", max: 2000, lines: true },
  rounds: { key: "rounds", label: "Rounds", placeholder: "Ideas | Sat 10 AM\nFinals | Sun 4 PM", max: 2000, lines: true },
  criteria: { key: "criteria", label: "Judged on", placeholder: "Idea | 40\nBuild | 60", max: 2000, lines: true },
  highlights: { key: "highlights", label: "What’s on", placeholder: "Battle of the bands\nFood court", max: 2000, lines: true },
};
/** The typed fields a category shows (fests' Kind of fest is a list, drawn apart). */
export const detailFields = (category: string | null): DetailField[] =>
  ((DETAIL_KEYS[category as keyof typeof DETAIL_KEYS] ?? []) as readonly string[]).filter((k) => F[k]).map((k) => F[k]);

// The category's own details as typed, unchecked: blanks left out; a number that isn't one stays NaN, so the schema
// refuses it (and Save stays off) rather than the field quietly vanishing.
export function detailsOf(f: Form): Record<string, unknown> {
  const num = (t: string) => (t.trim() ? Number(t.trim()) : undefined);
  const lines = <K extends string, L extends string>(t: string, a: K, b: L) => {
    const rows = parseLines(t).map(([x, y]) => ({ [a]: x, [b]: y }) as Record<K | L, string>);
    return rows.length ? rows : undefined;
  };
  const highlights = f.highlights.split("\n").map((l) => l.trim()).filter(Boolean);
  const all: Record<string, unknown> = {
    seating: f.seating.trim() || undefined,
    style: f.style.trim() || undefined,
    bring: f.bring.trim() || undefined,
    onSite: f.onSite.trim() || undefined,
    teamMin: num(f.teamMin),
    teamMax: num(f.teamMax),
    tracks: lines(f.tracks, "name", "brief"),
    prizes: lines(f.prizes, "place", "prize"),
    rounds: lines(f.rounds, "name", "when"),
    criteria: lines(f.criteria, "name", "weight")?.map((c) => ({ name: c.name, weight: c.weight ? Number(c.weight) : NaN })),
    festType: f.festType ?? undefined,
    highlights: highlights.length ? highlights : undefined,
  };
  const keys = DETAIL_KEYS[f.category as keyof typeof DETAIL_KEYS] ?? [];
  return Object.fromEntries(keys.filter((k) => all[k] !== undefined).map((k) => [k, all[k]]));
}

const NAMES: Record<string, string> = {
  seating: "the seating", style: "what’s played", bring: "what to bring", onSite: "what’s there already",
  teamMin: "the smallest team (1 to 10)", teamMax: "the biggest team (1 to 10)", tracks: "the tracks (8 at most, each “Name | brief”)",
  prizes: "the prizes (10 at most, each “Place | prize”)", rounds: "the rounds (3 at most, each “Name | when”)",
  criteria: "Judged on (8 at most, each “Name | weight”)", festType: "the kind of fest", highlights: "What’s on (6 at most)",
};
/** Why the details can't be saved: the contract's own words for its checks (weights, team sizes), else "Check <field>". */
export const detailsProblem = (f: Form) => {
  const i = EventDetails.safeParse(detailsOf(f)).error?.issues[0];
  if (!i) return null;
  return i.code === "custom" ? i.message : `Check ${NAMES[String(i.path[0])] ?? "the details"}.`;
};

// The place goes only whole (venue, address, area and city), or as null when none is typed. While the venue and address
// are the stored ones, the stored coordinates and placeId go with it; else it's typed by hand, with none.
const PLACE_KEYS = ["venue", "address", "area", "city"] as const;
const placeOf = (f: Form, was?: Form) => {
  const [venue, address, area, city] = [f.venue.trim(), f.address.trim(), f.area.trim(), f.city.trim()];
  if (!(venue && address && area && city)) return null;
  const kept = was?.geo && venue === was.venue.trim() && address === was.address.trim();
  return kept ? { venue, address, area, city, ...was.geo } : { venue, address, area, city };
};
export const placeHalf = (f: Form) => !placeOf(f) && !!(f.venue.trim() || f.address.trim() || f.area.trim() || f.city.trim());

const instant = (s: string | null) => (s ? Date.parse(s) : null);

/** PATCH /events/:id: only the keys changed from `was` (the form as the event loaded), compared trimmed. A place with a
 * new venue or address goes typed by hand, with no coordinates: the event then matches by its city. */
export function bodyOf(f: Form, was: Form) {
  const b: Record<string, unknown> = {};
  if (f.title.trim() !== was.title) b.title = f.title.trim();
  if (f.category !== was.category) b.category = f.category;
  const start = startsOf(f);
  // The same instant written another way (+05:30 against the API's Z) isn't a change.
  const moved = instant(start) !== instant(startsOf(was));
  if (moved) b.startsAt = start;
  // How long alone, with no start, has nothing to end.
  if (moved || (start && f.minutes !== was.minutes)) b.endsAt = start && f.minutes ? new Date(Date.parse(start) + f.minutes * MIN).toISOString() : null;
  if (PLACE_KEYS.some((k) => f[k].trim() !== was[k].trim())) b.place = placeOf(f, was);
  if ((f.about.trim() || null) !== (was.about || null)) b.about = f.about.trim() || null;
  // Details replace the category's own keys, so they go whole, and only when what that category shows changed.
  const details = detailsOf(f);
  if (JSON.stringify(details) !== JSON.stringify(detailsOf({ ...was, category: f.category }))) b.details = details;
  if (f.inRoom !== was.inRoom && f.category === "meetups") b.inRoom = f.inRoom;
  if (f.minAge !== was.minAge) b.minAge = f.minAge;
  if (f.languages.join() !== was.languages.join()) b.languages = f.languages;
  if (f.refundCutoffHours !== was.refundCutoffHours) b.refundCutoffHours = f.refundCutoffHours;
  return b;
}

/** Why Save can't send this, in words, or null (nothing changed is not a problem: Save is just off). */
export function saveProblem(f: Form, was: Form): string | null {
  const b = bodyOf(f, was);
  if (!Object.keys(b).length) return null;
  if (!f.title.trim()) return "Add a name.";
  if (!f.day !== !f.time) return "Pick a day and a time.";
  if (f.day && f.time && !startsOf(f)) return "Pick a date between 2000 and 2100.";
  if (startsOf(f) && !f.minutes) return "Pick how long it lasts.";
  if ("place" in b && placeHalf(f)) return "Add the venue, address, area and city, or none of them.";
  const i = EditEvent.safeParse(b).error?.issues[0];
  if (!i) return null;
  if (i.path[0] === "details") return detailsProblem(f) ?? "Check the details.";
  if (i.path[0] === "place") return i.path[1] === "city" ? "Pick a city from the list." : "Check the place.";
  if (i.path[0] === "about") return "About is 5,000 characters at most.";
  return i.code === "custom" ? i.message : "Check what you typed.";
}

/** Under the refund cut-off's pills (EVENT21): why it can't change, that the pick (from the start as typed) has gone by, or
 * what it does. */
export const cutoffLine = (startsAt: string | null, hours: RefundCutoff, locked: boolean, now: number) =>
  locked
    ? "Someone has paid or is paying, so this stays as they saw it."
    : startsAt && cutoffAt({ startsAt, refundCutoffHours: hours }).getTime() <= now
      ? "That time has passed, so Orbit decides every refund."
      : "Buyers see this before they pay. Once a ticket sells, it can’t change.";

/** Of a changes object from the browser, only the keys this page edits; then EditEvent checks it. */
const EDIT_KEYS = ["title", "category", "startsAt", "endsAt", "place", "about", "details", "inRoom", "minAge", "languages", "refundCutoffHours"] as const;
export function editKeys(changes: unknown): Record<string, unknown> | null {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return null;
  const c = changes as Record<string, unknown>;
  return Object.fromEntries(EDIT_KEYS.filter((k) => k in c).map((k) => [k, c[k]]));
}

// EVENT17: the API's changeOf (api/src/events/rules.ts), over what the Console has: the event as read and the body Save
// sends. Holders are `told` when the start, end or place text changes; a start moved more than 2 hours, or another place,
// lets them take a full refund until it starts, for up to 7 days. Another place: one added or removed, another area or
// city, another venue name without the same placeId, or two placeIds and two addresses. Case and spaces aside. Small
// moves add up: the 2 hours count from movedFrom, the start before them, as well as from the start now.
const MOVE = 2 * 3600_000;
const norm = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
type Spot = { venue: string; address: string; area: string; city: string; placeId?: string | null };
export function changeOf(
  e: Pick<TeamEvent, "status" | "startsAt" | "endsAt" | "movedFrom" | "place">,
  b: { startsAt?: unknown; endsAt?: unknown; place?: unknown },
): { told: boolean; refund: boolean } {
  if (e.status !== "published") return { told: false, refund: false };
  const ms = (s: unknown) => (typeof s === "string" ? Date.parse(s) : null);
  const start = "startsAt" in b && ms(b.startsAt) !== ms(e.startsAt);
  const end = "endsAt" in b && ms(b.endsAt) !== ms(e.endsAt);
  const cur: Spot | null = e.place;
  const to = "place" in b ? ((b.place as Spot | null) ?? null) : cur;
  const text = PLACE_KEYS.some((k) => (to?.[k] ?? null) !== (cur?.[k] ?? null));
  const sameId = !!to?.placeId && to.placeId === cur?.placeId;
  const otherId = !!to?.placeId && !!cur?.placeId && to.placeId !== cur.placeId;
  const same = (k: keyof Spot) => norm(to?.[k]) === norm(cur?.[k]);
  const other = !to !== !cur || (!!to && (!same("area") || !same("city") || (!sameId && !same("venue")) || (otherId && !same("address"))));
  const s0 = ms(e.startsAt);
  const s1 = ms(b.startsAt);
  const away = (from: number | null) => from === null || s1 === null || Math.abs(s1 - from) > MOVE;
  const far = start && (away(s0) || away(ms(e.movedFrom) ?? s0));
  return { told: start || end || text, refund: far || other };
}

/** What an Event lead can't save (the API's 403 adminOnly, routes.ts leadDates, leadAsk and leadPlace, in its order): a
 * published event's day or hours; any new day, hours or place while an Admin's ask to an Orbit venue is live (asked or
 * held, slots/asks.ts LIVE); a place that lets holders take a full refund. null: theirs to save. */
const PLACE_COLUMNS = ["venue", "address", "area", "city", "lat", "lng", "placeId"] as const;
export function leadProblem(e: Pick<TeamEvent, "status" | "startsAt" | "endsAt" | "movedFrom" | "place" | "venueAsk">, b: Record<string, unknown>) {
  const ms = (v: unknown) => (typeof v === "string" && v ? Date.parse(v) : null);
  const redated = (["startsAt", "endsAt"] as const).some((k) => k in b && ms(b[k]) !== ms(e[k]));
  const to = (b.place ?? null) as Record<string, unknown> | null;
  const cur = e.place as Record<string, unknown> | null;
  const moved = redated || ("place" in b && PLACE_COLUMNS.some((k) => (to?.[k] ?? null) !== (cur?.[k] ?? null)));
  if (redated && e.status !== "draft") return "This event is on sale, so an Admin changes its day and hours.";
  const ask = e.venueAsk;
  if (moved && (ask?.status === "asked" || ask?.status === "held"))
    return `An Admin asked ${ask.venueName} to hold this event's hours, so an Admin changes its day, hours and place.`;
  if ("place" in b && changeOf(e, { place: b.place }).refund) return "A new place lets holders take a full refund, so an Admin changes it.";
  return null;
}

/** "18 tickets are sold", "1 ticket is sold". */
const soldWord = (n: number) => `${ticketCount(n)} ${n === 1 ? "is" : "are"} sold`;
/** Save's extra step: a published event's day, time or place changes with tickets sold (EVENT17). `sold` null: the stats
 * didn't load, so it's taken as sold and the words go without the count. Null: no step. */
export function moveStep(e: Pick<TeamEvent, "status" | "startsAt" | "endsAt" | "movedFrom" | "place">, body: Record<string, unknown>, sold: number | null) {
  const c = changeOf(e, body);
  if (!c.told || sold === 0) return null;
  const head = sold === null ? "Ticket holders are told" : `${soldWord(sold)}. Holders are told`;
  return c.refund ? `${head}, and can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings.` : `${head}.`;
}
/** The same step for a save of the rest (WEB26): the API weighs each date against its own start before this run of small
 * moves (movedFrom) and its own place, which the Console doesn't have for the later dates, so a move that's told-only here
 * may open refunds on another date. Null: this date's change tells nobody. */
export function restMoveStep(e: Pick<TeamEvent, "status" | "startsAt" | "endsAt" | "movedFrom" | "place">, body: Record<string, unknown>) {
  const c = changeOf(e, body);
  if (!c.told) return null;
  return c.refund
    ? "Ticket holders on each date are told, and can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings."
    : "Ticket holders on each date are told. Where a date ends up more than 2 hours from where it was, or at another place, they can take a full refund until it starts, for up to 7 days; Orbit’s fee on those refunds comes from your earnings.";
}

// ---------- The checklist (the API's `missing`, never worked out here) ----------
export type Check = { key: "category" | "when" | "where" | "poster" | "tickets"; label: string; done: boolean; note: string };
export const ticketCount = (n: number) => `${count(n)} ${n === 1 ? "ticket" : "tickets"}`;
const priceWord = (p: number) => (p === 0 ? "Free" : rupees(p));
export const datePassed = (e: Pick<TeamEvent, "startsAt" | "endsAt">, now: number) => !!e.startsAt && Date.parse(e.endsAt ?? e.startsAt) <= now;

/** The aside's five rows, each done unless `missing` names it; `venue` turns Where. The h2 says whether any is left. */
export function checklist(e: TeamEvent, missing: readonly PublishMissing[], tickets: readonly Pick<TicketType, "name" | "pricePaise">[], now: number) {
  const ask = e.venueAsk;
  const needs = (k: PublishMissing) => missing.includes(k);
  const whereNeeded = needs("where")
    ? "Add a place."
    : needs("venue") && ask
      ? ask.status === "asked"
        ? `Waiting for ${ask.venueName}`
        : ask.status === "declined"
          ? `${ask.venueName} said no`
          : `Ask ${ask.venueName} to hold it.`
      : "";
  const whereDone =
    ask?.status === "held" && e.place?.venue === ask.venueName
      ? `${ask.venueName}, holding ${unitsLine(ask.units)}`
      : e.place
        ? [e.place.venue, e.place.area].filter(Boolean).join(", ")
        : e.online
          ? "Online"
          : "";
  const rows: Check[] = [
    { key: "category", label: "Category", done: !needs("category"), note: needs("category") ? "Pick a category." : categoryLabel(e.category) },
    {
      key: "when",
      label: "When",
      done: !needs("when"),
      note: needs("when") ? (datePassed(e, now) ? "The date has passed. Pick a new one." : "Pick a day and time.") : (seriesWhen(e) ?? whenLine(e)),
    },
    { key: "where", label: "Where", done: !needs("where") && !needs("venue"), note: whereNeeded || whereDone },
    { key: "poster", label: "Poster", done: !needs("poster"), note: needs("poster") ? "Add a 3:4 poster." : "Added" },
    {
      key: "tickets",
      label: "Tickets",
      done: !needs("tickets"),
      note: needs("tickets") ? "Add at least one ticket type." : tickets.map((t) => `${t.name} · ${priceWord(t.pricePaise)}`).join(", "),
    },
  ];
  return { head: rows.some((r) => !r.done) ? "Before it can go out" : "Ready to go out", rows };
}

/** The aside once published: "Published · 18 of 60 sold", "Published · 18 sold" with no limit. */
export function publishedLine(types: EventStats["types"]) {
  const sold = types.reduce((n, t) => n + t.sold, 0);
  const c = capacityOf(types);
  return `Published · ${c === null ? count(sold) : `${count(sold)} of ${count(c)}`} sold`;
}

// ---------- Tickets ----------
/** A ticket type's row: "General · ₹199" over "60 tickets · up to 10 a booking", or a hackathon's "Team of 2 to 4". */
export const ticketRow = (t: Pick<TicketType, "name" | "pricePaise" | "quantity" | "perPersonLimit"> & { team?: boolean }, team?: TeamSize | null) => ({
  title: `${t.name} · ${priceWord(t.pricePaise)}`,
  line: `${t.quantity === null ? "No limit" : ticketCount(t.quantity)} · ${t.team && team ? teamLine(team) : `up to ${t.perPersonLimit} a booking`}`,
});
export const MAX_TICKETS = 20; // the API's

// ---------- Questions (EVENT18, docs/context/event18-booking-questions-plan.md) ----------
export const KIND_LABELS: Record<QuestionKind, string> = { text: "Short answer", choice: "Pick one", yesno: "Yes or no" };
type Types = readonly Pick<TicketType, "id" | "name">[];
// The boxes as they are. `choices`: one a line; once answered, only the ones to add. `skip`: the ticket types unticked, so
// one added while the form is open comes ticked.
export type QuestionDraft = { ask: string; kind: QuestionKind; choices: string; must: boolean; skip: string[] };

// The types ticked, as sent: null for all of them.
const ticked = (types: Types, on: (id: string) => boolean) => {
  const ids = types.filter((x) => on(x.id)).map((x) => x.id);
  return ids.length === types.length ? null : ids;
};
const ticketsOf = (types: Types, q: Pick<Question, "tickets">) => ticked(types, (id) => !q.tickets || q.tickets.includes(id));

export const questionDraft = (types: Types, q?: TeamQuestion): QuestionDraft => ({
  ask: q?.ask ?? "",
  kind: q?.kind ?? "text",
  choices: q && !q.answered ? (q.choices ?? []).join("\n") : "",
  must: q?.must ?? false,
  skip: q?.tickets ? types.filter((x) => !q.tickets!.includes(x.id)).map((x) => x.id) : [],
});

/** Whether the form has a box a ticket type: with two or more, or where the one left is unticked (the question's own type was
 * removed), so asking it again is the host's to pick. */
export const picksTickets = (types: Types, skip: readonly string[], q?: Pick<Question, "tickets">) => types.length > 1 || q?.tickets?.length === 0 || types.some((x) => skip.includes(x.id));

/** Edit's questions: those the host stopped asking aren't listed. One whose only ticket type was removed is, as "No ticket". */
export const listedQuestions = (qs: readonly TeamQuestion[]) => qs.filter((q) => !q.off);
export const askedCount = (qs: readonly TeamQuestion[]) => qs.filter(isAsked).length;

/** "Veg or non-veg?" over "Pick one · Must answer · Every ticket"; the tickets only where the event has two types or more. */
export function questionRow(q: TeamQuestion, types: Types) {
  const on = ticketsOf(types, q);
  const tickets = on?.length === 0 || q.tickets?.length === 0 ? "No ticket" : types.length < 2 ? "" : on ? types.filter((x) => on.includes(x.id)).map((x) => x.name).join(", ") : "Every ticket";
  return { title: q.ask, line: [KIND_LABELS[q.kind], q.must ? "Must answer" : "Optional", tickets].filter(Boolean).join(" · ") };
}

// One change to the list, as the browser sends it. `set`: the keys that changed (a new one's, all); kind and choices go
// together. `more`: choices added to an answered one.
export type QuestionChange = { id: string; act: "add" | "edit" | "stop" | "remove"; set?: Partial<Omit<Question, "id" | "off">>; more?: string[] };

/** What the form sends, or why it can't. `changed` false: nothing to save. */
export function questionBody(d: QuestionDraft, types: Types, q?: TeamQuestion): Pick<QuestionChange, "set" | "more"> & { changed: boolean } | { why: string } {
  const ask = d.ask.trim();
  const typed = d.choices.split("\n").map((c) => c.trim()).filter(Boolean);
  const choices = d.kind === "choice" ? [...(q?.answered ? (q.choices ?? []) : []), ...typed] : undefined;
  const tickets = ticked(types, (id) => !d.skip.includes(id));
  if (!ask) return { why: "Write the question." };
  if (choices) {
    const twice = choices.find((c, i) => choices.findIndex((x) => same(x, c)) < i);
    if (twice) return { why: `“${twice}” is there twice.` };
    if (choices.length < 2) return { why: "Add at least 2 choices." };
    if (choices.length > 10) return { why: "10 choices at most." };
    if (choices.some((c) => c.length > CHOICE_MAX)) return { why: `Keep each choice to ${CHOICE_MAX} characters.` };
  }
  if (tickets?.length === 0) return { why: "Pick at least one ticket." };
  const all = { ask, kind: d.kind, choices, must: d.must, tickets };
  const i = EditQuestions.safeParse([all]).error?.issues[0];
  if (i) return { why: i.code === "custom" ? i.message : "Check what you typed." };
  if (!q) return { set: all, changed: true };
  const set: NonNullable<QuestionChange["set"]> = {};
  if (d.must !== q.must) set.must = d.must;
  if (JSON.stringify(tickets) !== JSON.stringify(ticketsOf(types, q))) set.tickets = tickets;
  if (!q.answered) {
    if (ask !== q.ask) set.ask = ask;
    if (d.kind !== q.kind || choices?.join("\n") !== q.choices?.join("\n")) Object.assign(set, { kind: d.kind, choices });
  }
  const more = q.answered && d.kind === "choice" && typed.length ? typed : undefined;
  return { set, ...(more && { more }), changed: !!more || Object.keys(set).length > 0 };
}

/** The whole list to send: the event's as it is now with this one change, so what someone else added or edited since the
 * page loaded stays. null: an edit of one that's gone or no longer asked. An add sent again finds its own id and replaces it.
 * A key sent as undefined never arrives, so a new kind clears the old one's choices here. */
export function applyQuestion(now: readonly TeamQuestion[], { id, act, set, more }: QuestionChange): unknown[] | null {
  const old = now.find((q) => q.id === id);
  if (act === "remove") return now.filter((q) => q.id !== id);
  if (act === "edit" && (!old || old.off)) return null;
  const add = more?.filter((c) => !old?.choices?.some((x) => same(x, c)));
  const kept = act === "edit" && old ? { ...old, ...(set?.kind && set.kind !== "choice" && { choices: undefined }) } : {};
  const next = act === "stop" ? { ...old, off: true } : { ...kept, ...set, ...(add && { choices: [...(old?.choices ?? []), ...add] }), id };
  return old || act === "stop" ? now.map((q) => (q.id === id ? next : q)) : [...now, next];
}

/** A change from the browser, its shape checked; EditQuestions then checks what it makes of the list. */
export function questionChange(c: unknown): QuestionChange | null {
  if (!c || typeof c !== "object") return null;
  const { id, act, set, more } = c as Record<string, unknown>;
  if (!isUuid(id) || !["add", "edit", "stop", "remove"].includes(act as string)) return null;
  if (set !== undefined && (!set || typeof set !== "object" || Array.isArray(set))) return null;
  if (more !== undefined && !(Array.isArray(more) && more.every((m) => typeof m === "string"))) return null;
  return { id, act, set, more } as QuestionChange;
}

// ---------- Coupons (EVENT19, docs/context/event19-coupons-plan.md); the form's rules are the contract's couponForm.ts ----------
/** The code as typed: capitals don't matter, and nothing but letters and numbers goes in. */
// ponytail: Event Partner has its own; one in the contract comes with the web's slice (C4), for both to use.
export const codeOf = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** "ROAST20" over "20% off · 12 of 50 used · ₹957.60 taken off", after "Stopped" or "Ended". */
export function couponRow(c: TeamCoupon, now: number) {
  const over = c.stopped ? "Stopped" : c.endsAt && Date.parse(c.endsAt) <= now ? "Ended" : "";
  const used = c.used ? `${count(c.used)}${c.uses === null ? "" : ` of ${count(c.uses)}`} used` : "";
  return { title: c.code, line: [over, couponWorth(c), used, c.tookOffPaise ? `${rupees(c.tookOffPaise)} taken off` : ""].filter(Boolean).join(" · ") };
}
/** How many later dates a coupon made or stopped here can go to too: laterDates' on a published date that hasn't ended. A
 * draft's dates take its coupons when it's published. `oneSeat`: a lead of this date alone, whom the API would refuse the rest. */
export const couponLater = (e: Pick<TeamEvent, "series" | "status">, later: number | null, o: { ended: boolean; oneSeat: boolean }) =>
  !e.series || e.status !== "published" || o.ended || o.oneSeat ? 0 : later;
/** The form that shows: "new" or a coupon's id, null when it can't: the section is off or locked, the coupons didn't
 * load again, or that one has gone. A refusal whose form doesn't show goes above the rows instead, never lost. */
export const openCoupon = (open: string | null, ids: readonly string[] | null, can: boolean) =>
  can && ids && open && (open === "new" || ids.includes(open)) ? open : null;
/** A refused coupon write in words. A lead with no seat on one of the later dates gets the API's bare 404: `read` asks for
 * this date's coupons, and if it's still here (a new one: if they can be read) that's why. Else the API's own words. */
export async function couponNo(
  r: { status: number; error: { message: string } },
  o: { id: string | null; lead: boolean; later: boolean; stop: boolean },
  read: () => Promise<{ ok: true; data: readonly Pick<TeamCoupon, "id">[] } | { ok: false }>,
) {
  if (r.status !== 404 || !o.lead || !o.later) return r.error.message;
  const now = await read();
  return couponRefusal(r, { ...o, here: now.ok && (!o.id || now.data.some((c) => c.id === o.id)) });
}

// ---------- New event: Or copy one ----------
/** "Tonight", "Today" or "Fri 4 Dec", India time; "" with no date. */
export function copyWhen(startsAt: string | null, now: number) {
  if (!startsAt) return "";
  const t = Date.parse(startsAt);
  if (istDay(t) !== istDay(now)) return indiaDay(startsAt);
  return new Date(t + 19_800_000).getUTCHours() >= 17 ? "Tonight" : "Today";
}

// ---------- With: acts (Event Partner's acts.ts) ----------
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** A search result can go on when it isn't on already and isn't the event's own host. */
export const pickable = (hosts: readonly HostCard[], list: readonly TeamAct[], ownHostId: string) =>
  hosts.filter((h) => !list.some((a) => same(a.hostId, h.id)) && !same(h.id, ownHostId));
const ids = (list: readonly TeamAct[]) => list.map((a) => a.hostId.toLowerCase());
/** PUT /events/:id/acts: `shown` is the list as loaded, so a change made since is refused (409 stale), not overwritten. */
export const actsBody = (loaded: readonly TeamAct[], next: readonly { hostId: string }[]): SetEventActs => ({
  shown: ids(loaded),
  hostIds: next.map((a) => a.hostId.toLowerCase()),
});
export const actName = (a: TeamAct) => (a.shown ? a.name : "Hidden");

/** "today, 4:20 PM" or "Sun 13 Dec, 4:20 PM". */
export const atLine = (at: string, now: number) => (istDay(Date.parse(at)) === istDay(now) ? `today, ${clock(at)}` : when(at));

// ---------- Cancel ----------
/** Cancel event shows on a published event that hasn't ended (the API: 409 notNow, ended). */
export const canCancel = (e: Pick<TeamEvent, "status" | "endsAt">, now: number) => e.status === "published" && !(e.endsAt && Date.parse(e.endsAt) <= now);
/** Cancel goes only with a reason: every ticket holder reads it. */
export const reasonOk = (reason: string) => reason.trim().length > 0;

export type Line = { label: string; note: string; value: string; total?: boolean; owes?: boolean };
type Paid = EventStats["paid"];
const signed = (p: number) => (p < 0 ? `−${rupees(-p)}` : rupees(p));
const minus = (p: number) => `−${rupees(p)}`;

/**
 * The Cancel statement, from GET /events/:id/stats before the cancel. Buyers: tickets cancelled (free ones too), then the
 * prices and the fee they paid on top, to the API's backPaise. Earnings (B50, EditCancelFee): earned now, less the
 * prices and the fee going back, to the API's earningsAfterPaise. Each total is the API's own; a detail row shows only
 * while the rows add up to it, so no row ever makes the sum wrong. Left out when nothing goes back, or the API sends no
 * B50 figures. Never a row saying Orbit pays the fee: the host bears it.
 */
export function cancelRows(paid: Paid, sold: number, plan: FeePlan | null) {
  const buyers: Line[] = [{ label: "Tickets cancelled", note: "", value: count(sold) }];
  if (paid.backPaise <= 0) return { buyers, earnings: null, nothing: "Nothing was paid, so nothing goes back." };
  if (paid.pricesPaise + paid.buyerFeesPaise === paid.backPaise) {
    buyers.push({ label: "Ticket prices back", note: ticketCount(paid.tickets), value: rupees(paid.pricesPaise) });
    if (paid.buyerFeesPaise > 0) buyers.push({ label: "Buyer fee back", note: "Paid on top", value: rupees(paid.buyerFeesPaise) });
  }
  buyers.push({ label: "Buyers get back", note: "Every ticket in full", value: rupees(paid.backPaise), total: true });

  const { earningsPaise: earned, chargePaise: charge, earningsAfterPaise: after } = paid;
  if (earned === undefined || charge === undefined || after === undefined) return { buyers, earnings: null, nothing: null };
  // The plan's percentage only when this sale's fee is that plan's (a ticket's rounding aside): the plan may have changed.
  const bps = plan ? feeTerms(120_000, 1, plan, false).buyerFeeBps : null;
  const pct =
    bps !== null && Math.abs(paid.buyerFeesPaise - (paid.pricesPaise * bps) / 10_000) <= paid.tickets ? `${bps / 100}% · from your earnings` : "From your earnings";
  const earnings: Line[] =
    earned - paid.pricesPaise - paid.buyerFeesPaise === after
      ? [
          { label: "Earned from it", note: "", value: signed(earned) },
          { label: "Ticket prices back", note: "", value: minus(paid.pricesPaise) },
          ...(paid.buyerFeesPaise > 0 ? [{ label: "Buyer fee", note: pct, value: minus(paid.buyerFeesPaise) }] : []),
        ]
      : [];
  earnings.push({ label: "Your earnings from it", note: after < 0 ? "Taken from your next payouts" : "", value: signed(after), total: true, owes: after < 0 });
  return { buyers, earnings, nothing: null };
}

// `dates`: a cancel of the rest (WEB26), how many dates it cancelled; `listed`, how many its confirm showed.
export type Before = { sold: number; tickets: number; backPaise: number; dates?: number; listed?: number };
/** The cancelled state: "Cancelled today, 4:20 PM", then what goes back, from the stats read before the cancel (this
 * visit only: after it, `paid` and `sold` read 0). The rest's says on how many dates. */
export function cancelledLine(cancelledAt: string, before: Before | null, now: number) {
  const head = `Cancelled ${atLine(cancelledAt, now)}`;
  if (!before) return { head, money: null };
  const on = before.dates ? `, on ${datesWord(before.dates)}` : "";
  // More dates than the confirm listed: some were added meanwhile (none paid: the totals the cancel checks still held).
  const d = (before.dates ?? 0) - (before.listed ?? before.dates ?? 0);
  const off = d > 0 ? `, ${count(d)} more than listed: dates were added meanwhile` : d < 0 ? `, ${count(-d)} fewer than listed` : "";
  if (before.backPaise > 0) return { head, money: `${rupees(before.backPaise)} is going back to the buyers of ${ticketCount(before.tickets)}${on}${off}.` };
  if (before.dates) return { head, money: `${datesWord(before.dates)} cancelled${off}.` };
  return { head, money: before.sold > 0 ? `${ticketCount(before.sold)} cancelled.` : null };
}
/** A cancelled event's earnings on a later open (the money read): "−₹179.10", with the payouts note below 0; null when the
 * cancel charged nothing. */
export function cancelledEarnings(m: { earningsPaise: number; chargePaise?: number } | undefined) {
  if (!m?.chargePaise) return null;
  return { value: signed(m.earningsPaise), owes: m.earningsPaise < 0 };
}

// ---------- A series (WEB26, EVENT16; docs/context/web26-console-repeat.md) ----------
// The API's own words for its refusals (api/src/events/routes.ts), shown before any call is made.
export const NEEDS_DATE = "Pick the first date's day and hours first: the repeat counts from them.";
export const ONE_DATE = "That repeat ends before a second date. Pick a later end or more dates.";
export const VENUE_REPEAT = "This draft asked a venue, which holds one date's hours, so it can't repeat. Withdraw the ask first."; // PUT repeat's
export const ASK_REPEAT = "This draft repeats, and a venue holds one date's hours. Remove the repeat to ask a venue."; // PUT venue-ask's
export const NO_MORE = "No more dates fit: 12 are coming up already, or the repeat has ended.";
const NO_END = "Pick an end date or a number of dates."; // the contract's Repeat refine

export const datesWord = (n: number) => `${count(n)} ${n === 1 ? "date" : "dates"}`;
const short = (at: string) => indiaDay(at).slice(4); // "13 Dec"
const CAP = 104;

// The chips as picked: `until` is an India day, "YYYY-MM-DD".
export type RepeatForm = { every: "none" | "week" | "month"; ends: "count" | "date"; n: number; until: string };
export const repeatOf = (s: Series | null): RepeatForm =>
  !s
    ? { every: "none", ends: "count", n: 12, until: "" }
    : s.count != null
      ? { every: s.every, ends: "count", n: s.count, until: "" }
      : { every: s.every, ends: "date", n: 12, until: toBox(s.until ?? undefined).slice(0, 10) };
/** PUT /events/:id/repeat's body: the last date's end of its India day, as the API keeps it. null: none (DELETE), or no last date picked yet. */
export function repeatBody(r: RepeatForm): Repeat | null {
  if (r.every === "none") return null;
  if (r.ends === "count") return { every: r.every, count: r.n };
  return /^\d{4}-\d{2}-\d{2}$/.test(r.until) ? { every: r.every, until: `${r.until}T23:59:59.999+05:30` } : null;
}
export const repeatDirty = (r: RepeatForm, was: RepeatForm) => JSON.stringify(repeatBody(r)) !== JSON.stringify(repeatBody(was));

/** The preview under the chips, over the form's Day, Starts at and How long, saved or not: its line, the first 12 days
 * and a note; or the API's line for why it can't repeat (`problem`); null when it doesn't. */
export type RepeatPreview = { problem: string } | { line: string; dates: string; note: string; total: number };
export function repeatPreview(f: Pick<Form, "day" | "time" | "minutes">, r: RepeatForm): RepeatPreview | null {
  if (r.every === "none") return null;
  const start = startsOf(f);
  if (!start || !f.minutes) return { problem: NEEDS_DATE };
  const body = repeatBody(r);
  if (!body) return { problem: NO_END };
  if (!Repeat.safeParse(body).success) return { problem: "Pick a date between 2000 and 2100." };
  const s = new Date(start);
  // ponytail: counts to 104, then "Over 104 dates, from Sun 13 Dec"; the API has no cap short of 2100.
  const all = datesOf(s, new Date(s.getTime() + f.minutes * MIN), body, 0, CAP + 1).map((d) => d.startsAt.toISOString());
  if (all.length < 2) return { problem: ONE_DATE };
  const line = all.length > CAP ? `Over ${CAP} dates, from ${indiaDay(all[0])}` : `${all.length} dates, ${indiaDay(all[0])} to ${indiaDay(all.at(-1)!)}`;
  const more = all.length > SERIES_AHEAD;
  return {
    line,
    dates: all.slice(0, SERIES_AHEAD).map(short).join(", ") + (more ? ", …" : ""),
    note: more ? "The first 12 go out when you publish. Add more as they pass: 12 are coming up at a time." : "Each date is its own event, with its own tickets.",
    total: all.length,
  };
}

/** How many dates Publish makes: the rule's first 12. null with no series or no dates. */
export function seriesMade(e: Pick<TeamEvent, "series" | "startsAt" | "endsAt">) {
  if (!e.series || !e.startsAt || !e.endsAt) return null;
  return datesOf(new Date(e.startsAt), new Date(e.endsAt), e.series, 0, SERIES_AHEAD).length;
}
/** The checklist's When with a saved series: "Every Sunday, 6 to 9 PM · 12 dates". */
function seriesWhen(e: TeamEvent) {
  const label = repeatsOf(e);
  if (!label || !e.series || !e.endsAt) return null;
  const n = datesOf(new Date(e.startsAt!), new Date(e.endsAt), e.series, 0, CAP + 1).length;
  if (n < 2) return null; // whenLine: a rule that no longer makes a second date (publish says oneDate)
  return `${label}, ${hoursLine(e)} · ${n > CAP ? `over ${CAP} dates` : datesWord(n)}`;
}

const upcoming = (r: EventRow, now: number) => r.status === "published" && !!r.endsAt && Date.parse(r.endsAt) > now;
const after = (a: { startsAt: string | null; id: string }, b: { startsAt: string | null; id: string }) => {
  const d = Date.parse(a.startsAt ?? "") - Date.parse(b.startsAt ?? "");
  return d > 0 || (d === 0 && a.id > b.id);
};
/** Save for "This and N later dates": the series' published dates after this one by (startsAt, id), not ended. null: unknown (no rows). */
export function laterDates(rows: readonly EventRow[] | null, e: Pick<TeamEvent, "id" | "startsAt" | "series">, now: number) {
  if (!rows) return null;
  if (!e.series) return 0;
  return rows.filter((r) => r.series?.id === e.series!.id && upcoming(r, now) && after(r, e)).length;
}
/** The series' upcoming published dates, this one included ("9 dates coming up"). */
export const datesAhead = (series: Series, rows: readonly EventRow[], now: number) => rows.filter((r) => r.series?.id === series.id && upcoming(r, now)).length;
/** Add dates' pill: under 12 coming up and, with a count, a date left in it. Errs towards showing: the API's noMore answers. */
export function canAddDates(series: Series, rows: readonly EventRow[], now: number) {
  if (datesAhead(series, rows, now) >= SERIES_AHEAD) return false;
  const last = rows.filter((r) => r.series?.id === series.id).reduce<EventRow | null>((a, r) => (!a || r.series!.index > a.series!.index ? r : a), null);
  // ponytail: an until isn't checked here: the next date counts from the series' anchor and shift, which Series doesn't
  // carry, so the pill shows and the API's noMore says when the repeat has ended.
  return !last || series.count == null || last.series!.index + 1 < series.count;
}

const paidWord = (n: number) => `${count(n)} paid ${n === 1 ? "ticket" : "tickets"}`;
/** Cancel the rest's confirm, from GET /events/:id/rest: a row a date, then the API's totals. A date row carries its amount
 * only while the rows add up to the total (cancelRows' rule: no row ever makes the sum wrong). */
export function restRows(p: RestPreview) {
  const adds = p.backPaise > 0 && p.dates.reduce((n, d) => n + d.backPaise, 0) === p.backPaise;
  const dates: Line[] = p.dates.map((d) => ({
    label: d.startsAt ? indiaDay(d.startsAt) : "No date",
    note: d.tickets ? paidWord(d.tickets) : "Nothing paid",
    value: adds ? rupees(d.backPaise) : "",
  }));
  const totals: Line[] = [];
  if (p.backPaise > 0) {
    totals.push({ label: "Buyers get back", note: `${paidWord(p.tickets)} on ${datesWord(p.dates.length)}`, value: rupees(p.backPaise), total: true });
    if (p.chargePaise > 0) totals.push({ label: "Fee on these refunds", note: "From your earnings", value: minus(p.chargePaise) });
  }
  const first = p.dates[0]?.startsAt;
  return {
    dates,
    totals,
    nothing: p.backPaise > 0 ? null : "Nothing was paid, so nothing goes back.",
    question: (title: string) => `Cancel ${title} on ${datesWord(p.dates.length)}${first ? `, from ${indiaDay(first)}` : ""}?`,
    go: `Cancel ${datesWord(p.dates.length)}`,
  };
}
/** What cancel-rest sends: exactly the two totals and the dates the confirm shows (API27, API30). */
export const restSaw = (p: RestPreview) => ({ backPaise: p.backPaise, chargePaise: p.chargePaise, dateIds: p.dates.map((d) => d.id) });
/** The cancelled state's figures: the confirm's, with the dates the API says it cancelled (`dates`, else those listed). */
export const restBefore = (p: RestPreview, dates?: number): Before => ({
  sold: p.tickets, tickets: p.tickets, backPaise: p.backPaise, dates: dates ?? p.dates.length, listed: p.dates.length,
});

/** Add dates' answer: "Added 3 dates, Sun 7 Mar to Sun 21 Mar." */
export function addedLine(rows: readonly { startsAt: string | null }[]) {
  const days = rows.flatMap((r) => (r.startsAt ? [indiaDay(r.startsAt)] : []));
  if (!days.length) return `Added ${datesWord(rows.length)}.`;
  return `Added ${datesWord(rows.length)}, ${days.length === 1 ? days[0] : `${days[0]} to ${days.at(-1)}`}.`;
}
