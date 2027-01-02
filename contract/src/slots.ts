import { z } from "zod";
import { Scan } from "./checkin.ts";
import { type HostCard, When } from "./events.ts";
import { Text } from "./text.ts";

// Play (Orbit flows: Play): a Venue's address and weekly hours, its stations and the claims on them, as the API sends
// them to Station's counter. Instants are ISO text with an offset; money is whole paise.

// First and last hour in India time; a last hour past 24 runs into the next morning (26 is 2 AM). The same check as
// Station's hoursOk.
export const Hours = z
  .tuple([z.number().int(), z.number().int()])
  .refine(([o, c]) => o >= 0 && o <= 23 && c > o && c - o <= 24 && c <= 30, "Hours must open before they close, within a day, by 6 AM.");
export type Hours = z.infer<typeof Hours>;

// Seven days, Sunday first; null is a closed day.
export const Week = z
  .array(Hours.nullable())
  .length(7)
  .refine((w) => w.every((h, i) => !h || !w[(i + 1) % 7] || h[1] - 24 <= w[(i + 1) % 7]![0]), "A day's late close runs into the next day's opening.");
export type Week = z.infer<typeof Week>;

// PUT /venues/:hostId. Landline numbers are fine: the desk's phone is often one.
export const VenueSetup = z.object({
  address: Text(1, 300),
  area: Text(1, 80),
  lat: z.number().min(6).max(37.5),
  lng: z.number().min(68).max(97.5),
  placeId: Text(1, 300).nullable().optional(),
  deskPhone: z.string().regex(/^\+?\d[\d\s-]{5,19}$/),
  week: Week,
  cutoffMinutes: z.number().int().min(0).max(1440).default(120), // up to how long before a start a player can cancel for the price back (Play 12)
  logsWalkIns: z.boolean().default(false),
});
export type VenueSetup = z.infer<typeof VenueSetup>;

// One cheaper window: from and to are hours (India time), on weekdays only or every day.
export const OffPeak = z
  .object({ from: z.number().int().min(0).max(23), to: z.number().int().min(1).max(24), weekdays: z.boolean(), pricePaise: z.number().int().positive() })
  .refine((o) => o.from < o.to, "Off-peak must end after it starts.");
export type OffPeak = z.infer<typeof OffPeak>;

const cheaper = (s: { pricePaise?: number; offPeak?: { pricePaise: number } | null }) =>
  s.pricePaise === undefined || !s.offPeak || s.offPeak.pricePaise < s.pricePaise;
const CHEAPER = "Off-peak is cheaper than the price an hour.";

const StationFields = {
  name: Text(1, 60),
  unit: Text(1, 30), // what one is called: "PC", "pitch"
  count: z.number().int().min(1).max(200),
  // An hour, for one. 0 is a free slot (booked with no payment); otherwise at least ₹1.
  pricePaise: z.union([z.literal(0), z.number().int().min(100).max(10_000_000)]),
  coopPaise: z.number().int().positive().nullable().optional(), // two or three on one (gaming)
  offPeak: OffPeak.nullable().optional(),
  games: Text(0, 300).nullable().optional(),
};
export const StationTile = z.enum(["gaming", "sports"]);
export type StationTile = z.infer<typeof StationTile>;

// POST /venues/:hostId/stations
export const NewStation = z.object({ ...StationFields, tile: StationTile }).refine(cheaper, { message: CHEAPER, path: ["offPeak"] });
export type NewStation = z.infer<typeof NewStation>;
// PATCH: any of them; the route checks off-peak against the stored price when only one side comes.
export const EditStation = z
  .object({ ...z.object(StationFields).partial().shape, archived: z.boolean().optional() })
  .refine(cheaper, { message: CHEAPER, path: ["offPeak"] });
export type EditStation = z.infer<typeof EditStation>;

// A walk-in runs in half hours (the API refuses a half on a station whose step is an hour). Co-op is one station shared
// by two, so its count is 1.
const COOP_ONE = { message: "Co-op is one station.", path: ["coop"] };
const coopOne = (w: { coop?: boolean; count: number }) => !w.coop || w.count === 1;
const walkInHours = z.number().min(0.5).max(14).multipleOf(0.5);
const walkInCount = z.number().int().min(1).max(200);
// `pricePaise`: the amount the sheet showed (older apps omit it); a different one now is refused, so the cash kept is
// what Desk was shown.
export const WalkIn = z
  .object({ stationId: z.uuid(), hours: walkInHours, count: walkInCount, coop: z.boolean().optional(), pricePaise: z.number().int().min(0).optional() })
  .refine(coopOne, COOP_ONE);
export type WalkIn = z.infer<typeof WalkIn>;
// GET /venues/:hostId/walk-ins/price: what the counter takes for that walk-in now, before the tap. As WalkIn, from the
// query string.
export const WalkInPriceQuery = z
  .object({
    stationId: z.uuid(),
    hours: z.coerce.number().pipe(walkInHours),
    count: z.coerce.number().pipe(walkInCount),
    coop: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  })
  .refine(coopOne, COOP_ONE);
// `end`: when the walk-in would run to (short near closing, or for a tap late in a step), as the POST would store it.
export type WalkInPrice = { pricePaise: number; end: string };
export const FreeOne = z.object({ stationId: z.uuid() });
export type FreeOne = z.infer<typeof FreeOne>;
export const NewBlock = z.object({
  stationId: z.uuid(),
  hours: z.number().int().min(1).max(14),
  count: z.number().int().min(1).max(200),
  why: Text(1, 120),
  start: When.optional(), // absent: from the current step
});
export type NewBlock = z.infer<typeof NewBlock>;
export const Admit = z.object({ total: z.number().int().min(0).max(200) });
export type Admit = z.infer<typeof Admit>;
// POST /venues/:hostId/holds: a player's hold on a slot while they pay (any signed-in person). The start is on the
// station's grid; the API checks that and the opening.
export const NewHold = z.object({
  stationId: z.uuid(),
  start: When,
  hours: z.number().int().min(1).max(24),
  count: z.number().int().min(1).max(100),
});
export type NewHold = z.infer<typeof NewHold>;

// What the clients read.
// A 404 on GET /venues/:hostId or its /day or /week: a seat with no venue set up yet, or no seat at all (never on the team, or
// removed). Only the first is "set it up".
export const VENUE_GONE = { noVenue: "noVenue", notFound: "notFound" } as const;
export type VenueGone = (typeof VENUE_GONE)[keyof typeof VENUE_GONE];
const OffPeakRow = z.object({ from: z.number(), to: z.number(), weekdays: z.boolean(), pricePaise: z.number() });
// Desk and Admin: no money anywhere.
export const CounterStation = z.object({
  id: z.string(), name: z.string(), unit: z.string(), tile: StationTile, count: z.number(),
  whole: z.boolean(), step: z.union([z.literal(30), z.literal(60)]), archived: z.boolean(),
  // false: booked at ₹0, a hold confirmed, never paid for (no amount, so Desk still sees no money). Defaulted, as an API
  // from before X7 doesn't send it.
  charges: z.boolean().default(true),
});
export type CounterStation = z.infer<typeof CounterStation>;
export const StationRow = CounterStation.extend({
  pricePaise: z.number(), coopPaise: z.number().nullable(), offPeak: OffPeakRow.nullable(), games: z.string().nullable(),
});
export type StationRow = z.infer<typeof StationRow>;
export const VenueSettings = z.object({
  hostId: z.string(), address: z.string(), area: z.string(), lat: z.number(), lng: z.number(), placeId: z.string().nullable(),
  deskPhone: z.string(), week: Week, cutoffMinutes: z.number(), logsWalkIns: z.boolean(), stations: z.array(StationRow),
});
export type VenueSettings = z.infer<typeof VenueSettings>;

export const CLAIM_KINDS = ["booking", "walkin", "block"] as const;
export const CLAIM_STATUSES = ["held", "paid", "checked_in", "ended", "freed", "refunded", "released"] as const;
export const SlotClaim = z.object({
  id: z.string(), stationId: z.string(), kind: z.enum(CLAIM_KINDS), status: z.enum(CLAIM_STATUSES), count: z.number(),
  start: z.string(), end: z.string(), who: z.string().nullable(), why: z.string().nullable(), admitted: z.number(),
  checkedInAt: z.string().nullable(), checkedInBy: z.string().nullable(), releasedAt: z.string().nullable(),
  event: z.literal(true).optional(), // a block an event the venue said yes to holds (its `why` is the event's title); absent on every other claim
  holdEndsAt: z.string().nullable().default(null), // a held booking's: when it lapses unless paid (or confirmed, when free); defaulted for an API from before X7
});
export type SlotClaim = z.infer<typeof SlotClaim>;
// POST /venues/:hostId/check-in/scan: a slot ticket's QR or typed code at the counter, the text as at an event's door.
// Always 200 with one of these for whoever works the counter. A refusal carries no claim and names nobody.
export const SlotScan = Scan.pick({ text: true });
export type SlotScan = z.infer<typeof SlotScan>;
export const SLOT_SCAN_REFUSALS = ["unknown", "wrongVenue", "refunded", "released", "ended", "early"] as const;
export const SlotScanResult = z.discriminatedUnion("result", [
  z.object({ result: z.literal("in"), claim: SlotClaim }), // one, or a pitch or court booked whole: now in
  z.object({ result: z.literal("ask"), claim: SlotClaim }), // several: ask how many are here, then admit
  z.object({ result: z.literal("already"), claim: SlotClaim }), // everyone on it is in
  // `at`: when it starts (early), was let go (released) or ended (ended).
  z.object({ result: z.enum(SLOT_SCAN_REFUSALS), message: z.string(), at: z.string().optional() }),
]);
export type SlotScanResult = z.infer<typeof SlotScanResult>;
export const VenueDay = z.object({
  opening: z.object({ day: z.string(), opens: z.string(), closes: z.string(), state: z.enum(["before", "open", "after"]) }),
  logsWalkIns: z.boolean(),
  stations: z.array(CounterStation),
  claims: z.array(SlotClaim),
  free: z.record(z.string(), z.array(z.object({ at: z.string(), free: z.number() }))), // every 30 minutes, by station
});
export type VenueDay = z.infer<typeof VenueDay>;
// GET /venues/:hostId/week?from=YYYY-MM-DD: seven openings from that India day (left out: the Monday-first week the
// venue is in now), each with its claims as VenueDay sends them. `today`: the day of the opening now is in, which past
// midnight can be yesterday's. No price anywhere: Desk reads it.
export const VenueWeek = z.object({
  today: z.string(),
  stations: z.array(CounterStation),
  days: z.array(z.object({ opening: VenueDay.shape.opening, claims: z.array(SlotClaim) })).length(7),
});
export type VenueWeek = z.infer<typeof VenueWeek>;
// GET /venues/:hostId/busy, Admin only: the 28 openings before today's, by when people played (bookings and walk-ins), not
// when they booked. `minutes`: Monday first, then the India clock hour (0-23), the minutes played on every station it rents out now, added up
// over the 4 weeks (so / 240 is how many were in use on average); past midnight stays on the weekday the venue opened. All zeros until the venue is 4 weeks old. `claims`: how many were counted, so the app can say it's too few to read.
export const VenueBusy = z.object({
  minutes: z.array(z.array(z.number().int().nonnegative()).length(24)).length(7),
  claims: z.number().int().nonnegative(),
});
export type VenueBusy = z.infer<typeof VenueBusy>;
// A booking, or a published event's hold (`who` is then its title), standing in the way of a setup change (the 409's `bookings`).
export const InTheWay = z.object({ id: z.string(), stationId: z.string(), who: z.string().nullable(), count: z.number(), start: z.string(), end: z.string() });
export type InTheWay = z.infer<typeof InTheWay>;
// A hold, made: it lapses at holdEndsAt unless paid. Once confirmed (status "paid") it carries its ticket: qr and code,
// as an event booking's, and holdEndsAt is null.
export const SlotHold = z.object({
  id: z.string(), stationId: z.string(), start: z.string(), end: z.string(), count: z.number(), holdEndsAt: z.string().nullable(),
  status: z.enum(CLAIM_STATUSES), qr: z.string().nullable(), code: z.string().nullable(),
});
export type SlotHold = z.infer<typeof SlotHold>;
// GET /venues/:hostId/holds/:claimId: a player's own hold or booking, whatever became of it, with its price, its money
// and whether they can still cancel.
export const MySlot = SlotHold.extend({
  now: z.string(), // the API's clock: a countdown is holdEndsAt - now, never the device's time
  letGo: z.boolean(), // still "held", but released, by them or by staff
  noShow: z.boolean(), // released by the venue as they didn't check in; a free slot its player cancelled is "released" too, with this false
  station: z.object({ name: z.string(), unit: z.string(), whole: z.boolean() }),
  totalPaise: z.number(), // the slot's price now, before any fee; 0 is free. Once booked read `paid` instead: null there means it was free
  order: z.object({ orderId: z.string(), amountPaise: z.number() }).nullable(), // the newest payment order made on it, whatever became of it
  // The payment that booked it, else the newest one taken that didn't and went back: in all, the booking fee in it, what
  // cancelling now would give back (0 when it can't be cancelled) and what was asked back already, by a cancel or by
  // staff (it may still be on its way: MyPayment.refundedPaise is what Razorpay has sent). Null: no money has landed yet.
  paid: z.object({ amountPaise: z.number(), feePaise: z.number(), backPaise: z.number(), askedBackPaise: z.number() }).nullable(),
  // Cancelling works before this instant, not at it; null when it can't be cancelled. On a live hold, as it would be
  // once booked.
  cancelUntil: z.string().nullable(),
});
export type MySlot = z.infer<typeof MySlot>;

// GET /me/slots (their bookings still to end, soonest first) and GET /me/slots/:id (any they ever booked): a slot as its
// player reads it, in the app's ticket. `qr` and `code` are null unless it's paid or checked in.
export type SlotTicket = {
  id: string;
  venue: HostCard;
  area: string; address: string; lat: number; lng: number;
  station: { name: string; unit: string; whole: boolean }; // whole: a pitch or court, booked as one
  start: string; end: string;
  count: number;
  status: (typeof CLAIM_STATUSES)[number];
  noShow: boolean; // released by the venue as they didn't check in; a ₹0 slot its player cancelled is "released" too, with this false
  qr: string | null; code: string | null;
  admitted: number; checkedInAt: string | null;
  paid: { amountPaise: number; feePaise: number } | null; // null: it was free. The fee is in the amount, and Orbit's to keep
  refundPaise: number; // what came back on it, or is on its way
  // POST /venues/:hostId/holds/:claimId/cancel, as it answers now: until when, and what comes back. Null when it's not to
  // be cancelled at all (started, checked in, cancelled). Past `until` and before the start it's still sent: the venue's
  // cut-off, from when only the venue can help.
  cancel: { until: string; backPaise: number } | null;
};

// POST /venues/:hostId/alerts: "Hear if it frees up" on a slot that's full for them now. One push, then it closes.
export const NewSlotAlert = NewHold;
export type NewSlotAlert = z.infer<typeof NewSlotAlert>;
export const SlotAlert = z.object({ id: z.string(), stationId: z.string(), start: z.string(), end: z.string(), count: z.number() });
export type SlotAlert = z.infer<typeof SlotAlert>;

// GET /public/venues/:hostId/slots?day=YYYY-MM-DD: a venue's free slots on one India day, for anyone. Per station, how
// many are free at every step of its grid still ahead, up to the last before closing (one step each, so not every
// listed step is a start: a booking needs every step it covers listed, as the app's startsFor reads it).
export const PublicSlots = z.object({
  day: z.string(), // YYYY-MM-DD
  opening: z.object({ opens: z.string(), closes: z.string() }).nullable(), // null: closed that day
  // Where it is and its weekly hours; optional, as an API from before API36 doesn't send it.
  venue: z.object({ address: z.string(), area: z.string(), lat: z.number(), lng: z.number(), week: Week }).optional(),
  stations: z.array(StationRow.extend({ free: z.array(z.object({ at: z.string(), free: z.number() })) })),
});
export type PublicSlots = z.infer<typeof PublicSlots>;

// GET /public/places?lat&lng: every public, live Venue host with a live station, nearest first with a point (else by
// name). `tile`: gaming when every live station is gaming, else sports. `stations`: its live station names, A to Z,
// comma-joined (what Search matches "turf" or "badminton" on). `banner`: the host's 4:3 banner, a /media link, null when
// none. `distanceKm` only when a point was given. On the first PLACES_PRICED of them, and not from older APIs:
// `fromPaise`, its cheapest hour (off-peak where that's cheaper, as the app's venueBar has it; 0 is free), `pricesVary`,
// whether another hour or station there costs more than that (co-op's price, for sharing one, counts in neither), and
// `freeFrom`, the next start today with an hour free for one. Null: today is full. Absent: it's closed today or nearly closing.
export type PlaceCard = HostCard & { tile: StationTile; area: string; stations: string; banner: string | null; distanceKm: number | null; fromPaise?: number; pricesVary?: boolean; freeFrom?: string | null };
export const PLACES_PRICED = 20;

// Galaxy's Slot holds: live holds (staff can release one) and the freed-slot alerts of the last 7 days.
export type StaffSlotHold = { id: string; hostId: string; venue: string; station: string; person: string | null; start: string; count: number; holdEndsAt: string; minutesLeft: number };
export type StaffSlotAlert = { id: string; venue: string; station: string; person: string | null; start: string; count: number; createdAt: string; sentAt: string | null; state: "waiting" | "sent" | "expired" };
// The most rows of each it sends; at that many, a count of them isn't the total.
export const SLOT_HOLDS_MAX = 300;
export type StaffSlotHolds = { holds: StaffSlotHold[]; alerts: StaffSlotAlert[] };

// What a slot costs, in paise: each half hour at its own hourly rate, halved, for every station booked, so a 3:30 PM
// start is half off-peak; co-op is the co-op rate for one station shared by two. A pitch or court is one, booked whole.
// One function for the app's price and the API's charge. Times are epoch ms; off-peak hours are India time.
type Priced = { pricePaise: number; coopPaise?: number | null; offPeak?: { from: number; to: number; weekdays: boolean; pricePaise: number } | null };
const IST_MS = 330 * 60_000;
const offPeakAt = (s: Priced, at: number) => {
  if (!s.offPeak) return false;
  const d = new Date(at + IST_MS);
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const weekday = d.getUTCDay() !== 0 && d.getUTCDay() !== 6;
  return hour >= s.offPeak.from && hour < s.offPeak.to && (!s.offPeak.weekdays || weekday);
};
export function slotPrice(s: Priced, start: number, hours: number, count = 1, coop = false): number {
  let total = 0;
  for (let h = 0; h < hours * 2; h++) {
    const at = start + h * 30 * 60_000;
    const rate = coop && s.coopPaise ? s.coopPaise : offPeakAt(s, at) ? s.offPeak!.pricePaise : s.pricePaise;
    total += (rate / 2) * (coop ? 1 : count);
  }
  return Math.round(total);
}
// GET /galaxy/venues (X9), for holders of Hosts: every Venue host, its venue row (null until Play Partner's setup saves
// one: "Setup pending") and its stations with the price an hour.
export type StaffVenue = {
  host: { id: string; name: string; city: string; status: "live" | "paused" | "suspended" | "archived"; createdAt: string };
  venue: { area: string; address: string; deskPhone: string } | null;
  stations: { id: string; name: string; unit: string; tile: StationTile; count: number; pricePaise: number; archived: boolean }[];
};
export type StaffVenues = { venues: StaffVenue[] };
