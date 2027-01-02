import { z } from "zod";
import { categories, type CategorySlug } from "./categories.ts";
import { CityName } from "./roles.ts";
import { SERIES_AHEAD } from "./series.ts";
import type { TeamSize } from "./bookings.ts";
import type { LoveTag } from "./interests.ts";
import { type EventFees, RefundCutoff } from "./money.ts";
import type { EventPerson, PublicFestItem } from "./people.ts";
import { EditQuestions, type Question, TeamQuestion } from "./questions.ts";
import type { ReportReason } from "./reports.ts";
import { Line, Text } from "./text.ts";

// Events and their ticket types (Orbit flows: Hosts, Discover): what a draft holds and what Admins edit.

export const EVENT_STATUSES = ["draft", "published", "cancelled"] as const;
export const EventStatus = z.enum(EVENT_STATUSES);
export type EventStatus = z.infer<typeof EventStatus>;

// Public in discover and search, or reachable only by its link (Discover decision 10). A private host's events are all link-only.
export const EventVisibility = z.enum(["public", "link"]);
export type EventVisibility = z.infer<typeof EventVisibility>;

// The event's link, global across hosts: heyorbit.in/event/<slug>. Same rule as a host's, with room for a long title.
export const EventSlug = z
  .string()
  .min(3)
  .max(110)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens, with no hyphen at either end");
export type EventSlug = z.infer<typeof EventSlug>;

// Built from categories.ts so the list changes in one place; the database keeps no list of its own.
export const EventCategory = z.enum(categories.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]]);
export type EventCategory = z.infer<typeof EventCategory>;

// An IANA name this runtime knows ("Asia/Kolkata"); India time unless the host changes it (Hosts flow, When).
export const TimeZone = z
  .string()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Pick a time zone from the list");
export type TimeZone = z.infer<typeof TimeZone>;

// An instant with its offset, in years a plan could mean (Postgres refuses year 0 and the far end).
export const When = z.iso
  .datetime({ offset: true })
  .refine((s) => {
    const y = new Date(Date.parse(s)).getUTCFullYear();
    return y >= 2000 && y <= 2100;
  }, "Pick a date between 2000 and 2100");

// Where it happens. Orbit is India-only and `city` comes from the Indian city list, so coordinates must fall inside
// India's bounding box; this catches swapped or zeroed values, not every point at sea.
export const Place = z.object({
  venue: Text(1, 120),
  address: Text(1, 300),
  area: Text(1, 80), // the locality cards show: "Jubilee Hills"
  city: CityName,
  // Null when typed by hand with no place search (Event Partner): the event still matches by city name (Discover flow).
  lat: z.number().min(6).max(37.5).nullable().default(null),
  lng: z.number().min(68).max(97.5).nullable().default(null),
  placeId: Text(1, 300).nullable().optional(), // the place search's id; "At [venue]" is offered when it matches a Venue host's place
}).refine((p) => (p.lat === null) === (p.lng === null), { message: "Give both coordinates or neither", path: ["lng"] });
export type Place = z.infer<typeof Place>;

// One line of the day's schedule.
export const AgendaItem = z.object({ at: When, item: Text(1, 200) });
export type AgendaItem = z.infer<typeof AgendaItem>;

export const FaqItem = z.object({ q: Text(1, 200), a: Text(1, 2000) });
export type FaqItem = z.infer<typeof FaqItem>;

// The host's own terms, shown above Orbit's defaults.
const Terms = z.array(Text(1, 500)).max(20);

// ---------- Kind details: what a category's page shows beyond the basics (kind details plan) ----------

/** The kinds of fest a host can pick (outside the docs: the owner's to change). */
export const FEST_TYPES = ["College cultural fest", "College tech fest", "Music festival", "Food festival", "Sports fest", "Community fest", "Festival night"] as const;

// One flat object, every key optional: a category reads only its own keys (DETAIL_KEYS), so one stored for another
// category is kept but never shown. A hackathon's team size is enforced on its team tickets (APP23); nothing enforces judging yet.
export const EventDetails = z
  .object({
    // Comedy, as apps from before APP22 type and read it ("Hindi and English"). `languages` took its place: editors no
    // longer show it, a page shows it only where `languages` is empty.
    language: Text(1, 60),
    seating: Text(1, 120),
    style: Text(1, 120), // jams: what's played
    bring: Text(1, 120),
    onSite: Text(1, 120), // what's there already
    teamMin: z.number().int().min(1).max(10),
    teamMax: z.number().int().min(1).max(10),
    tracks: z.array(z.object({ name: Text(1, 60), brief: Text(1, 200) })).max(8),
    prizes: z.array(z.object({ place: Text(1, 30), prize: Text(1, 120) })).max(10),
    rounds: z.array(z.object({ name: Text(1, 60), when: Text(1, 60) })).max(3),
    criteria: z.array(z.object({ name: Text(1, 60), weight: z.number().int().min(1).max(100) })).max(8),
    festType: z.enum(FEST_TYPES),
    highlights: z.array(Text(1, 120)).max(6),
  })
  .partial()
  .refine((d) => d.teamMin === undefined || d.teamMax === undefined || d.teamMin <= d.teamMax, { message: "The smallest team can't be bigger than the biggest", path: ["teamMax"] })
  .refine((d) => !d.criteria?.length || d.criteria.reduce((n, c) => n + c.weight, 0) === 100, { message: "The weights must add up to 100", path: ["criteria"] });
export type EventDetails = z.infer<typeof EventDetails>;

// Which keys each category shows; a category not listed shows none.
export const DETAIL_KEYS: Partial<Record<CategorySlug, readonly (keyof EventDetails)[]>> = {
  comedy: ["seating"],
  jams: ["style", "bring", "onSite"],
  hackathons: ["teamMin", "teamMax", "tracks", "prizes", "rounds", "criteria"],
  fests: ["festType", "highlights"],
};

/** Only the category's own keys of what's stored. */
export function detailsFor(category: string | null, details: EventDetails): EventDetails {
  const keys = DETAIL_KEYS[category as CategorySlug] ?? [];
  return Object.fromEntries(keys.filter((k) => details[k] !== undefined).map((k) => [k, details[k]]));
}

// ---------- After the show (EVENT26): what a host adds to an event once it has ended ----------

// Which typed parts each category takes; photos and the next date are every category's. Hackathons take neither: their
// winners come from published results (EVENT31), in the same public field.
export type AfterKey = "setlist" | "winners";
export const AFTER_KEYS: Partial<Record<CategorySlug, readonly AfterKey[]>> = {
  jams: ["setlist"],
  events: ["setlist"],
  fests: ["setlist", "winners"],
  gaming: ["winners"],
  sports: ["winners"],
  "run-clubs": ["winners"],
};
export const PHOTOS_MAX = 12; // photos an event shows
export const AFTER_DAYS = 30; // adding and changing closes this long after the end; removing never does
export const Setlist = z.array(Line(1, 120)).max(40); // songs in order, "song, who played it" just typed
export const Winners = z.array(z.object({ place: Line(1, 30), name: Line(1, 60) })).max(10);
// PUT /events/:id/after: only what's sent changes; [] or null empties.
export const EditAfter = z
  .object({ setlist: Setlist, winners: Winners, nextEventId: z.uuid().nullable() })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing");
export type EditAfter = z.infer<typeof EditAfter>;

export type EventPhoto = { id: string; url: string; ratio: "4:3" | "3:4"; tone: string };
export type EventWinner = { place: string; name: string; project?: string; link?: string }; // the last two from EVENT31 only
// The event a page sends people to next. `every`: it's a date of a series ("Every Friday", repeatLabel).
export type NextDate = { id: string; slug: string; title: string; startsAt: string; endsAt: string; timezone: string; minAge: 18 | 21 | null; every: "week" | "month" | null };
// GET /events/:id/after, and what PUT answers: the host's own view. POST /events/:id/photos answers one HostPhoto.
export type HostPhoto = EventPhoto & { state: "shown" | "reported" }; // reported: off the page until Orbit decides
export type EventAfter = {
  photos: HostPhoto[];
  setlist: string[];
  winners: EventWinner[];
  next: NextDate | null; // as the page shows it now
  nextAuto: boolean; // `next` is the series' own next date, which goes before a picked one
  picks: NextDate[]; // what nextEventId may be, soonest first; an Event lead's are public events only
  openUntil: string; // when adding and changing closes
  photosOn: boolean; // false: photos can't be added yet; ones there can still be removed
  takes: readonly AfterKey[];
};
// A photo as staff see it, on a report and on the event; url null once it's removed.
export type StaffPhoto = { id: string; url: string | null; ratio: "4:3" | "3:4"; state: "shown" | "hidden" | "removed"; reasons?: ReportReason[] }; // `reasons`: every open report's on it, each once; on a report's detail only

/** "Name | brief" lines as pairs, split at the first bar; blank lines dropped, a line with no bar has an empty second. */
export const parseLines = (text: string): [string, string][] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const at = l.indexOf("|");
      return at < 0 ? [l, ""] : [l.slice(0, at).trim(), l.slice(at + 1).trim()];
    });
export const formatLines = (rows: [string, string | number][]) => rows.map(([a, b]) => `${a} | ${b}`).join("\n");

// ---------- Language (APP22): what's spoken or sung, on any event; Search filters by it ----------

export const LANGUAGES = [
  { slug: "telugu", label: "Telugu" },
  { slug: "hindi", label: "Hindi" },
  { slug: "english", label: "English" },
  { slug: "urdu", label: "Urdu" },
] as const;
/** Music only, say: on its own, never beside a language. Not a filter. */
export const NO_WORDS = { slug: "none", label: "No words" } as const;
export type LanguageSlug = (typeof LANGUAGES)[number]["slug"];
export type EventLanguage = LanguageSlug | "none";
export const Language = z.enum(LANGUAGES.map((l) => l.slug) as [LanguageSlug, ...LanguageSlug[]]);
/** One or more, each once and in Orbit's order, or No words alone; [] when the host hasn't said. */
export const EventLanguages = z
  .array(z.enum(["none", ...LANGUAGES.map((l) => l.slug)]))
  .max(LANGUAGES.length)
  .refine((l) => !l.includes("none") || l.length === 1, "No words goes on its own")
  .transform((l) => sortLanguages(l));
const sortLanguages = (l: readonly EventLanguage[]): EventLanguage[] => [...LANGUAGES.map((x) => x.slug), "none" as const].filter((s) => l.includes(s));
/** The list after a tap on one in an editor: No words clears the rest, and a language clears No words. */
export const toggleLanguage = (l: readonly EventLanguage[], tapped: EventLanguage): EventLanguage[] =>
  l.includes(tapped) ? l.filter((x) => x !== tapped) : tapped === "none" ? ["none"] : sortLanguages([...l.filter((x) => x !== "none"), tapped]);
/** "Telugu", "Telugu and English", "Telugu, Hindi and English", "No words"; "" for none said. */
export function languagesLine(l: readonly EventLanguage[] | undefined): string {
  if (l?.includes("none")) return NO_WORDS.label;
  const names = LANGUAGES.filter((x) => l?.includes(x.slug)).map((x) => x.label as string);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");
}
/** The languages a typed line names: `details.language` from an app from before APP22. */
export const readLanguages = (text: string): EventLanguage[] => LANGUAGES.filter((x) => new RegExp(`\\b${x.label}\\b`, "i").test(text)).map((x) => x.slug);

// Any category: shown on the page, and checked at booking (APP17).
export const MinAge = z.union([z.literal(18), z.literal(21)]);
const kindFields = {
  details: EventDetails,
  inRoom: z.boolean(), // meetups only: checked-in guests can meet in the app
  minAge: MinAge.nullable(),
  languages: EventLanguages,
};

// PATCH /galaxy/events/:id/details: staff set the same three, any time.
export const EditEventDetails = z
  .object(kindFields)
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing");
export type EditEventDetails = z.infer<typeof EditEventDetails>;

const endsAfterStart = (b: { startsAt?: string | null; endsAt?: string | null }) => !b.startsAt || !b.endsAt || Date.parse(b.endsAt) > Date.parse(b.startsAt);

// POST /hosts/:id/events: a draft starts from its name (Hosts flow) and, optionally, its category.
export const NewEvent = z.object({ title: Text(1, 120), category: EventCategory.optional() });
export type NewEvent = z.infer<typeof NewEvent>;
// POST /events/:id/copy takes no body and answers a TeamEvent: a new draft with the page, tickets and acts, and no date.

// PATCH /events/:id: Admins change any of these. Drafts save from their name on, so nothing else is required here;
// what publishing needs is checked at publish (H5.3). Null takes a draft's category or date back to "not yet".
export const EditEvent = z
  .object({
    title: Text(1, 120),
    slug: EventSlug, // changes only when the host edits it; the old link redirects
    category: EventCategory.nullable(),
    startsAt: When.nullable(),
    endsAt: When.nullable(),
    timezone: TimeZone,
    place: Place.nullable(),
    online: z.boolean(), // with a place it shows "Also online"; without one, "Online"
    // Private: shown only to people with a ticket. z.url passes a NUL through, which Postgres would refuse.
    onlineLink: z
      .url({ protocol: /^https$/ })
      .max(500)
      .refine((s) => !s.includes("\u0000"), "Remove the NUL character")
      .nullable(),
    visibility: EventVisibility,
    about: Text(1, 5000).nullable(), // plain text
    agenda: z.array(AgendaItem).max(30),
    faq: z.array(FaqItem).max(20),
    terms: Terms,
    // "What it's like" on the event's page, after its category (orbit-pm X13): a few short tags, trimmed, each once.
    vibes: z
      .array(Text(1, 24))
      .max(6)
      .transform((v) => v.filter((t, i) => v.findIndex((u) => u.toLowerCase() === t.toLowerCase()) === i)),
    refundCutoffHours: RefundCutoff, // EVENT21: an Admin's, until someone pays; not in kindFields, so staff never set it
    questions: EditQuestions, // EVENT18: asked at booking
    ...kindFields, // a host can't change inRoom once it has started (api/src/events/rules.ts)
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing")
  .refine(endsAfterStart, { message: "The event must end after it starts", path: ["endsAt"] });
export type EditEvent = z.infer<typeof EditEvent>;
// PATCH /events/:id/rest (EVENT16): this date and every later one of its series take the edit; a new start or end moves
// each by as much as this date's. Each date keeps its own link.
export const EditRest = EditEvent.refine((b) => b.slug === undefined, { message: "Each date keeps its own link", path: ["slug"] });

// ---------- Series (EVENT16, plan F42 B14): a draft repeats weekly or monthly; each date is its own event ----------

// PUT /events/:id/repeat: until a date, or for 2 to 52 dates; exactly one of them. `until` is kept as the end of its
// India day (23:59:59.999 IST), so any instant on the chosen day, midnight included, keeps a date starting that day.
export const Repeat = z
  .object({ every: z.enum(["week", "month"]), until: When.optional(), count: z.number().int().min(2).max(52).optional() })
  .refine((r) => (r.until === undefined) !== (r.count === undefined), "Pick an end date or a number of dates");
export type Repeat = z.infer<typeof Repeat>;
// The series a date is on, and which date it is (0 the first).
export const Series = z.object({
  id: z.uuid(), every: z.enum(["week", "month"]), until: z.string().nullable(), count: z.number().nullable(), index: z.number(),
});
export type Series = z.infer<typeof Series>;

// ---------- What the API answers (plain types, like PublicHost: the input validators above aren't reused) ----------

const Iso = z.string(); // an ISO instant, as Date.toISOString writes it

// ---------- An event at an Orbit venue (plan NB31, B51): the host asks a Venue host to hold the event's hours ----------

// A unit is one of a station type's count ("Pitch 2" of "5-a-side football", 2 pitches): `<stationId>:<n>`, n from 1.
// Stations are booked by count, never a named one, so two units of one type hold two of it; the names are labels.
export const UnitId = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9]\d{0,2}$/i);
// The units of a venue's stations, in order: "Pitch 1", "Pitch 2" for a type of 2, the type's own name for a type of 1.
export const venueUnits = (s: { id: string; name: string; unit: string; count: number }) =>
  Array.from({ length: s.count }, (_, i) => ({
    id: `${s.id}:${i + 1}`,
    name: s.count === 1 ? s.name : `${s.unit.charAt(0).toUpperCase()}${s.unit.slice(1)} ${i + 1}`,
  }));
// - asked: waiting for the venue; held: the venue said yes and its units are blocked for the hours; declined: it said no,
//   or let a hold go after all (release);
// - withdrawn: the host took it back; ended: the event's day, hours or place changed, or it was cancelled (ask again).
export const VENUE_ASK_STATUSES = ["asked", "held", "declined", "withdrawn", "ended"] as const;
export const VenueAskStatus = z.enum(VENUE_ASK_STATUSES);
export type VenueAskStatus = z.infer<typeof VenueAskStatus>;
// PUT /events/:id/venue-ask: the hours are the event's own; the place is filled from the venue.
export const AskVenue = z.object({ venueHostId: z.uuid(), unitIds: z.array(UnitId).min(1).max(50), note: Text(1, 300).optional() });
export type AskVenue = z.infer<typeof AskVenue>;
// POST /venues/:hostId/events/:askId/decline
export const DeclineAsk = z.object({ reason: Text(1, 300).optional() });
export type DeclineAsk = z.infer<typeof DeclineAsk>;
// The host's latest ask for the event, on TeamEvent. A decline's reason goes in its notice only.
export const VenueAsk = z.object({
  id: z.uuid(),
  venueHostId: z.uuid(),
  venueName: z.string(),
  address: z.string(), // the venue's, as the event's place takes it
  units: z.array(z.object({ id: z.string(), name: z.string() })),
  startsAt: z.string(),
  endsAt: z.string(),
  note: z.string().nullable(),
  status: VenueAskStatus,
  askedAt: z.string(),
  answeredAt: z.string().nullable(),
});
export type VenueAsk = z.infer<typeof VenueAsk>;
// GET /venues/:hostId/events: the venue's open asks and the events it holds, newest first.
export type VenueEventAsk = Omit<VenueAsk, "venueHostId" | "venueName" | "address"> & {
  event: { id: string; title: string; status: EventStatus; hostId: string; hostName: string };
};

// What the host's team reads, and what creating and editing return.
export const TeamEvent = z.object({
  id: z.uuid(),
  hostId: z.uuid(),
  slug: z.string(),
  status: EventStatus,
  visibility: EventVisibility,
  title: z.string(),
  category: z.string().nullable(),
  startsAt: Iso.nullable(),
  endsAt: Iso.nullable(),
  movedFrom: Iso.nullable().default(null), // EVENT17: where the 2-hour count starts: the start before a run of small moves, or the new start once a refund opened; not the previous date. Defaulted, as older APIs don't send it.
  timezone: z.string(),
  place: z
    .object({
      venue: z.string(),
      address: z.string(),
      area: z.string(),
      city: z.string(),
      lat: z.number().nullable(),
      lng: z.number().nullable(),
      placeId: z.string().nullable(),
    })
    .nullable(),
  online: z.boolean(),
  onlineLink: z.string().nullable(),
  about: z.string().nullable(),
  agenda: z.array(z.object({ at: Iso, item: z.string() })),
  faq: z.array(z.object({ q: z.string(), a: z.string() })),
  terms: z.array(z.string()),
  vibes: z.array(z.string()),
  details: EventDetails, // as stored, every key: the team's editor shows the category's own
  inRoom: z.boolean(),
  minAge: MinAge.nullable(),
  languages: EventLanguages.default([]), // defaulted, as older APIs don't send it
  refundCutoffHours: RefundCutoff.optional(), // EVENT21; optional, as older APIs don't send it (REFUND_CUTOFF_DEFAULT then)
  refundCutoffLocked: z.boolean().optional(), // someone has paid or is paying, so it can't change; on one event's own read and writes only
  questions: z.array(TeamQuestion).optional(), // EVENT18; absent while hosts can't set them (and from older APIs): hide the control
  coupons: z.boolean().optional(), // EVENT19: true while hosts can make coupons (GET /events/:id/coupons); absent otherwise, and from older APIs: hide the control
  poster: z.string().nullable(), // the 3:4 link
  wide: z.string().nullable(), // the optional 4:3 link
  wideEdge: z.string().nullable(), // the 4:3's top row, #rrggbb
  tone: z.string().nullable(), // the shown image's dominant colour: the 4:3's, else the poster's
  publishedAt: Iso.nullable(),
  cancelledAt: Iso.nullable(),
  cancelReason: z.string().nullable(),
  saved: z.number().nullable(), // how many saved it, from 10 up, else null (Saved doc, P9.3); set on the team's own read only
  venueAsk: VenueAsk.nullable().default(null), // the latest ask to an Orbit venue (B51); defaulted, as older APIs don't send it
  venueWaits: z.boolean().optional(), // API25: a draft at the Orbit venue it asked, which isn't holding its hours (or a copy that hasn't asked): PUBLISH_MISSING's "venue"; older APIs don't send it
  series: Series.nullable().default(null), // EVENT16; defaulted, as older APIs don't send it
  createdAt: Iso,
  updatedAt: Iso,
});
export type TeamEvent = z.infer<typeof TeamEvent>;

// What a draft still lacks at publish, one row each in Console with a fix button (H5.3).
// "venue": the event is at an Orbit venue it asked, and the venue hasn't said yes (B51).
export const PUBLISH_MISSING = ["poster", "when", "where", "category", "tickets", "venue"] as const;
export type PublishMissing = (typeof PUBLISH_MISSING)[number];

// One row in a host's list.
export const EventRow = z.object({
  id: z.uuid(),
  slug: z.string(),
  status: EventStatus,
  visibility: EventVisibility,
  title: z.string(),
  category: z.string().nullable(),
  startsAt: Iso.nullable(),
  endsAt: Iso.nullable(),
  timezone: z.string(),
  area: z.string().nullable(),
  city: z.string().nullable(),
  online: z.boolean(),
  sold: z.number(), // confirmed tickets (each booking's quantity)
  checkedIn: z.number(), // of those, admitted at the door
  capacity: z.number().nullable(), // the ticket types' quantities summed; null with none, or any without a limit
  refundsOpen: z.number(), // refund asks nobody has answered yet, the host's to answer or Orbit's (B9)
  soldDays: z.array(z.number()).default([]), // confirmed tickets on each of the last 10 India days, oldest first, today last (API23)
  picture: z.string().nullable(), // the 4:3, else the poster (WEB16)
  venue: z.string().nullable(), // the place's name
  publishedAt: Iso.nullable(),
  updatedAt: Iso,
  pricePaise: z.number().nullable(), // the cheapest ticket type's, as EventCard's; null with none
  salesStartAt: Iso.nullable(), // the earliest type's sales start, only when every type has one
  salesEndAt: Iso.nullable(), // the latest type's sales end, only when every type has one
  missing: z.array(z.enum(PUBLISH_MISSING)), // what Publish would refuse a draft for; [] on anything else
  series: Series.nullable().default(null), // EVENT16: "Every Friday" (repeatLabel); defaulted, as older APIs don't send it
});
export type EventRow = z.infer<typeof EventRow>;

// GET /events/:id/stats, for the host's Admins. Days are India days ("YYYY-MM-DD"). `days`: tickets sold a day (confirmed
// bookings, by the day booked) from when sales opened (published, or the first booking if earlier) to today, or to the
// end once it has ended. `types`: every ticket type in order, with its confirmed tickets. `paid`: what a cancel would
// send back now, over the payments still paid: the tickets, and the money back (backPaise) split into the prices and the
// fees paid on top, each net of any partial refund (which comes off the price first), so pricesPaise + buyerFeesPaise =
// backPaise.
// B50, what the cancel would do to the host's money, as the cancel then records it: `earningsPaise` the event's earnings
// now; `chargePaise` Orbit's buyer fee and commission on what goes back, which the host bears (as it bears it on the
// change refunds after a moved date or place, EVENT17, already in the event's charge); `earningsAfterPaise`
// its earnings after: earningsPaise − backPaise, as every paise sent back comes off them. Optional: APIs before B50
// send none of them.
// `moments` (WEB46): what may explain a jump in `days`, oldest first: an announcement sent (never its words), and a ticket
// type whose set sales end has passed. Optional: older APIs don't send it.
export type SalesMoment = { at: string; kind: "update" } | { at: string; kind: "ended"; name: string };
export type EventStats = {
  days: { day: string; tickets: number }[];
  moments?: SalesMoment[];
  types: { id: string; name: string; sold: number; quantity: number | null }[];
  paid: {
    tickets: number; pricesPaise: number; buyerFeesPaise: number; backPaise: number;
    earningsPaise?: number; chargePaise?: number; earningsAfterPaise?: number;
  };
  waitlist?: { people: number; tickets: number }; // NB26: who's waiting and for how many in all; optional: APIs before it don't send it
  // API35: of the `of` accounts checked in, how many loved it, and how many of those picked each of LOVE_TAGS (all sent,
  // 0 included; one person can pick several). Totals only, never who. Null until its door closes (3 hours after the end) and 10 love it, and
  // on a cancelled event; optional: older APIs
  // don't send it.
  loved?: { people: number; of: number; tags: Record<LoveTag, number> } | null;
};

// GET /hosts/:id/events: drafts, upcoming and past.
export const HostEvents = z.object({ drafts: z.array(EventRow), upcoming: z.array(EventRow), past: z.array(EventRow) });
export type HostEvents = z.infer<typeof HostEvents>;

const salesOpenBeforeClose = (b: { salesStartAt?: string | null; salesEndAt?: string | null }) =>
  !b.salesStartAt || !b.salesEndAt || Date.parse(b.salesEndAt) > Date.parse(b.salesStartAt);
const salesWindow = { message: "Sales must end after they start", path: ["salesEndAt"] };

// A kind of ticket. Amounts are whole paise: 0 is free, otherwise at least Rs 1 (Razorpay's minimum). The Rs 10 lakh
// ceiling is a sanity bound (a group ticket can pass Rs 1 lakh), not a product rule.
export const TicketTypeFields = z.object({
  name: Text(1, 60),
  pricePaise: z
    .number()
    .int()
    .min(0)
    .max(100_000_000)
    .refine((p) => p === 0 || p >= 100, "Paid tickets start at Rs 1"),
  quantity: z.number().int().min(1).max(100_000).nullable(), // null: no limit
  salesStartAt: When.nullable(),
  salesEndAt: When.nullable(),
  note: Text(1, 200).nullable(), // "One ticket covers four people"
  perPersonLimit: z.number().int().min(1).max(10), // most one person can book in a go (Booking flow, never over 10)
  team: z.boolean(), // a team ticket (APP23): on a hackathon, one booking is one team, sized by its details; elsewhere it does nothing
});
export type TicketTypeFields = z.infer<typeof TicketTypeFields>;

// Adding a ticket type: only a name and a price are needed; the rest left out means null (10 for the limit). Defaults live here, not on
// TicketTypeFields, so a partial edit doesn't fill in what it never mentioned.
export const NewTicketType = TicketTypeFields.extend({
  quantity: TicketTypeFields.shape.quantity.default(null),
  salesStartAt: TicketTypeFields.shape.salesStartAt.default(null),
  salesEndAt: TicketTypeFields.shape.salesEndAt.default(null),
  note: TicketTypeFields.shape.note.default(null),
  perPersonLimit: TicketTypeFields.shape.perPersonLimit.default(10),
  team: TicketTypeFields.shape.team.default(false),
}).refine(salesOpenBeforeClose, salesWindow);
export type NewTicketType = z.infer<typeof NewTicketType>;

export const EditTicketType = TicketTypeFields.partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing")
  .refine(salesOpenBeforeClose, salesWindow);
export type EditTicketType = z.infer<typeof EditTicketType>;

// A ticket type as the team reads it (H5.4).
export const TicketType = z.object({
  id: z.uuid(),
  name: z.string(),
  pricePaise: z.number(),
  quantity: z.number().nullable(),
  salesStartAt: Iso.nullable(),
  salesEndAt: Iso.nullable(),
  note: z.string().nullable(),
  perPersonLimit: z.number(),
  team: z.boolean().default(false), // defaulted, as older APIs don't send it
  sortOrder: z.number(),
});
export type TicketType = z.infer<typeof TicketType>;

// POST /events/:id/cancel: the reason every ticket holder gets.
// API27: `backPaise` and `chargePaise`, what the host was shown (EventStats paid). Sent, the cancel answers 409 "changed"
// with both as they are now when either differs; left out, it cancels as before (apps from before API27).
export const CancelEvent = z.object({ reason: Text(1, 500), backPaise: z.number().int().min(0).optional(), chargePaise: z.number().int().min(0).optional() });
export type CancelEvent = z.infer<typeof CancelEvent>;
// POST /events/:id/cancel-rest. API30: `dateIds`, the ids of the preview's dates. Sent, a date added or gone since answers
// 409 "changed" as the totals do; left out, as before (apps from before API30).
export const CancelRest = CancelEvent.extend({ dateIds: z.array(z.uuid()).min(1).max(SERIES_AHEAD).optional() });
export type CancelRest = z.infer<typeof CancelRest>;
// EVENT16: Cancel the rest's preview, GET /events/:id/rest: this date and every later one POST /events/:id/cancel-rest
// would cancel, each with what goes back and the charge as EventStats paid shows them, and the totals and dates that
// cancel checks (API27, API30).
export type RestDate = { id: string; startsAt: string | null; tickets: number; backPaise: number; chargePaise: number };
export type RestPreview = { dates: RestDate[]; tickets: number; backPaise: number; chargePaise: number };

// ---------- Galaxy: every host's events (staff with Hosts) ----------

// GET /galaxy/events?status=&host=&page=: newest first.
export type StaffEventRow = {
  id: string; slug: string; title: string; status: EventStatus; startsAt: string | null; city: string | null; createdAt: string;
  host: { id: string; name: string };
  sold: number; // confirmed tickets
};
export type StaffEvents = { events: StaffEventRow[]; total: number; page: number; pageSize: number };
// GET /galaxy/events/:id: the event as its team reads it, its host, each ticket type with its confirmed seats, and how
// many bookings it has ever had (Unpublish needs none).
export type StaffEvent = {
  event: Omit<TeamEvent, "onlineLink">; host: { id: string; name: string; slug: string };
  tickets: (TicketType & { sold: number })[]; bookings: number;
  questions?: Question[]; // EVENT18: what the host asks at booking, never the answers; optional, as older APIs don't send it
  // EVENT26: what the host added after it ended, so staff can remove it with no report; optional, as older APIs don't send them.
  photos?: StaffPhoto[]; winners?: EventWinner[];
};

// PUT /events/:id/poster and /wide: the saved link and the colour of the image the page shows.
export type PosterSaved = { poster: string; tone: string };
export type WideSaved = { wide: string; wideEdge: string; tone: string };

// ---------- The public read (Discover flow) ----------

export type HostCard = { id: string; slug: string; name: string; kind: string; city: string | null; verified: boolean; logo: string | null };
export type TierCard = {
  id: string; name: string; pricePaise: number; quantity: number | null; left: number | null;
  salesStartAt: string | null; salesEndAt: string | null; note: string | null; perPersonLimit: number;
  // APP23: a hackathon's team ticket, and how many a team books (NewBooking.teamName); `left` is 0 once it can't hold the
  // smallest team. Absent on any other ticket, and from older APIs.
  team?: TeamSize;
};
export type EventCard = {
  id: string; slug: string; title: string; category: string | null; startsAt: string; endsAt: string; timezone: string;
  publishedAt: string | null; status: "published" | "cancelled"; visibility: EventVisibility;
  place: { venue: string; address: string; area: string; city: string; lat: number | null; lng: number | null } | null;
  online: boolean; poster: string | null; wide: string | null; wideEdge: string | null; tone: string | null;
  pricePaise: number | null; // the lowest tier price; null with no tiers
  tiers: TierCard[]; host: HostCard; distanceKm: number | null; // only when a point was given
  inRoom: boolean; // a meetup whose checked-in guests can meet in the app; false on any other category
  // EVENT16: Discover's "Every Friday" tag; optional, as older APIs don't send it. `id`: the same on all its dates, so a list
  // that holds every one (GET /public/people/:id) can show it once; older APIs don't send that either.
  series?: { every: "week" | "month"; id?: string } | null;
  languages?: EventLanguage[]; // APP22; optional, as older APIs don't send it
  minAge?: 18 | 21 | null; // APP17: the age tag, and `hiddenFrom` (user.ts); optional, as older APIs send it on the full read only
  refundCutoffHours?: RefundCutoff; // EVENT21; optional, as older APIs don't send it (REFUND_CUTOFF_DEFAULT then)
  // NB26: true exactly while it's sold out and its waitlist can be joined, on the public reads only; absent otherwise.
  // statusEvent() doesn't read it: a surface passes it to eventStatus() once it can join.
  waitlist?: boolean;
};
// GET /public/discover: what's coming up, soonest first, near the place and the rest. `cities`: how many of those events each
// city has, all of them and not only the ones sent, under the city's name; none for a city with nothing on. `areas`: every
// area with an event or a place to play, and its city, or cities where two share the name ("MG Road"). Older APIs send neither.
export type Discover = { near: EventCard[]; elsewhere: EventCard[]; cities?: Record<string, number>; areas?: Record<string, string[]> };
// GET /public/big (top 4): `taken` is confirmed seats across every tier.
export type BigEvent = EventCard & { taken: number };
// GET /public/loved: the web Home's Most loved this month, hosts and people together, most loved first; empty hides it.
// A person's `line` is their headline (no photo; the web draws a monogram, links /p/<id>); a host's is its kind's label (/h/<slug>).
// `next`: its soonest event on or coming up (a host's own or one it's an act on; a person's one they're on), any date of
// a series; null with nothing on or coming up. Optional: older APIs don't send it.
export type LovedItem =
  | { kind: "person"; id: string; name: string; line: string; loves: number; next?: EventCard | null }
  | { kind: "host"; id: string; slug: string; name: string; line: string; logo: string | null; loves: number; next?: EventCard | null };
export type Loved = { items: LovedItem[] };
// GET /public/kinds: how many events of each kind are on in the next 7 days, near a place when one is given (Account ›
// Interests, APP40). A kind with none is left out.
export type KindCounts = { counts: Partial<Record<CategorySlug, number>> };
// `interested`: how many people tapped I'm interested (deleted and suspended accounts left out); `vibes`: its tags;
// `people`: who's on it, in order; `festItems`: what's inside a fest, empty for any other category (orbit-pm X14);
// `details`: its category's keys only; `teams`: a hackathon's teams, null on any other category.
// `feePlan` and `feeIncluded`: its host's fee plan (EventFees, W32), on this read only, never on the lists.
export type PublicEvent = EventCard & EventFees & {
  about: string | null; agenda: { at: string; item: string }[]; faq: { q: string; a: string }[]; terms: string[];
  vibes: string[]; interested: number; people: EventPerson[]; festItems: PublicFestItem[];
  acts: HostCard[]; // in order, only hosts that are public and live
  details: EventDetails; minAge: 18 | 21 | null; teams: number | null;
  askNames?: boolean; // APP18: a fest whose bookings for several name everyone (NewBooking.names); absent or false, never ask
  questions?: Omit<Question, "off">[]; // EVENT18: the ones asked now (questionsFor a ticket type); absent from older APIs
  coupons?: true; // EVENT19: a coupon works on it now, so show the code field; absent otherwise. Never which, or how many
  // EVENT26: only once it has ended, and only what isn't empty.
  photos?: EventPhoto[]; setlist?: string[]; winners?: EventWinner[]; next?: NextDate;
  // Its series' next three public dates still to start, soonest first. On this read only, while this date hasn't ended. Optional:
  // absent with none, and older APIs don't send it.
  dates?: EventCard[];
};

// ---------- Search's When chips (Discover decisions 7 and 8), shared by the app and the API ----------

export const WHEN = [
  { id: "today", label: "Today", phrase: "today" },
  { id: "weekend", label: "This weekend", phrase: "this weekend" },
  { id: "week", label: "Next 7 days", phrase: "in the next 7 days" },
] as const;
// Not `When`: that name is the instant above.
export type WhenChip = (typeof WHEN)[number]["id"];

export const MAX_QUERY = 100;
/** What one search returns at most: events, then hosts and people (only for words). The web counts "50+ events" at the cap.
 * /public/search also sends `total`: how many events match, past the cap (absent from older APIs). */
export const SEARCH_EVENTS = 50;
export const SEARCH_HOSTS = 20;
export const SEARCH_PEOPLE = 20;
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000; // India has one zone and no daylight saving

// [from, to) for a When chip. "This weekend" is Saturday and Sunday; on either day, what's left of it.
export function span(when: WhenChip, now: number): [number, number] {
  const today = Math.floor((now + IST) / DAY) * DAY - IST; // midnight in India
  if (when === "today") return [now, today + DAY];
  if (when === "week") return [now, now + 7 * DAY];
  const weekday = new Date(now + IST).getUTCDay(); // 0 Sunday … 6 Saturday
  if (weekday === 0) return [now, today + DAY];
  if (weekday === 6) return [now, today + 2 * DAY];
  return [today + (6 - weekday) * DAY, today + (8 - weekday) * DAY];
}

/** [from, to) for one India day ("2027-01-02"): what's left of it, so from >= to once it has gone by. Null for anything
 * that isn't a real date written that way, so the API and the web refuse the same ones. */
export function dayWindow(day: string, now: number): [number, number] | null {
  // The shape first: a six-digit year ("+010000-01") is ten characters too, and would pass what follows.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = Date.parse(`${day}T00:00:00Z`);
  // Written back and compared: Date.parse takes 30 February as 2 March.
  if (Number.isNaN(date) || new Date(date).toISOString().slice(0, 10) !== day) return null;
  return [Math.max(now, date - IST), date - IST + DAY];
}
