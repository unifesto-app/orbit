import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, max, ne, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import {
  AFTER_DAYS, AskVenue, CancelEvent, CancelRest, datesOf, EditAfter, EditCoupon, EditEvent, EditRest, EditTicketType, type EventRow, hiddenFrom, type HostEvents, MAX_COUPONS, NewCoupon, NewEvent, NewTicketType, PHOTO_MAX_BYTES, PHOTOS_MAX, type PosterSaved, type PublishMissing, type Question, type RestPreview,
  Repeat, type Series, SetEventActs, StopCoupon, type TeamEvent, type TicketType, type WideSaved,
} from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { bookings, coupons, eventActs, eventPhotos, events, eventSeries, eventSlugs, follows, hosts, noticeJobs, payments, refundRequests, refunds, stations, teamRoles, ticketTypes, users, venueAsks, venues } from "../db/schema.ts";
import { seatsTaken } from "../bookings.ts";
import { type Coupon, dropTicket, toTeamCoupons } from "../coupons.ts";
import { fail, invalid, isUuid, type Notify, parse, pgCode, signedIn, taken, type Env, unlinked } from "../http.ts";
import { contentImage, drop, linkOf, type Media, newKey } from "../media.ts";
import { startNoticeJobs } from "../notifications.ts";
import type { Razorpay } from "../payments/razorpay.ts";
import { editQuestions, eventAnswers, onTickets } from "../questions.ts";
import { cancelCharge, DAY, IST, indiaMidnight, refundsOf } from "../payments/galaxy.ts";
import { OPEN_ASK } from "../payments/refund-requests.ts";
import { LATE_FOR, refundPaid, sendRefund } from "../payments/routes.ts";
import { dayOf } from "./stats.ts";
import { actsOf, setActs, toTeamAct } from "../people.ts";
import type { Store } from "../auth/store.ts";
import { changeable, eventAs, teamOf } from "../roles/access.ts";
import { ADMIN_ONLY, type EventRole, LEAD_TOO } from "../roles/rules.ts";
import { savedCount } from "../saves.ts";
import { tellActs, tellShows } from "../shows.ts";
import { HOUR } from "../slots/rules.ts";
import { ASKS_PER_HOUR, askOut, asksOf, endAsk, fullOf, type Asked, latestAsk, LIVE, takenLine, tellAdmins, unitsOn } from "../slots/asks.ts";
import { slugFor } from "../slugs.ts";
import { notAllowed, objectionable } from "../words.ts";
import { hostAfter, isOver, mayFollow, openUntil, photosOf, removePhoto, takesOf, tidyPhoto, toHostPhoto } from "./after.ts";
import { addDates, anchorOf, copyInto, copyPictures, hasOthers, morePlan, pageOf, pictureColumns, publishPlan, restOf, restWhere, samePlan, sameTickets, seriesOf, seriesOne, Stale, toSeries } from "./series.ts";
import { CHANGE_REFUND_FOR, changeOf, editRule, effectiveVisibility, kindColumns, placeColumns, stageOf, stillAt, timesRule, visibilityRule } from "./rules.ts";

// Events a host's team makes and edits: drafts, the host's list, and the team's read (Orbit flows: Hosts and Discover).
// Publishing, cancelling (H5.3), ticket types (H5.4) and the poster come with Discover slice 1.

type Deps = { db: Db; store: Store; notify: Notify; secret: string; now?: () => number; media?: Media; razorpay?: Razorpay; refundCutoff?: boolean; questions?: boolean; coupons?: boolean; photos?: boolean };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Event = typeof events.$inferSelect;
type HostVisibility = typeof hosts.$inferSelect["visibility"];

const PAST_SHOWN = 50;
// ponytail: both caps are guesses (the flow docs set no number); change them here.
const MAX_DRAFTS = 50; // drafts a host may hold at once
const MAX_LINKS = 10; // links (slugs) an event may have had
const MAX_TICKETS = 20; // ticket types an event may have
// ponytail: a guess, as ASKS_PER_HOUR. New acts a host may put on its published events, whoever it takes off again: each
// one messages another host's Admins. 3 acts on a series' 12 dates are 36. Acts put on a draft aren't counted, though
// publishing it tells them.
export const ACTS_PER_HOUR = 100;
const PUT_ONS_PER_DAY = 3; // the same act on the same published event, an India day; taking one off is never refused
const PHOTOS_PER_DAY = 60; // tries at adding a photo to an event, so adding and removing in a loop stops
const MOVES_PER_HOUR = 20; // edits that tell acts of a move: a lone event's, or a series' over all its dates (up to 12, fixed one by one)
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const closed = (c: Context) => fail(c, 409, "hostClosed", "This host can't change anything right now.");
const venueClosed = (c: Context, name: string) => fail(c, 409, "venueClosed", `${name} isn't taking events right now.`);
const iso = (d: Date | null) => d?.toISOString() ?? null;
// A date as a refusal names it: "Fri, 11 Dec".
const dayName = (d: Date | null) => d?.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) ?? "A date";
// A database check refused the write: one the rules should have caught, a refusal and not a 500.
const checkFailed = (e: unknown) => ((e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code) === "23514";

// The colour of the image the page shows: the 4:3 when there is one.
const toneOf = (e: Pick<Event, "wideTone" | "posterTone">) => e.wideTone ?? e.posterTone;
export const toTicket = (t: typeof ticketTypes.$inferSelect): TicketType => ({
  id: t.id, name: t.name, pricePaise: t.pricePaise, quantity: t.quantity, salesStartAt: iso(t.salesStartAt), salesEndAt: iso(t.salesEndAt),
  note: t.note, perPersonLimit: t.perPersonLimit, team: t.team, sortOrder: t.sortOrder,
});
// Whether anyone has paid for the event or is paying: an order that is open, paid or refunded, or one that failed or
// expired while late money can still turn it into a ticket (LATE_FOR from when it was made, the poller's own edge), so
// one abandoned checkout doesn't hold an event for good. Read under the event's lock, which settle's seatCheck takes.
// ponytail: /pay writes its order after seatCheck's lock is gone, so an order already past its check can land just after
// a change, and its buyer saw the cut-off before it. The way out: /pay carries the cut-off the buyer saw and answers 409
// when it differs, as a cancel's `saw` does.
// ponytail: settle has no age limit of its own, so a webhook or /verify for an order older than LATE_FOR still makes a ticket.
const paidOrPaying = async (q: Db | Tx, eventId: string, now: number) =>
  (
    await q
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.eventId, eventId),
          or(
            inArray(payments.status, ["created", "paid", "refundPending", "refunded"]),
            and(inArray(payments.status, ["failed", "expired"]), gte(payments.createdAt, new Date(now - LATE_FOR))),
          ),
        ),
      )
      .limit(1)
  ).length > 0;
// The questions (EVENT18) with an answer on a booking or an order. Any order: money can land on a failed or expired one
// at any age, and brings its answers. sweepNames empties those after 2 days, so an abandoned one holds the words no longer.
// Read under the event's lock: answers are only ever written while it's shared (questions.ts).
const answeredOf = async (q: Db | Tx, eventId: string) =>
  new Set(
    ((await q.execute(sql`select distinct a ->> 'q' as q from (
        select ${bookings.answers} as l from ${bookings} where ${bookings.eventId} = ${eventId}
        union all
        select ${payments.answers} from ${payments} where ${payments.eventId} = ${eventId}
      ) x, jsonb_array_elements(x.l) a`)) as unknown as { q: string }[]).map((r) => r.q),
  );
const TOO_BIG = "That image is over 5 MB.";

// What the team reads of an event; the place is one object, or null when it has none. A private host's events read as
// link-only whatever they stored (Hosts flow: "every event link-only"); the event keeps its own choice for if the host
// goes public again. Discover and the public read must check the host too (a later task): they never read this.
export const toTeamEvent = (e: Event, host: HostVisibility, saved: number | null = null, asked: Asked | null = null, series: Series | null = null): TeamEvent => ({
  id: e.id, hostId: e.hostId, slug: e.slug, status: e.status, visibility: effectiveVisibility(host, e.visibility), title: e.title, category: e.category,
  startsAt: iso(e.startsAt), endsAt: iso(e.endsAt), movedFrom: iso(e.movedFrom), timezone: e.timezone,
  place: e.venue === null ? null : { venue: e.venue, address: e.address!, area: e.area!, city: e.city!, lat: e.lat, lng: e.lng, placeId: e.placeId },
  online: e.online, onlineLink: e.onlineLink, about: e.about, agenda: e.agenda, faq: e.faq, terms: e.terms, vibes: e.vibes,
  details: e.details, inRoom: e.inRoom, minAge: e.minAge, languages: e.languages,
  poster: e.poster, wide: e.wide, wideEdge: e.wideEdge, tone: toneOf(e),
  publishedAt: iso(e.publishedAt), cancelledAt: iso(e.cancelledAt), cancelReason: e.cancelReason, saved, venueAsk: asked?.ask ?? null, venueWaits: venueWaits(e, asked), series,
  createdAt: e.createdAt.toISOString(), updatedAt: e.updatedAt.toISOString(),
});

const rowColumns = {
  id: events.id, slug: events.slug, status: events.status, visibility: events.visibility, title: events.title, category: events.category,
  startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone, area: events.area, city: events.city, online: events.online,
  poster: events.poster, wide: events.wide, venue: events.venue, address: events.address, onlineLink: events.onlineLink, publishedAt: events.publishedAt, updatedAt: events.updatedAt,
  seriesId: events.seriesId, seriesIndex: events.seriesIndex, venueHostId: events.venueHostId,
};

// A draft at an Orbit venue it asked waits until that venue holds its hours (API25), or is archived. `asked`: its latest
// ask; a held one always is, as asking again ends it. A copy is bound with no ask of its own.
const venueWaits = (e: Pick<Event, "status" | "venueHostId">, asked?: Asked | null) =>
  e.status === "draft" && e.venueHostId !== null && !asked?.gone && !(asked?.ask?.status === "held" && asked.ask.venueHostId === e.venueHostId);

// What Publish refuses a draft for, in PUBLISH_MISSING's order: the publish route and the host's list both ask, so they
// never disagree. `types`: how many ticket types it has.
// `asked`: the event's latest ask to an Orbit venue (asksOf).
export function missingOf(
  e: Pick<Event, "poster" | "title" | "startsAt" | "endsAt" | "venue" | "address" | "online" | "onlineLink" | "category" | "status" | "venueHostId">, types: number, now: number,
  asked?: Asked,
) {
  const missing: PublishMissing[] = [];
  if (!e.poster) missing.push("poster");
  if (!e.title || !e.startsAt || !e.endsAt || e.endsAt.getTime() <= now) missing.push("when");
  if (e.venue === null && !(e.online && e.onlineLink)) missing.push("where");
  if (!e.category) missing.push("category");
  if (!types) missing.push("tickets");
  if (venueWaits(e, asked)) missing.push("venue");
  return missing;
}

// sold and checkedIn count the confirmed bookings' tickets and admits; capacity sums the ticket types' quantities;
// refundsOpen counts the refund asks nobody has answered (OPEN_ASK); soldDays the confirmed tickets on each of the last
// SOLD_DAYS India days, oldest first, today last.
const SOLD_DAYS = 10;
// pricePaise and the sales window come from the ticket types (null with none); missing from missingOf, on a draft.
type Counts = {
  sold: number; checkedIn: number; capacity: number | null; refundsOpen: number; soldDays: number[];
  pricePaise: number | null; salesStartAt: Date | null; salesEndAt: Date | null; missing: PublishMissing[]; series: Series | null;
};
export const toRow = (
  e: Pick<Event, keyof typeof rowColumns>, host: HostVisibility,
  {
    sold = 0, checkedIn = 0, capacity = null, refundsOpen = 0, soldDays = new Array<number>(SOLD_DAYS).fill(0),
    pricePaise = null, salesStartAt = null, salesEndAt = null, missing = [], series = null,
  }: Partial<Counts> = {},
): EventRow => ({
  id: e.id, slug: e.slug, status: e.status, visibility: effectiveVisibility(host, e.visibility), title: e.title, category: e.category,
  startsAt: iso(e.startsAt), endsAt: iso(e.endsAt), timezone: e.timezone, area: e.area, city: e.city, online: e.online,
  sold, checkedIn, capacity, refundsOpen, soldDays,
  picture: e.wide ?? e.poster, venue: e.venue, publishedAt: iso(e.publishedAt), updatedAt: e.updatedAt.toISOString(),
  pricePaise, salesStartAt: iso(salesStartAt), salesEndAt: iso(salesEndAt), missing, series,
});

// A draft on the host, from its name and whatever else is known. POST /hosts/:id/events, a copy, and an approved Event Request.
export async function newDraft(
  tx: Tx,
  host: { id: string; visibility: HostVisibility },
  // Never a published or cancelled stamp: this makes drafts.
  fields: { title: string } & Partial<Omit<typeof events.$inferInsert, "status" | "publishedAt" | "cancelledAt" | "cancelledBy" | "cancelledAs" | "cancelChargePaise" | "cancelReason">>,
  userId: string,
  at: Date,
) {
  const [e] = await tx
    .insert(events)
    .values({ ...fields, hostId: host.id, slug: slugFor(fields.title, "event"), status: "draft", visibility: host.visibility === "private" ? "link" : (fields.visibility ?? "public"), createdBy: userId, createdAt: at, updatedAt: at })
    .returning();
  await tx.insert(eventSlugs).values({ slug: e!.slug, eventId: e!.id, createdAt: at });
  return e!;
}

// Cancelling a published event that hasn't ended, on the event as read under its lock, for its host's Admins and for
// Galaxy: its confirmed bookings are cancelled with it in the same transaction (the event's lock keeps a booking from
// landing in between), and every paid one goes back in full, fee included: the refunds are written here and sent once
// it commits (`sendBack`; the poller sends any that didn't go). Answers the columns to write and the refunds, or why not.
// `holders` are the people whose confirmed bookings it cancelled, told by a notice job written in the same transaction
// (`tellHolders`); a refund also tells its buyer once Razorpay has processed it.
// B50: the host bears Orbit's buyer fee and commission on what goes back, whether its Admins (`as` "host") or Orbit's
// staff ("orbit") cancel: cancelCharge over the paid payments as refundPaid then refunds them, read under the same
// locks (the booking's, then the payment's, as a staff refund takes them), written on the event with who cancelled.
// API27: `saw`, what the host was shown (GET /events/:id/stats paid.backPaise and paid.chargePaise), when it sends it.
// A sale or refund landing since makes the cancel refuse with the numbers as they are now (SawOther, thrown so the
// transaction takes back what the cancel had written), rather than record what nobody saw. Answers both too, and the paid
// tickets, for a cancel of several dates to add up (EVENT16).
export async function cancelling(
  tx: Tx, cur: Event, by: string, as: "host" | "orbit", reason: string, at: Date, saw: Saw = {},
): Promise<{ error: "notNow" | "ended" } | { set: Partial<typeof events.$inferInsert>; back: string[]; holders: string[]; backPaise: number; chargePaise: number; tickets: number }> {
  if (cur.status !== "published") return { error: "notNow" } as const;
  if (stageOf(cur, at.getTime()) === "past") return { error: "ended" } as const;
  await endAsk(tx, cur.id, "ended", at); // a venue's hold goes with it (B51)
  // Held a booking before the seats claimed off it, as a refund takes them (seats.ts).
  await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.eventId, cur.id), eq(bookings.status, "confirmed"))).orderBy(sql`${bookings.parentId} nulls first`, bookings.id).for("update");
  const gone = await tx
    .update(bookings)
    .set({ status: "cancelledByHost", cancelledAt: at, link: null })
    .where(and(eq(bookings.eventId, cur.id), eq(bookings.status, "confirmed")))
    .returning({ userId: bookings.userId });
  const paid = await tx.select().from(payments).where(and(eq(payments.eventId, cur.id), eq(payments.status, "paid"))).for("update");
  const { backPaise, chargePaise: charge } = cancelMoney(paid, await refundsOf(tx, paid.map((p) => p.id)));
  if (differs(saw, backPaise, charge)) throw new SawOther(backPaise, charge);
  const back = await refundPaid(tx, eq(payments.eventId, cur.id), "The event was cancelled", at);
  return {
    backPaise, chargePaise: charge, tickets: paid.reduce((n, p) => n + p.quantity, 0),
    // Added to what change refunds (EVENT17) charged already: those sales aren't paid any more, so never charged twice.
    set: { status: "cancelled", cancelledAt: at, cancelledBy: by, cancelledAs: as, cancelChargePaise: cur.cancelChargePaise + charge, cancelReason: reason },
    back, holders: [...new Set(gone.map((g) => g.userId))],
  };
}
// What a cancel sends back on these paid payments (refundPaid: each less what's been asked back on it, `asked` being
// refundsOf over them) and what it charges the host (B50), as GET /events/:id/stats paid adds them up.
export const cancelMoney = (paid: (typeof payments.$inferSelect)[], asked: Awaited<ReturnType<typeof refundsOf>>) => ({
  backPaise: paid.reduce((n, p) => n + Math.max(0, p.amountPaise - (asked.get(p.id)?.n ?? 0)), 0),
  chargePaise: cancelCharge(paid, asked),
});
// Cancel the rest from this date: refused, as a cancel of it alone is, unless it is published and first of the rest.
const restRefused = (c: Context, dates: Event[], cur: Event) =>
  dates[0]?.id === cur.id && cur.status === "published" ? null : cancelRefused(c, cur.status === "published" ? "ended" : "notNow", cur.status);
type Saw = { backPaise?: number; chargePaise?: number };
const differs = (saw: Saw, backPaise: number, chargePaise: number) =>
  (saw.backPaise !== undefined && saw.backPaise !== backPaise) || (saw.chargePaise !== undefined && saw.chargePaise !== chargePaise);
// `rest`: cancel-rest's dates (in date order) and paid tickets now, as GET /events/:id/rest shows them (API30).
export class SawOther extends Error {
  backPaise: number;
  chargePaise: number;
  rest?: { dateIds: string[]; tickets: number };
  constructor(backPaise: number, chargePaise: number, rest?: { dateIds: string[]; tickets: number }) {
    super("changed");
    this.backPaise = backPaise;
    this.chargePaise = chargePaise;
    this.rest = rest;
  }
}
// A date of "the rest" refusing its edit, thrown so the transaction takes back the dates written before it.
class Refused extends Error {
  r: { error?: string; name?: string };
  on?: Event;
  constructor(r: { error?: string; name?: string }, on?: Event) {
    super(r.error);
    this.r = r;
    this.on = on;
  }
}
// An edit that would tell acts and hasn't been counted yet, thrown so its transaction takes it back (`counted`).
class Uncounted extends Error {}
// The cancel's answer to SawOther; anything else thrown goes on up.
export const sawOther = (c: Context) => (e: unknown) => {
  if (!(e instanceof SawOther)) throw e;
  const what = e.rest ? "Dates, sales or refunds" : "Sales or refunds";
  return fail(c, 409, "changed", `${what} changed since you looked. Check the new amounts and cancel again.`, { backPaise: e.backPaise, chargePaise: e.chargePaise, ...e.rest });
};
export const cancelRefused = (c: Context, error: "notNow" | "ended", status: string) =>
  error === "notNow" ? fail(c, 409, "notNow", `You can't cancel an event that is ${status}.`) : fail(c, 409, "ended", "This event has ended, so it can't be cancelled.");
// A cancel's refunds, sent after the answer one at a time; any that don't go are the poller's after 15 minutes.
export function sendBack(db: Db, rz: Razorpay | undefined, notify: Notify, back: string[], now: () => number) {
  if (!rz || !back.length) return;
  void (async () => {
    for (const id of back) await sendRefund(db, rz, notify, id, now(), true);
  })().catch(() => console.error("[refunds] after cancel", back.join(",")));
}
// A cancel's notice to each holder, as a notice job written in the cancel's transaction (API30): it commits with the
// cancel or not at all, and takes no holder's row under the event's lock (a booking takes the person's, then the
// event's). The route starts it after the commit (startNoticeJobs) and the notice-jobs worker runs it until each holder
// is told. No hostName (Galaxy's cancel) makes it come from Orbit; each holder's refundPaise is read from `back`, this
// cancel's refunds. Answers the job's id.
export async function tellHolders(tx: Tx, eventId: string, holders: string[], back: string[], words: { title: string; reason: string; hostName?: string }, at: Date) {
  const [job] = await tx.insert(noticeJobs).values({ kind: "eventCancelled", eventId, data: { holders, back, ...words }, runAt: at, createdAt: at }).returning({ id: noticeJobs.id });
  return job!.id;
}

// EVENT17: a published event's new day, hours or place, to each holder of a confirmed booking, after the edit commits and
// in the background. Keyed by the edit, so every change goes once. `refundUntil` only when this change
// opened the refund window (movedAt), it hasn't closed (the earlier of 7 days on and the new start), and only to holders
// who could take it: paid in Orbit, the order made before the change, nobody on it in yet.
export function tellChanged(db: Db, notify: Notify, e: Event, was: Date | null, hostName: string, opened: boolean, now: number) {
  void (async () => {
    const holders = await db
      .select({ userId: bookings.userId, id: bookings.id, admitted: bookings.admitted })
      .from(bookings)
      .where(and(eq(bookings.eventId, e.id), eq(bookings.status, "confirmed")));
    const until = opened && e.movedAt && e.startsAt ? Math.min(e.movedAt.getTime() + CHANGE_REFUND_FOR, e.startsAt.getTime()) : 0;
    const can = new Set(
      until > now && holders.some((h) => !h.admitted)
        ? (
            await db
              .select({ userId: payments.userId })
              .from(payments)
              .where(and(inArray(payments.bookingId, holders.filter((h) => !h.admitted).map((h) => h.id)), eq(payments.status, "paid"), isNotNull(payments.razorpayPaymentId), lt(payments.createdAt, e.movedAt!)))
          ).map((p) => p.userId)
        : [],
    );
    const data = { eventId: e.id, title: e.title, hostName, startsAt: e.startsAt?.toISOString() ?? null, was: was?.toISOString() ?? null, venue: e.venue };
    for (const userId of new Set(holders.map((h) => h.userId)))
      await notify({ to: { userId }, kind: "eventChanged", key: `changed:${e.id}:${e.updatedAt.getTime()}`, data: can.has(userId) ? { ...data, refundUntil: new Date(until).toISOString() } : data });
  })().catch((err) => {
    const x = err as { code?: string; cause?: { code?: string } };
    console.error(`[edit] holders not told of the change (${x.cause?.code ?? x.code ?? "error"})`);
  });
}

export function eventsRoutes({ db, store, notify, secret, media, razorpay: rz, now = Date.now, refundCutoff, questions, coupons: couponsOn, photos: photosOn }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());
  // What the team reads, with the refund cut-off (EVENT21) only while its control is on: Event Partner and the Console
  // hide the control without it. The questions asked at booking (EVENT18) likewise. `locked`: left out where the caller doesn't say.
  const teamEvent = (e: Event, host: HostVisibility, saved?: number | null, asked?: Asked | null, series?: Series | null, locked?: Locked): TeamEvent => ({
    ...toTeamEvent(e, host, saved, asked, series), ...(refundCutoff && { refundCutoffHours: e.refundCutoffHours, refundCutoffLocked: locked?.cutoff }),
    ...(questions && { questions: e.questions.map((q) => ({ ...q, ...(locked && { answered: locked.answered.has(q.id) }) })) }),
    ...(couponsOn && { coupons: true }), // EVENT19: likewise
  });
  type Locked = { cutoff?: boolean; answered: Set<string> };
  const lockedOf = async (eventId: string): Promise<Locked> => ({
    cutoff: refundCutoff ? await paidOrPaying(db, eventId, now()) : undefined,
    answered: questions ? await answeredOf(db, eventId) : new Set(),
  });

  // Who may touch an event (B11): who they are on it (eventAs), and the roles the route lets in (rules.ts). Its lead
  // works the event itself; publishing, cancelling, copying and a venue's ask stay its host's Admins'. Anyone else gets
  // the usual 404.
  const seatOn = (eventId: string, userId: string, who: readonly EventRole[]) => eventAs(db, eventId, userId, now(), who);

  // The person's started Admin seat, read inside a transaction after the host is locked: a new draft is the host's.
  const adminSeat = async (tx: Tx, hostId: string, userId: string) =>
    (
      await tx
        .select({ id: teamRoles.id })
        .from(teamRoles)
        .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)))
    )[0] ?? null;

  // The host and the person's seat are read again under a lock: a suspension or removal since the first read stands.
  // A shared lock: staff's suspension and the owner's status moves take the host FOR UPDATE and wait for it, while
  // two edits on one host don't wait for each other. (A seat removal doesn't lock the host; the re-read covers it.)
  // Then room for one more draft. Answers the host, or why not.
  const room = async (tx: Tx, hostId: string, userId: string) => {
    const [cur] = await tx.select().from(hosts).where(eq(hosts.id, hostId)).for("share");
    if (!(await adminSeat(tx, hostId, userId))) return "gone" as const;
    if (!changeable(cur!)) return "closed" as const;
    const [drafts] = await tx.select({ n: count() }).from(events).where(and(eq(events.hostId, hostId), eq(events.status, "draft")));
    if (drafts!.n >= MAX_DRAFTS) return "tooMany" as const;
    return cur!;
  };
  const noRoom = (c: Context, why: "gone" | "closed" | "tooMany") =>
    why === "gone" ? nothing(c) : why === "closed" ? closed(c) : fail(c, 409, "tooManyDrafts", `This host has ${MAX_DRAFTS} drafts. Finish or delete some first.`);

  // POST /hosts/:id/events: a draft starts from its name, and its category if picked (Hosts flow). A private host's events are link-only.
  app.post("/hosts/:id/events", auth, async (c) => {
    const b = await parse(c, NewEvent);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    const t = await teamOf(db, c.req.param("id"), userId);
    if (t?.mine.role !== "admin") return nothing(c);
    if (!changeable(t.host)) return closed(c);
    for (let tries = 0; ; tries++) {
      try {
        const made = await db.transaction(async (tx) => {
          const host = await room(tx, t.host.id, userId);
          if (typeof host === "string") return host;
          return { e: await newDraft(tx, host, { title: b.title, category: b.category }, userId, at()), host: host.visibility };
        });
        if (typeof made === "string") return noRoom(c, made);
        return c.json(teamEvent(made.e, made.host), 201);
      } catch (e) {
        // Six random characters met another event's slug: try again with a fresh one.
        if (taken(e) && tries < 2) continue;
        throw e;
      }
    }
  });

  // POST /events/:id/copy: a new draft on the same host from any of its events, a cancelled or past one too: the page,
  // pictures as files of its own, the ticket types and the acts, and no date. The source doesn't change. Event people and
  // fest items are staff's, set in Galaxy, so they stay behind. The pictures are copied first, as picture() does: a
  // refusal or a throw removes them again.
  app.post("/events/:id/copy", auth, async (c) => {
    const userId = c.var.user.id;
    const got = await seatOn(c.req.param("id"), userId, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const src = got.event;
    const id = randomUUID(); // made here: the pictures' keys need it
    const { pics, undo: unused } = await copyPictures(media, src, [id]);
    // A slug clash tries again with the same id and pictures; any other throw removes them. Only a throw before the
    // commit gets there: the answer is made after.
    const make = async () => {
      for (let tries = 0; ; tries++) {
        try {
          return await db.transaction(async (tx) => {
            const host = await room(tx, src.hostId, userId);
            if (typeof host === "string") return host;
            const when = at();
            // ponytail: agenda items keep the source's instants, so on a new date the times of day carry over but the days
            // don't; a series date (EVENT16) moves them, a copy has no date to move them to.
            const e = await newDraft(tx, host, { id, ...pageOf(src, null), ...pictureColumns(src, pics.get(id)!), venueHostId: src.venueHostId }, userId, when); // at the same venue, it waits for a yes of its own
            // Ticket types without their sales window, which is dates; the acts; no seats.
            const { questions } = await copyInto(tx, src, id, { shift: null, seats: false, userId, when });
            return { e: { ...e, questions }, host: host.visibility };
          });
        } catch (e) {
          if (taken(e) && tries < 2) continue;
          throw e;
        }
      }
    };
    const done = await make().catch(async (e) => {
      await unused();
      throw e;
    });
    if (typeof done === "string") {
      await unused();
      return noRoom(c, done);
    }
    return c.json(teamEvent(done.e, done.host, null, await latestAsk(db, id)), 201);
  });

  // GET /hosts/:id/events: Admins read the host's drafts, upcoming and past.
  app.get("/hosts/:id/events", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const mine = eq(events.hostId, t.host.id);
    const when = at();
    const v = t.host.visibility;
    // The same split as stageOf in rules.ts, in SQL: draft by status, otherwise past when endsAt is set and <= now.
    const drafts = await db.select(rowColumns).from(events).where(and(mine, eq(events.status, "draft"))).orderBy(desc(events.updatedAt));
    const upcoming = await db
      .select(rowColumns)
      .from(events)
      .where(and(mine, ne(events.status, "draft"), or(isNull(events.endsAt), gt(events.endsAt, when))))
      .orderBy(sql`${events.startsAt} asc nulls last`);
    // ponytail: the newest 50 past events; paging comes when a host has more.
    const past = await db
      .select(rowColumns)
      .from(events)
      .where(and(mine, ne(events.status, "draft"), lte(events.endsAt, when)))
      .orderBy(desc(events.endsAt))
      .limit(PAST_SHOWN);
    // Tickets sold and admitted per event, in one grouped count over the host's confirmed bookings; capacity in another
    // over its ticket types (null when any has no limit), with the cheapest price (as the buyer's card, so the status says
    // Registration or Booking the same way), the sales window (each end only when
    // every type has one, as statusEvent in the contract) and how many types there are.
    const counts = await db
      .select({ id: bookings.eventId, sold: sql<number>`sum(${bookings.quantity})::int`, checkedIn: sql<number>`sum(${bookings.admitted})::int` })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .where(and(mine, eq(bookings.status, "confirmed")))
      .groupBy(bookings.eventId);
    const caps = await db
      .select({
        id: ticketTypes.eventId,
        capacity: sql<number | null>`case when bool_or(${ticketTypes.quantity} is null) then null else sum(${ticketTypes.quantity})::int end`,
        pricePaise: sql<number>`min(${ticketTypes.pricePaise})::int`,
        salesStartAt: sql<Date | null>`case when bool_and(${ticketTypes.salesStartAt} is not null) then min(${ticketTypes.salesStartAt}) end`.mapWith(ticketTypes.salesStartAt),
        salesEndAt: sql<Date | null>`case when bool_and(${ticketTypes.salesEndAt} is not null) then max(${ticketTypes.salesEndAt}) end`.mapWith(ticketTypes.salesEndAt),
        types: sql<number>`count(*)::int`,
      })
      .from(ticketTypes)
      .innerJoin(events, eq(events.id, ticketTypes.eventId))
      .where(mine)
      .groupBy(ticketTypes.eventId);
    const asks = await db
      .select({ id: refundRequests.eventId, n: sql<number>`count(*)::int` })
      .from(refundRequests)
      .innerJoin(bookings, eq(bookings.id, refundRequests.bookingId))
      .innerJoin(events, eq(events.id, refundRequests.eventId))
      .where(and(mine, OPEN_ASK))
      .groupBy(refundRequests.eventId);
    // Confirmed tickets per event per India day booked over the last SOLD_DAYS days (eventStats' buckets), in one grouped count.
    // ponytail: reads every confirmed booking of the host's events via (event_id, status) and filters by date; add an index on
    // bookings(event_id, created_at) where status = 'confirmed' when a host has tens of thousands of bookings.
    const today = indiaMidnight(when.getTime());
    const recent = await db
      .select({ id: bookings.eventId, day: dayOf, n: sql<number>`sum(${bookings.quantity})::int` })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .where(and(mine, eq(bookings.status, "confirmed"), gte(bookings.createdAt, new Date(today - (SOLD_DAYS - 1) * DAY))))
      .groupBy(bookings.eventId, dayOf);
    const days = new Map<string, number[]>();
    for (const r of recent) {
      const i = SOLD_DAYS - 1 - Math.round((today - (Date.parse(r.day) - IST)) / DAY);
      if (i < 0 || i >= SOLD_DAYS) continue; // only a booking on tomorrow's India date (stamped after now) lands here
      if (!days.has(r.id)) days.set(r.id, new Array<number>(SOLD_DAYS).fill(0));
      days.get(r.id)![i]! += r.n;
    }
    const sold = new Map(counts.map(({ id, ...n }) => [id, n]));
    const types = new Map(caps.map(({ id, ...r }) => [id, r]));
    const open = new Map(asks.map((r) => [r.id, r.n]));
    const latest = await asksOf(db, drafts.map((d) => d.id)); // the drafts' asks to a venue, for "venue" in missing
    const series = await seriesOf(db, [...drafts, ...upcoming, ...past]);
    const row = (e: (typeof drafts)[number]) => {
      const { types: n = 0, ...tt } = types.get(e.id) ?? {};
      const missing = e.status === "draft" ? missingOf(e, n, when.getTime(), latest.get(e.id)) : [];
      return toRow(e, v, { ...sold.get(e.id), ...tt, refundsOpen: open.get(e.id) ?? 0, soldDays: days.get(e.id), missing, series: series.get(e.id) ?? null });
    };
    const out: HostEvents = { drafts: drafts.map(row), upcoming: upcoming.map(row), past: past.map(row) };
    return c.json(out);
  });

  // GET /events/:id: the host's Admins and the event's lead.
  app.get("/events/:id", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    return c.json(teamEvent(got.event, got.host.visibility, await savedCount(db, got.event.id, new Date(now())), await latestAsk(db, got.event.id), await seriesOne(db, got.event), await lockedOf(got.event.id)));
  });

  // GET /events/:id/answers: what buyers told the host (EVENT18), for its Admins and the event's lead. Never its Crew.
  app.get("/events/:id/answers", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    return got ? c.json(await eventAnswers(db, got.event.id, got.event.questions)) : nothing(c);
  });

  // One date's edit (PATCH /events/:id, and each date of PATCH /events/:id/rest), on the event as read under its lock
  // after the host's (shared) lock and the person's seat (`role`): the rules, then the write. Answers the row and what
  // changed for its holders, or why not.
  const editOne = async (tx: Tx, cur: Event, b: EditEvent, role: EventRole, host: typeof hosts.$inferSelect) => {
    const edit = editRule(cur, b, now());
    if (!edit.ok) return edit;
    const times = timesRule(cur, b);
    if (!times.ok) return times;
    const visible = visibilityRule(host.visibility, b);
    if (!visible.ok) return visible;
    // A new day, hours or place ends the event's ask to a venue (B51): the host asks again. A published event the
    // venue holds keeps them: its guests booked for that place and time, so the host withdraws the ask first.
    const ms = (d: Date | null) => d?.getTime() ?? null;
    const redated =
      ("startsAt" in b && (b.startsAt ? Date.parse(b.startsAt) : null) !== ms(cur.startsAt)) ||
      ("endsAt" in b && (b.endsAt ? Date.parse(b.endsAt) : null) !== ms(cur.endsAt));
    const replaced = b.place !== undefined && Object.entries(placeColumns(b.place)).some(([k, v]) => v !== cur[k as keyof ReturnType<typeof placeColumns>]);
    const moved = redated || replaced;
    const [ask] = moved
      ? await tx.select({ status: venueAsks.status, name: hosts.name }).from(venueAsks).innerJoin(hosts, eq(hosts.id, venueAsks.venueHostId))
          .where(and(eq(venueAsks.eventId, cur.id), inArray(venueAsks.status, LIVE)))
      : [];
    if (ask?.status === "held" && cur.status === "published") return { error: "venueHeld", name: ask.name } as const;
    // B11: its lead edits the event, but two moves stay its Admins'. Its day and hours once it's on sale: the end is
    // when its payout opens and every seat on it ends, and once anyone pays it can't come earlier again (endLocked).
    // And any move that would end an Admin's ask to a venue (B51), which only an Admin makes or withdraws.
    if (role === "lead" && redated && cur.status !== "draft") return { error: "leadDates" } as const;
    if (role === "lead" && ask) return { error: "leadAsk", name: ask.name } as const;
    // EVENT25: once it has started and someone is in, a later start would open what the start locks: its acts, and so
    // whose Loved it this event counts towards. With nobody in, it can be put off as before.
    // ponytail: "in" is who's in now, so undoing every check-in first gets past it, and a scan still in flight isn't seen
    // (it locks its booking, not the event). A first-check-in time on the event, never cleared, would close both.
    if (cur.status === "published" && cur.startsAt && cur.startsAt.getTime() <= now() && b.startsAt && Date.parse(b.startsAt) > cur.startsAt.getTime()) {
      const [someone] = await tx.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.eventId, cur.id), eq(bookings.status, "confirmed"), gt(bookings.admitted, 0))).limit(1);
      if (someone) return { error: "startedIn" } as const;
    }
    // EVENT17: a far move or a new place opens holders' window to take everything back (the earlier of 7 days on and
    // the new start), charged to the host, so a lead can't open it (its day and hours are refused above; this is the place).
    const change = changeOf(cur, {
      ...(b.startsAt !== undefined ? { startsAt: b.startsAt ? new Date(b.startsAt) : null } : {}),
      ...(b.endsAt !== undefined ? { endsAt: b.endsAt ? new Date(b.endsAt) : null } : {}),
      ...(b.place !== undefined ? placeColumns(b.place) : {}),
    });
    if (role === "lead" && change.refund) return { error: "leadPlace" } as const;
    // API25: whether the new place is the venue it last asked (a copy: the one it's bound to). It leaves that venue only
    // by really going elsewhere, and is its again if it comes back. On sale it can't come to one that isn't holding its
    // hours; one bound there already can still correct its address. Before the link is written: a refusal commits.
    const asked = b.place !== undefined ? (await latestAsk(tx, cur.id)).ask : null;
    const venueId = b.place !== undefined ? (asked?.venueHostId ?? cur.venueHostId) : null;
    let there = false;
    if (venueId) {
      const [v] = await tx.select({ venue: hosts.name, city: hosts.city, placeId: venues.placeId }).from(venues).innerJoin(hosts, eq(hosts.id, venues.hostId)).where(eq(venues.hostId, venueId));
      there = stillAt(b.place!, v!, cur.venueHostId === venueId ? cur : null);
      if (there && replaced && cur.status !== "draft" && cur.venueHostId !== venueId && asked?.status !== "held") return { error: "venueNotHeld", name: v!.venue } as const;
    }
    // Payouts open 3 days after the end (X4), so once anyone has paid or is paying, the end can only move later: an
    // earlier end would open the window early.
    if (b.endsAt !== undefined && cur.endsAt && (!b.endsAt || Date.parse(b.endsAt) < cur.endsAt.getTime()) && (await paidOrPaying(tx, cur.id, now())))
      return { error: "endLocked" } as const;
    // EVENT21: refund asks are its Admins', so its lead can't move when their say ends; and once anyone has paid or is
    // paying, every buyer keeps the cut-off they saw.
    if (b.refundCutoffHours !== undefined && b.refundCutoffHours !== cur.refundCutoffHours) {
      if (!refundCutoff) return { error: "cutoffOff" } as const;
      if (role === "lead") return { error: "leadCutoff" } as const;
      if (await paidOrPaying(tx, cur.id, now())) return { error: "cutoffLocked" } as const;
    }
    // EVENT18: no answer can land while the event is held, so what's answered now is what this edit is held to.
    let asks: Question[] | undefined;
    if (b.questions !== undefined) {
      const own = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.eventId, cur.id));
      const next = editQuestions(cur.questions, b.questions, own.map((k) => k.id), await answeredOf(tx, cur.id));
      if (!isDeepStrictEqual(next, cur.questions)) {
        if (!questions) return { error: "questionsOff" } as const;
        if (typeof next === "string") return { error: next };
        asks = next;
      }
    }
    if (b.slug !== undefined && b.slug !== cur.slug) {
      // At most MAX_LINKS links an event has had; its own old one coming back adds none.
      const own = (await tx.select({ slug: eventSlugs.slug }).from(eventSlugs).where(eq(eventSlugs.eventId, cur.id))).map((s) => s.slug);
      if (own.length >= MAX_LINKS && !own.includes(b.slug)) return { error: "tooManyLinks" } as const;
      // Every slug stays held by its event: its own old one is free to come back to, anyone else's is not.
      const [held] = await tx
        .insert(eventSlugs)
        .values({ slug: b.slug, eventId: cur.id, createdAt: at() })
        .onConflictDoUpdate({ target: eventSlugs.slug, set: { eventId: cur.id }, setWhere: eq(eventSlugs.eventId, cur.id) })
        .returning();
      if (!held) return { error: "taken" } as const;
    }
    // Built key by key: the place is seven columns, not one, and dates arrive as text. Only what came in is written.
    const set: Partial<typeof events.$inferInsert> = { updatedAt: at() };
    if (b.title !== undefined) set.title = b.title;
    if (b.slug !== undefined) set.slug = b.slug;
    if (b.category !== undefined) set.category = b.category;
    if (b.startsAt !== undefined) set.startsAt = b.startsAt ? new Date(b.startsAt) : null;
    if (b.endsAt !== undefined) set.endsAt = b.endsAt ? new Date(b.endsAt) : null;
    if (b.timezone !== undefined) set.timezone = b.timezone;
    if (b.place !== undefined) Object.assign(set, placeColumns(b.place));
    if (venueId) set.venueHostId = there ? venueId : null;
    if (b.online !== undefined) set.online = b.online;
    if (b.onlineLink !== undefined) set.onlineLink = b.onlineLink;
    if (b.visibility !== undefined) set.visibility = b.visibility;
    if (b.about !== undefined) set.about = b.about;
    // Every stored instant has one form: the agenda's times are written like the dates above.
    if (b.agenda !== undefined) set.agenda = b.agenda.map((a) => ({ at: new Date(a.at).toISOString(), item: a.item }));
    if (b.faq !== undefined) set.faq = b.faq;
    if (b.terms !== undefined) set.terms = b.terms;
    if (b.vibes !== undefined) set.vibes = b.vibes;
    Object.assign(set, kindColumns(cur, b));
    if (b.minAge !== undefined) set.minAge = b.minAge;
    if (b.refundCutoffHours !== undefined) set.refundCutoffHours = b.refundCutoffHours;
    if (asks) set.questions = asks;
    if (ask) await endAsk(tx, cur.id, "ended", at());
    // The window counts from movedFrom: the new start once it opens, else the start before this run of small moves.
    if (change.refund) Object.assign(set, { movedAt: at(), movedFrom: set.startsAt ?? cur.startsAt });
    else if (change.told && !cur.movedFrom) set.movedFrom = cur.startsAt;
    const [row] = await tx.update(events).set(set).where(eq(events.id, cur.id)).returning();
    return { row: row!, change, was: cur.startsAt };
  };
  // An edit's refusal in words; `on` names the date of a series' rest that refused.
  const editRefused = (c: Context, r: { error?: string; name?: string }, on?: Event) => {
    const no = (status: 400 | 403 | 409, error: string, message: string) =>
      on ? fail(c, status, error, `${dayName(on.startsAt)}: ${message}`, { eventId: on.id }) : fail(c, status, error, message);
    if (r.error === "venueHeld") return no(409, "venueHeld", `${r.name} is holding these hours for your guests, so the day, hours and place can't change.`);
    if (r.error === "venueNotHeld") return no(409, "venueNotHeld", `${r.name} isn't holding these hours, so a live event can't move there.`);
    if (r.error === "startedIn") return no(409, "startedIn", "People are already in, so the start can't move.");
    if (r.error === "leadDates") return no(403, "adminOnly", "This event is on sale, so an Admin changes its day and hours.");
    if (r.error === "leadPlace") return no(403, "adminOnly", "A new place lets holders take a full refund, so an Admin changes it.");
    if (r.error === "leadAsk") return no(403, "adminOnly", `An Admin asked ${r.name} to hold this event's hours, so an Admin changes its day, hours and place.`);
    if (r.error === "leadCutoff") return no(403, "adminOnly", "An Admin sets the refund cut-off.");
    if (r.error === "gone") return nothing(c);
    if (r.error === "closed") return closed(c);
    if (r.error === "taken") return no(409, "linkTaken", "That link is taken. Try another.");
    if (r.error === "tooManyLinks") return no(409, "tooManyLinks", `This event has had ${MAX_LINKS} links. Use one it had before.`);
    if (r.error === "needed") return no(400, "needed", "A published event keeps its dates, category, and a place or an online link. You can change them, not clear them.");
    if (r.error === "endInPast") return no(400, "endInPast", "A live event can't be moved into the past. To finish early, use End now.");
    if (r.error === "cancelled") return no(409, "cancelled", "A cancelled event can't be edited.");
    if (r.error === "ended") return no(409, "ended", "This event has ended, so its date and place are locked.");
    if (r.error === "endLocked") return no(409, "endLocked", "Someone has paid or is paying, so it can't end earlier. You can move the end later.");
    if (r.error === "cutoffOff") return no(409, "cutoffOff", "The refund cut-off can't be changed yet.");
    if (r.error === "cutoffLocked") return no(409, "cutoffLocked", "Someone has paid or is paying, so the refund cut-off stays as they saw it.");
    if (r.error === "questionsOff") return no(409, "questionsOff", "Questions can't be changed yet.");
    if (r.error === "questionLocked") return no(409, "questionLocked", "Someone has answered this question, so its words and choices stay. You can add a choice or stop asking it.");
    if (r.error === "cantAsk") return fail(c, 400, "cantAsk", "Orbit can't ask buyers for that."); // the words, not the date
    if (r.error === "notAllowed") return notAllowed(c);
    if (r.error === "started") return no(409, "started", "This event has started, so whether guests can meet in the app is locked.");
    if (r.error === "endsBeforeStart") return no(400, "endsBeforeStart", "The event must end after it starts.");
    return no(400, "linkOnly", "This host is private, so its events are link-only.");
  };

  // Limits on what messages another host's Admins (EVENT25): each count is taken from the store, and all are given back when
  // one is over its limit (`why` says which) or, by the caller, when nothing was saved. Never under a row's lock.
  const spend = async (counts: { key: string; ms: number; n?: number; max: number; why: string }[]) => {
    const took: typeof counts = [];
    const back = async () => {
      for (const k of took.splice(0)) await store.incr(k.key, k.ms, -(k.n ?? 1)).catch(() => {}); // it runs out by itself anyway
    };
    for (const k of counts) {
      const n = await store.incr(k.key, k.ms, k.n);
      took.push(k);
      if (n > k.max) {
        await back();
        return { why: k.why, back };
      }
    }
    return { why: null, back };
  };
  const tooMany = (c: Context, why: string) => fail(c, 429, "tooMany", why);
  // An edit of event `e` (`run`), counted with its series' other dates when it tells acts of a move. Only the locks say whether it does, so the first
  // run finds out: `tells` throws, the edit is taken back, and once counted it runs again. Most edits run once and never
  // ask the store. A second run that told nobody after all (`told`) gives its count back.
  const counted = async <T>(c: Context, e: Pick<Event, "id" | "seriesId">, run: (paid: boolean) => Promise<T>, told: (out: T) => boolean): Promise<T | Response> => {
    try {
      return await run(false);
    } catch (e) {
      if (!(e instanceof Uncounted)) throw e;
    }
    const s = await spend([{ key: `moves:${e.seriesId ?? e.id}`, ms: HOUR, max: MOVES_PER_HOUR, why: "This event's time or place has changed too often in the last hour. Try again later." }]);
    if (s.why) return tooMany(c, s.why);
    let kept = false;
    try {
      const out = await run(true);
      kept = told(out);
      return out;
    } finally {
      if (!kept) await s.back();
    }
  };
  const tells = async (tx: Tx, paid: boolean, moved: string[]) => {
    if (!paid && moved.length && (await tx.$count(eventActs, inArray(eventActs.eventId, moved)))) throw new Uncounted();
  };

  // PATCH /events/:id: Admins and its lead edit until it's cancelled; once an ended event has gone, its date and place
  // lock (Hosts flow).
  app.patch("/events/:id", auth, async (c) => {
    const b = await parse(c, EditEvent);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    const got = await seatOn(c.req.param("id"), userId, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    try {
      const out = await counted(c, got.event, (paid) => db.transaction(async (tx) => {
        // The host, the person's seat and the event are read again under locks, the host first as everywhere else:
        // whatever landed since the first read stands. The host's lock is shared, as in POST.
        const [host] = await tx.select().from(hosts).where(eq(hosts.id, got.host.id)).for("share");
        const seat = await eventAs(tx, got.event.id, userId, now(), LEAD_TOO);
        if (!seat) return { r: { error: "gone" } } as const;
        if (!changeable(host!)) return { r: { error: "closed" } } as const;
        const [cur] = await tx.select().from(events).where(eq(events.id, got.event.id)).for("update");
        const r = await editOne(tx, cur!, b, seat.role, host!);
        await tells(tx, paid, "row" in r && r.change!.told ? [cur!.id] : []);
        return { r, host: host! };
      }), ({ r }) => "row" in r && r.change!.told);
      if (out instanceof Response) return out;
      const done = out.r;
      if ("row" in done) {
        if (done.change!.told) {
          tellChanged(db, notify, done.row!, done.was!, out.host!.name, done.change!.refund, now());
          tellShows(db, notify, "moved", [done.row!]);
        }
        return c.json(teamEvent(done.row!, out.host!.visibility, null, await latestAsk(db, done.row!.id), await seriesOne(db, done.row!), await lockedOf(done.row!.id)));
      }
      return editRefused(c, done);
    } catch (e) {
      if (taken(e)) return fail(c, 409, "linkTaken", "That link is taken. Try another.");
      // A check the rules above should have caught: a refusal, not a 500.
      if (checkFailed(e)) return invalid(c);
      throw e;
    }
  });

  // ---------- Publish and cancel (H5.3) ----------

  // The locks every change to a published or ticketed event takes, the same as PATCH: the host (shared), the person's
  // seat (who they are on the event, one of `who`), then the event. `step` runs on what was read under them; a seat or
  // host that changed since the first read answers like the first read would have.
  const locked = async <T>(
    c: Context<Env>, got: { event: Event }, who: readonly EventRole[], step: (tx: Tx, host: typeof hosts.$inferSelect, cur: Event, role: EventRole) => Promise<T>,
  ): Promise<Response | T> => {
    const hostId = got.event.hostId;
    const out = await db.transaction(async (tx) => {
      // A row naming who made it (a coupon's createdBy) takes this on them anyway. Taken here, before the event: their own
      // booking or pay holds them (mine) as it waits for the event.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, c.var.user.id)).for("key share");
      const [host] = await tx.select().from(hosts).where(eq(hosts.id, hostId)).for("share");
      const seat = await eventAs(tx, got.event.id, c.var.user.id, now(), who);
      if (!seat) return "gone" as const;
      if (!changeable(host!)) return "closed" as const;
      // EVENT16: an event's series row before the event, as restOf and "Add dates" take them, so publish and PUT or
      // DELETE repeat (which write the row under the event's lock) don't cross an edit of the rest.
      // ponytail: a repeat added between the peek and the event lock goes unlocked; only a draft's series can change.
      const [peek] = await tx.select({ seriesId: events.seriesId }).from(events).where(eq(events.id, got.event.id));
      if (peek?.seriesId) await tx.select({ id: eventSeries.id }).from(eventSeries).where(eq(eventSeries.id, peek.seriesId)).for("no key update");
      const [cur] = await tx.select().from(events).where(eq(events.id, got.event.id)).for("update");
      return step(tx, host!, cur!, seat.role);
    });
    return out === "gone" ? nothing(c) : out === "closed" ? closed(c) : (out as Response | T);
  };

  // Moves an event from one status to the next, for its host's Admins: publishing and cancelling are never its lead's.
  // `step` reads the locked event and answers the columns to write, or a refusal. moveRow answers the committed row;
  // move answers it as a TeamEvent.
  type Step = (cur: Event, tx: Tx, host: typeof hosts.$inferSelect) => Promise<Response | Partial<typeof events.$inferInsert>>;
  const moveRow = async (c: Context<Env>, step: Step) => {
    const got = await seatOn(c.req.param("id") ?? "", c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    return locked(c, got, ADMIN_ONLY, async (tx, host, cur) => {
      const set = await step(cur, tx, host);
      if (set instanceof Response) return set;
      const [row] = await tx.update(events).set({ ...set, updatedAt: at() }).where(eq(events.id, cur.id)).returning();
      return { row: row!, host: host.visibility };
    });
  };
  const answerMove = async (c: Context<Env>, done: Response | { row: Event; host: HostVisibility }) =>
    done instanceof Response ? done : c.json(teamEvent(done.row, done.host, null, await latestAsk(db, done.row.id), await seriesOne(db, done.row), await lockedOf(done.row.id)));
  const move = async (c: Context<Env>, step: Step) => answerMove(c, await moveRow(c, step));

  // POST /events/:id/publish: a draft only. Needs a poster, a time that hasn't ended, a place or an online link, a category
  // and a ticket type; a 409 lists what's missing so Console can show a fix button for each. Outside registration links
  // (H5.7) aren't here yet.
  // After the commit, every follower who has the host on `all` is told (followedHostEvent, keyed by the event, so a second
  // publish tells nobody twice). A link-only event isn't announced: its link is its only way in.
  // ponytail: the host link dropping its random ending at first publish comes with the notifications slice.
  // EVENT16: a draft with a repeat is date 0 of its series, and the same publish makes dates 1 to 11 (as the rule gives)
  // as published events of their own, all or nothing (addDates). Their pictures are copied before the transaction from
  // an unlocked read and dropped again on any refusal or throw; under the locks the plan must still hold, else, as on a
  // slug clash, the whole publish runs again. Followers hear of date 0 only. A date staff unpublished from a series with
  // others goes out again alone, and the series' rule and anchor stay as they are. Each act's Admins hear they're on it
  // (EVENT25), once for all its dates; an act told at an earlier publish isn't again (tellShows `since`).
  app.post("/events/:id/publish", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    for (let tries = 0; ; tries++) {
      const plan = got.event.status === "draft" ? await publishPlan(db, got.event) : [];
      const { pics, undo } = await copyPictures(media, got.event, plan.map((d) => d.id));
      let dates: Event[] = [], since: Date | null = null;
      let done;
      try {
        done = await moveRow(c, async (cur, tx) => {
          if (cur.status !== "draft") return fail(c, 409, "notNow", `You can't publish an event that is ${cur.status}.`);
          const [tiers] = await tx.select({ n: count() }).from(ticketTypes).where(eq(ticketTypes.eventId, cur.id));
          const asked = await latestAsk(tx, cur.id);
          const missing = missingOf(cur, tiers!.n, now(), asked);
          if (missing.length) return fail(c, 409, "notReady", "This event isn't ready to publish yet.", { missing });
          // The venue holding its hours must be open. Its row is locked after the event's: a pause or archive at the same
          // moment is either seen here, or waits and counts this event (closingOf).
          if (asked.ask?.status === "held") {
            const [v] = await tx.select({ name: hosts.name, status: hosts.status }).from(hosts).where(eq(hosts.id, asked.ask.venueHostId)).for("share");
            if (v!.status !== "live") return venueClosed(c, v!.name);
          }
          // The repeat is checked again here: the draft's start may have moved past its end since PUT.
          const [ser] = cur.seriesId && !(await hasOthers(tx, cur)) ? await tx.select().from(eventSeries).where(eq(eventSeries.id, cur.seriesId)) : [];
          if (ser && datesOf(cur.startsAt!, cur.endsAt!, ser, 0, 2).length < 2) return oneDate(c);
          if (!samePlan({ src: got.event, dates: plan }, { src: cur, dates: await publishPlan(tx, cur) })) throw new Stale();
          const when = at(); // one for every date: a later one says "added since" (event-pushes.ts)
          dates = (await addDates(tx, cur, plan, pics, c.var.user.id, when)).rows;
          since = cur.publishedAt;
          // "Add dates" counts from date 0 as published.
          if (ser) await tx.update(eventSeries).set({ ...anchorOf(cur), shiftMs: 0, updatedAt: at() }).where(eq(eventSeries.id, ser.id));
          return { status: "published", publishedAt: cur.publishedAt ?? when };
        });
      } catch (e) {
        // Only a throw before the commit gets here: the dates' pictures go.
        await undo();
        if ((taken(e) || e instanceof Stale) && tries < 2) {
          if (e instanceof Stale) got.event = (await db.select().from(events).where(eq(events.id, got.event.id)))[0]!;
          continue;
        }
        if (e instanceof Stale) return busy(c);
        throw e;
      }
      if (done instanceof Response) {
        await undo();
        return done;
      }
      // After the publish committed, and off the response path: followers are told in the background.
      if (!done.row.seriesIndex) void tellFollowers(got.event.id); // a lone event or date 0
      tellShows(db, notify, "added", [done.row, ...dates], { since });
      return answerMove(c, done);
    }
  });

  // Followers with notify "all" hear of a public event from a live host (a paused host's publish tells nobody).
  // ponytail: one notify per follower, awaited in turn, in memory: not durable across a restart mid-fan-out, and slow
  // when a host's followers run to thousands. The upgrade is a fan-out row the worker picks up and batches.
  const tellFollowers = async (eventId: string) => {
    try {
      const [e] = await db
        .select({ id: events.id, title: events.title, visibility: events.visibility, minAge: events.minAge, hostId: hosts.id, hostName: hosts.name, hostVisibility: hosts.visibility, hostStatus: hosts.status })
        .from(events)
        .innerJoin(hosts, eq(hosts.id, events.hostId))
        .where(eq(events.id, eventId));
      if (!e || e.hostStatus !== "live" || effectiveVisibility(e.hostVisibility, e.visibility) !== "public") return;
      const fans = await db.select({ userId: follows.userId, dob: users.dob }).from(follows).innerJoin(users, eq(users.id, follows.userId)).where(and(eq(follows.hostId, e.hostId), eq(follows.notify, "all")));
      for (const f of fans) {
        if (hiddenFrom(e, f, now())) continue; // 21+, and they're under 21 (Discover d19)
        await notify({ to: { userId: f.userId }, kind: "followedHostEvent", key: e.id, data: { hostId: e.hostId, hostName: e.hostName, eventId: e.id, title: e.title } });
      }
    } catch (err) {
      const x = err as { code?: string; cause?: { code?: string } };
      console.error(`[publish] followers not told (${x.cause?.code ?? x.code ?? "error"})`); // the event is published either way
    }
  };

  // POST /events/:id/cancel: with the reason its ticket holders get (`cancelling` above). An ended one stays as it
  // happened: cancelling would hide it from the host's page.
  app.post("/events/:id/cancel", auth, async (c) => {
    const b = await parse(c, CancelEvent);
    if (!b) return invalid(c);
    let back: string[] = [];
    let job = "";
    let off: Event[] = [];
    const res = await move(c, async (cur, tx, host) => {
      const when = at();
      const r = await cancelling(tx, cur, c.var.user.id, "host", b.reason, when, b);
      if ("error" in r) return cancelRefused(c, r.error, cur.status);
      back = r.back;
      job = await tellHolders(tx, cur.id, r.holders, r.back, { title: cur.title, reason: b.reason, hostName: host.name }, when);
      off = [cur];
      return r.set;
    }).catch(sawOther(c));
    if (res.status === 200) {
      tellShows(db, notify, "cancelled", off);
      sendBack(db, rz, notify, back, now);
      startNoticeJobs(db, notify, [job], now);
    }
    return res;
  });

  // ---------- An event at an Orbit venue (plan NB31, B51) ----------

  // A published event keeps its venue's hold until it's cancelled: its guests booked for that place and time.
  const notDraft = (c: Context) => fail(c, 409, "notDraft", "Only a draft can ask a venue or withdraw its ask.");
  // PUT /events/:id/venue-ask: ask a Venue host to hold units for the event's own hours, and take its place. Refused in
  // words when the event has no hours or has started, the venue isn't one or isn't live, or a unit is taken then. One
  // live ask an event: a new one replaces one still asked; one held is withdrawn first.
  app.put("/events/:id/venue-ask", auth, async (c) => {
    const b = await parse(c, AskVenue);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, ADMIN_ONLY, async (tx, host, cur) => {
      if (cur.status !== "draft") return notDraft(c);
      // A venue holds one date's hours (EVENT16): a draft that repeats can't ask one.
      if (cur.seriesId) return fail(c, 409, "venueRepeat", "This draft repeats, and a venue holds one date's hours. Remove the repeat to ask a venue.");
      const [recent] = await tx
        .select({ n: count() })
        .from(venueAsks)
        .where(and(eq(venueAsks.askedBy, c.var.user.id), gt(venueAsks.askedAt, new Date(now() - HOUR))));
      if (recent!.n >= ASKS_PER_HOUR) return fail(c, 429, "tooMany", "Too many asks to venues in the last hour. Try again later.");
      if (!cur.startsAt || !cur.endsAt) return fail(c, 409, "noTime", "Pick the day and hours first: they're what the venue holds.");
      if (cur.startsAt.getTime() <= now()) return fail(c, 409, "started", "This event has started, so it's too late to ask a venue.");
      const [v] = await tx.select({ host: hosts, venue: venues }).from(venues).innerJoin(hosts, eq(hosts.id, venues.hostId)).where(eq(venues.hostId, b.venueHostId));
      if (!v || v.host.kind !== "venue") return fail(c, 404, "notVenue", "That place isn't an Orbit venue.");
      if (v.host.status !== "live") return venueClosed(c, v.host.name);
      const picked = unitsOn(await tx.select().from(stations).where(eq(stations.hostId, v.host.id)), b.unitIds);
      if (!picked) return fail(c, 400, "badUnits", `Pick what you need at ${v.host.name} again: something there changed.`);
      const [live] = await tx.select().from(venueAsks).where(and(eq(venueAsks.eventId, cur.id), inArray(venueAsks.status, LIVE))).for("update");
      if (live?.status === "held" && live.startsAt.getTime() === cur.startsAt.getTime() && live.endsAt.getTime() === cur.endsAt.getTime()) {
        const [was] = await tx.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, live.venueHostId));
        return fail(c, 409, "held", `${was!.name} is holding these hours already. Withdraw the ask first to ask again.`);
      }
      const full = await fullOf(tx, picked.counts, cur.startsAt, cur.endsAt, now(), live?.id);
      if (full.length) return fail(c, 409, "taken", takenLine(full));
      if (live) await endAsk(tx, cur.id, live.status === "held" ? "ended" : "withdrawn", at());
      const [ask] = await tx
        .insert(venueAsks)
        .values({
          eventId: cur.id, venueHostId: v.host.id, units: picked.units, startsAt: cur.startsAt, endsAt: cur.endsAt, note: b.note ?? null,
          askedBy: c.var.user.id, askedAt: at(), updatedAt: at(),
        })
        .returning();
      const [row] = await tx
        .update(events)
        .set({ venue: v.host.name, address: v.venue.address, area: v.venue.area, city: v.host.city, lat: v.venue.lat, lng: v.venue.lng, placeId: v.venue.placeId, venueHostId: v.host.id, updatedAt: at() })
        .where(eq(events.id, cur.id))
        .returning();
      await tellAdmins(tx, notify, v.host.id, "venueAsked", {
        askId: ask!.id, hostId: v.host.id, eventHostId: host.id, hostName: host.name, venueName: v.host.name, title: cur.title, start: cur.startsAt.toISOString(), end: cur.endsAt.toISOString(),
      }, ask!.id);
      return teamEvent(row!, host.visibility, null, { ask: askOut(ask!, v.host.name, v.venue.address), gone: false });
    });
    return done instanceof Response ? done : c.json(done);
  });

  // DELETE /events/:id/venue-ask: the host takes its live ask back; a hold's blocks go. The place stays as it was, so
  // Publish still waits for the venue (venueHostId).
  app.delete("/events/:id/venue-ask", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, ADMIN_ONLY, async (tx, host, cur) => {
      if (cur.status !== "draft") return notDraft(c);
      const a = await endAsk(tx, cur.id, "withdrawn", at());
      return a ? { row: cur, host: host.visibility } : nothing(c);
    });
    return done instanceof Response ? done : c.json(teamEvent(done.row, done.host, null, await latestAsk(db, done.row.id)));
  });

  // ---------- Series (EVENT16, plan F42 B14) ----------

  // Neither PUT nor DELETE repeat touches a series with other dates: they're out, and this draft is one staff unpublished.
  const seriesOut = (c: Context) => fail(c, 409, "seriesOut", "This date's series is already out, so its repeat can't change. Publish this date again on its own.");
  // PUT /events/:id/repeat: a draft's repeat, weekly or monthly, until a date or for 2 to 52 dates, counted from its own
  // day and hours (date 0). Its host's Admins only. Writes the draft's series, or changes it.
  app.put("/events/:id/repeat", auth, async (c) => {
    const b = await parse(c, Repeat);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, ADMIN_ONLY, async (tx, host, cur) => {
      if (cur.status !== "draft") return fail(c, 409, "notDraft", "Only a draft can repeat. Add dates to its series instead.");
      if (await hasOthers(tx, cur)) return seriesOut(c);
      if (!cur.startsAt || !cur.endsAt) return fail(c, 409, "needsDate", "Pick the first date's day and hours first: the repeat counts from them.");
      const [ask] = await tx.select({ id: venueAsks.id }).from(venueAsks).where(and(eq(venueAsks.eventId, cur.id), inArray(venueAsks.status, LIVE)));
      if (ask) return fail(c, 409, "venueRepeat", "This draft asked a venue, which holds one date's hours, so it can't repeat. Withdraw the ask first.");
      const rule = { every: b.every, until: b.until ? indiaDayEnd(b.until) : null, count: b.count ?? null, ...anchorOf(cur) };
      if (datesOf(cur.startsAt, cur.endsAt, rule, 0, 2).length < 2) return oneDate(c);
      const [ser] = cur.seriesId
        ? await tx.update(eventSeries).set({ ...rule, updatedAt: at() }).where(eq(eventSeries.id, cur.seriesId)).returning()
        : await tx.insert(eventSeries).values({ ...rule, hostId: cur.hostId, createdBy: c.var.user.id, createdAt: at(), updatedAt: at() }).returning();
      const [row] = await tx.update(events).set({ seriesId: ser!.id, seriesIndex: 0, updatedAt: at() }).where(eq(events.id, cur.id)).returning();
      return teamEvent(row!, host.visibility, null, await latestAsk(tx, cur.id), toSeries(ser!, 0));
    });
    return done instanceof Response ? done : c.json(done);
  });

  // DELETE /events/:id/repeat: the draft is a lone event again; its series goes.
  app.delete("/events/:id/repeat", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, ADMIN_ONLY, async (tx, host, cur) => {
      if (cur.status !== "draft") return fail(c, 409, "notDraft", "Only a draft's repeat can be removed. Cancel the dates you don't want instead.");
      if (await hasOthers(tx, cur)) return seriesOut(c);
      let row = cur;
      if (cur.seriesId) {
        [row] = (await tx.update(events).set({ seriesId: null, seriesIndex: null, updatedAt: at() }).where(eq(events.id, cur.id)).returning()) as [Event];
        await tx.delete(eventSeries).where(eq(eventSeries.id, cur.seriesId));
      }
      return teamEvent(row, host.visibility, null, await latestAsk(tx, cur.id));
    });
    return done instanceof Response ? done : c.json(done);
  });

  // POST /series/:id/more: "Add dates", for the host's Admins: the next dates after the last one, so at most 12 are
  // upcoming, within the rule's end (morePlan), copied from the last date as publish copies them, pictures first.
  // The series' row is locked after the host's, so two adds wait for each other. Each act host's Admins hear of it.
  app.post("/series/:id/more", auth, async (c) => {
    const id = c.req.param("id");
    const userId = c.var.user.id;
    if (!isUuid(id)) return nothing(c);
    const [ser] = await db.select().from(eventSeries).where(eq(eventSeries.id, id));
    const t = ser && (await teamOf(db, ser.hostId, userId));
    if (!ser || t?.mine.role !== "admin") return nothing(c);
    if (!changeable(t.host)) return closed(c);
    for (let tries = 0, latest = ser; ; tries++) {
      const plan = await morePlan(db, latest, now());
      if ("error" in plan) return moreRefused(c, plan.error);
      const { pics, undo } = await copyPictures(media, plan.src, plan.dates.map((d) => d.id));
      try {
        const done = await db.transaction(async (tx) => {
          const [host] = await tx.select().from(hosts).where(eq(hosts.id, ser.hostId)).for("share");
          if (!(await adminSeat(tx, ser.hostId, userId))) return "gone" as const;
          if (!changeable(host!)) return "closed" as const;
          const [cur] = await tx.select().from(eventSeries).where(eq(eventSeries.id, ser.id)).for("no key update"); // as restOf
          const again = await morePlan(tx, cur!, now());
          if ("error" in again) return again.error;
          if (!samePlan(plan, again) || plan.src.id !== again.src.id) throw new Stale();
          const when = at();
          const made = await addDates(tx, again.src, plan.dates, pics, userId, when);
          const first = made.rows[0]!;
          for (const h of made.acts) await tellAdmins(tx, notify, h, "seriesDatesAdded", { eventId: first.id, title: first.title, hostName: host!.name }, `seriesMore:${ser.id}:${first.seriesIndex}`);
          return { rows: made.rows, host: host!.visibility, series: cur! };
        });
        if (typeof done === "string") {
          await undo();
          return done === "gone" ? nothing(c) : done === "closed" ? closed(c) : moreRefused(c, done);
        }
        return c.json(done.rows.map((e) => toRow(e, done.host, { series: toSeries(done.series, e.seriesIndex!) })), 201);
      } catch (e) {
        await undo();
        if ((taken(e) || e instanceof Stale) && tries < 2) {
          latest = (await db.select().from(eventSeries).where(eq(eventSeries.id, ser.id)))[0] ?? latest; // an edit of the rest since
          continue;
        }
        if (e instanceof Stale) return busy(c);
        throw e;
      }
    }
  });
  // A repeat's end is the end of its India day (23:59:59.999 IST): a date starting that day counts.
  const indiaDayEnd = (until: string) => new Date(indiaMidnight(Date.parse(until)) + DAY - 1);
  const oneDate = (c: Context) => fail(c, 409, "oneDate", "That repeat ends before a second date. Pick a later end or more dates.");
  const busy = (c: Context) => fail(c, 409, "busy", "Something changed while this was saving. Try again.");
  const moreRefused = (c: Context, error: "notNow" | "noMore") =>
    error === "notNow"
      ? fail(c, 409, "notNow", "Publish the first date before adding more.")
      : fail(c, 409, "noMore", "No more dates fit: 12 are coming up already, or the repeat has ended.");

  // PATCH /events/:id/rest: "edit the rest", as PATCH /events/:id and for the same people, on this date and every later
  // date of its series that hasn't ended and isn't cancelled (restOf, locked in order after the host). Each goes through
  // the one date's own checks (editOne); a new start or end moves each later date by as much as this one's, and its
  // agenda with it. All or nothing: a date that refuses refuses the edit, naming its day. Each changed published date
  // tells its holders (EVENT17). To its acts it's one move, counted on this date (`counted`). Answers the changed dates, in order.
  app.patch("/events/:id/rest", auth, async (c) => {
    const b = await parse(c, EditRest);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    const got = await seatOn(c.req.param("id"), userId, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    try {
      const out = await counted(c, got.event, (paid) => db.transaction(async (tx) => {
        const dates = await restOf(tx, got.event, now());
        const [host] = await tx.select().from(hosts).where(eq(hosts.id, got.event.hostId)); // share-locked by restOf
        if (!changeable(host!)) throw new Refused({ error: "closed" });
        const head = dates[0];
        if (head?.id !== got.event.id) {
          const [cur] = await tx.select({ status: events.status }).from(events).where(eq(events.id, got.event.id));
          throw new Refused({ error: cur?.status === "cancelled" ? "cancelled" : "ended" });
        }
        const by = (to: string | null | undefined, from: Date | null) => (to && from ? Date.parse(to) - from.getTime() : null);
        const ds = by(b.startsAt, head.startsAt), de = by(b.endsAt, head.endsAt);
        const done = [];
        const asks = b.questions?.map((q) => ({ ...q, id: q.id ?? randomUUID() })); // a new one is the same question on every date
        for (const cur of dates) {
          const seat = await eventAs(tx, cur.id, userId, now(), LEAD_TOO);
          if (!seat) throw new Refused({ error: "gone" });
          const off = cur.startsAt && head.startsAt ? cur.startsAt.getTime() - head.startsAt.getTime() : 0;
          const mine: EditEvent = { ...b, ...(asks && { questions: asks }) };
          if (cur !== head) {
            // One stopped on this date isn't news to a date that never asked it.
            if (asks) mine.questions = onTickets(asks.filter((q) => !q.off || cur.questions.some((x) => x.id === q.id)), await sameTickets(tx, head.id, cur.id));
            if (ds !== null && cur.startsAt) mine.startsAt = new Date(cur.startsAt.getTime() + ds).toISOString();
            if (de !== null && cur.endsAt) mine.endsAt = new Date(cur.endsAt.getTime() + de).toISOString();
            if (b.agenda) mine.agenda = b.agenda.map((a) => ({ at: new Date(Date.parse(a.at) + off).toISOString(), item: a.item }));
          }
          const r = await editOne(tx, cur, mine, seat.role, host!);
          if (!("row" in r)) throw new Refused(r, cur);
          done.push(r);
        }
        // "Add dates" carries the move on: the start's change, and the length of the date it was made from (always above
        // 0, as each event's own is). A series' first publish sets both again.
        const edited = done[0]!.row!;
        if (head.seriesId && (ds !== null || de !== null) && edited.startsAt && edited.endsAt)
          await tx
            .update(eventSeries)
            .set({ shiftMs: sql`${eventSeries.shiftMs} + ${ds ?? 0}`, lengthMs: edited.endsAt.getTime() - edited.startsAt.getTime(), updatedAt: at() })
            .where(eq(eventSeries.id, head.seriesId));
        await tells(tx, paid, done.flatMap((d) => (d.change!.told ? [d.row!.id] : [])));
        return { done, host: host! };
      }), ({ done }) => done.some((d) => d.change!.told));
      if (out instanceof Response) return out;
      tellShows(db, notify, "moved", out.done.flatMap((d) => (d.change!.told ? [d.row!] : [])));
      const series = await seriesOne(db, got.event);
      const answer: TeamEvent[] = [];
      for (const d of out.done) {
        if (d.change!.told) tellChanged(db, notify, d.row!, d.was!, out.host.name, d.change!.refund, now());
        answer.push(teamEvent(d.row!, out.host.visibility, null, await latestAsk(db, d.row!.id), series && { ...series, index: d.row!.seriesIndex! }));
      }
      return c.json(answer);
    } catch (e) {
      if (e instanceof Refused) return editRefused(c, e.r, e.on);
      if (checkFailed(e)) return invalid(c);
      throw e;
    }
  });

  // GET /events/:id/rest: Cancel the rest's preview (RestPreview), for Admins: the dates POST /events/:id/cancel-rest would
  // cancel now, each with what goes back and the charge on it (cancelMoney, as the cancel works them out), and the totals
  // that cancel checks (API27). Refused as that cancel would be. A date staff sent back to draft isn't one of them.
  app.get("/events/:id/rest", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, ADMIN_ONLY);
    if (!got) return nothing(c);
    const rest = await db.select().from(events).where(restWhere(got.event, now())).orderBy(asc(events.startsAt), asc(events.id));
    const no = restRefused(c, rest, got.event);
    if (no) return no;
    const dates = rest.filter((d) => d.status !== "draft");
    const paid = await db.select().from(payments).where(and(inArray(payments.eventId, dates.map((d) => d.id)), eq(payments.status, "paid")));
    const asked = await refundsOf(db, paid.map((p) => p.id));
    const out: RestPreview = { dates: [], tickets: 0, backPaise: 0, chargePaise: 0 };
    for (const d of dates) {
      const mine = paid.filter((p) => p.eventId === d.id);
      const m = cancelMoney(mine, asked), tickets = mine.reduce((n, p) => n + p.quantity, 0);
      out.dates.push({ id: d.id, startsAt: iso(d.startsAt), tickets, ...m });
      out.tickets += tickets;
      out.backPaise += m.backPaise;
      out.chargePaise += m.chargePaise;
    }
    return c.json(out);
  });

  // POST /events/:id/cancel-rest {CancelRest}: Admins cancel this date and every later one of its series that hasn't
  // ended (restOf: locked in order after the host), each as POST /events/:id/cancel does (cancelling: full refunds, the
  // B50 charge on that date, its venue hold ended). All or nothing; API27's check is on the totals, and API30's on the
  // dates (any order), as GET /events/:id/rest shows them. Each date's notice job is written in the transaction; the jobs
  // start and the refunds are sent after the commit. Answers the cancelled dates, in order.
  app.post("/events/:id/cancel-rest", auth, async (c) => {
    const b = await parse(c, CancelRest);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    const got = await seatOn(c.req.param("id"), userId, ADMIN_ONLY);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    // One clock for the cancel (restOf's "not ended" and cancelling's). A deadlock (an account deletion locking a holder's
    // bookings on two dates, say) is tried again once: Postgres rolled it all back.
    const run = () =>
      db.transaction(async (tx) => {
        const when = at();
        const rest = await restOf(tx, got.event, when.getTime());
        const [host] = await tx.select().from(hosts).where(eq(hosts.id, got.event.hostId)); // share-locked by restOf
        if (!changeable(host!)) return closed(c);
        if (!(await adminSeat(tx, host!.id, userId))) return nothing(c);
        const [cur] = await tx.select().from(events).where(eq(events.id, got.event.id)); // locked by restOf
        const no = restRefused(c, rest, cur!);
        if (no) return no;
        const dates = rest.filter((d) => d.status !== "draft"); // one staff unpublished stays a draft, never booked
        const done = { rows: [] as Event[], back: [] as string[], jobs: [] as string[], backPaise: 0, chargePaise: 0, tickets: 0 };
        for (const d of dates) {
          const r = await cancelling(tx, d, userId, "host", b.reason, when);
          // restOf gives dates that haven't ended or been cancelled, and drafts are out: can't happen.
          if ("error" in r) throw new Error(`cancel-rest: ${d.id} ${r.error}`);
          const [row] = await tx.update(events).set({ ...r.set, updatedAt: when }).where(eq(events.id, d.id)).returning();
          done.rows.push(row!);
          done.back.push(...r.back);
          done.jobs.push(await tellHolders(tx, d.id, r.holders, r.back, { title: d.title, reason: b.reason, hostName: host!.name }, when));
          done.backPaise += r.backPaise;
          done.chargePaise += r.chargePaise;
          done.tickets += r.tickets;
        }
        const otherDates = b.dateIds && (b.dateIds.length !== dates.length || dates.some((d) => !b.dateIds!.includes(d.id)));
        if (otherDates || differs(b, done.backPaise, done.chargePaise))
          throw new SawOther(done.backPaise, done.chargePaise, { dateIds: dates.map((d) => d.id), tickets: done.tickets });
        return { ...done, host: host! };
      });
    const out = await run()
      .catch((e) => (pgCode(e) === "40P01" ? run() : Promise.reject(e)))
      .catch(sawOther(c));
    if (out instanceof Response) return out;
    sendBack(db, rz, notify, out.back, now);
    startNoticeJobs(db, notify, out.jobs, now);
    tellShows(db, notify, "cancelled", out.rows);
    const series = await seriesOne(db, got.event);
    const answer: TeamEvent[] = [];
    for (const row of out.rows)
      answer.push(teamEvent(row, out.host.visibility, null, await latestAsk(db, row.id), series && { ...series, index: row.seriesIndex! }));
    return c.json(answer);
  });

  // ---------- Poster and 4:3 (Discover slice 1) ----------

  const badImage = (c: Context, error: "notImage" | "wrongShape" | "tooSmall", ratio: string, size: string) =>
    error === "wrongShape" ? fail(c, 400, "wrongShape", `That image isn't ${ratio}. Make it ${size}.`)
    : error === "tooSmall" ? fail(c, 400, "tooSmall", `That image is too small to look sharp on a phone. Make it ${size}.`)
    : fail(c, 400, "notImage", "That file isn't an image we can use. Choose a JPG, PNG or WebP.");

  // An event's image from the form's `image`, kept as a WebP in the shape it's for. Only an Admin or its lead, on a host
  // that can change, on an event that isn't cancelled. As setPhoto does for people: the new file goes in, then one transaction under the
  // locks swaps the link and hands back the old one, which is deleted after the commit; a refusal or a throw removes the
  // new file again.
  const picture = async (
    c: Context<Env>,
    shape: "poster" | "wide",
    write: (link: string, image: { edge: string; tone: string }) => Partial<typeof events.$inferInsert>,
    was: (e: Event) => string | null,
    body: (row: Event, link: string, image: { edge: string; tone: string }) => object,
  ) => {
    const got = await seatOn(c.req.param("id") ?? "", c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!media) return fail(c, 503, "notSetUp", "Uploads aren't working right now. Try again later.");
    if (!changeable(got.host)) return closed(c);
    if (got.event.status === "cancelled") return fail(c, 409, "cancelled", "A cancelled event can't be edited.");
    const file = (await c.req.parseBody().catch(() => null))?.image;
    if (!(file instanceof File)) return invalid(c);
    if (file.size > PHOTO_MAX_BYTES) return fail(c, 413, "tooBig", TOO_BIG);
    const image = await contentImage(new Uint8Array(await file.arrayBuffer()), shape);
    if ("error" in image) return shape === "poster" ? badImage(c, image.error, "3:4", "900 × 1200") : badImage(c, image.error, "4:3", "1200 × 900");
    const key = newKey("events", got.event.id);
    await media.files.put(key, image.bytes, "image/webp");
    const link = linkOf(media, key);
    const unused = () => media.files.remove(key).catch((e) => console.error(`[media] couldn't delete ${key}`, e));
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      if (cur.status === "cancelled") return fail(c, 409, "cancelled", "A cancelled event can't be edited.");
      const [row] = await tx.update(events).set({ ...write(link, image), updatedAt: at() }).where(eq(events.id, cur.id)).returning();
      return { row: row!, was: was(cur) };
    }).catch(async (e) => {
      await unused();
      throw e;
    });
    if (done instanceof Response) {
      await unused();
      return done;
    }
    await drop(media, done.was, "events", got.event.id); // committed: only the old file goes
    return c.json(body(done.row, link, image));
  };
  const tooBig = bodyLimit({ maxSize: PHOTO_MAX_BYTES + 16 * 1024, onError: (c) => fail(c, 413, "tooBig", TOO_BIG) });

  // PUT /events/:id/poster: the 3:4 poster, refused if it isn't 3:4, never cropped. Answers its link and the tone to show.
  app.put("/events/:id/poster", tooBig, auth, (c) =>
    picture(c, "poster", (link, i) => ({ poster: link, posterTone: i.tone }), (e) => e.poster, (row, link): PosterSaved => ({ poster: link, tone: toneOf(row)! })),
  );

  // PUT /events/:id/wide: the optional 4:3 the page shows instead; its top row is saved as `wideEdge`.
  app.put("/events/:id/wide", tooBig, auth, (c) =>
    picture(c, "wide", (link, i) => ({ wide: link, wideEdge: i.edge, wideTone: i.tone }), (e) => e.wide, (_row, link, i): WideSaved => ({ wide: link, wideEdge: i.edge, tone: i.tone })),
  );

  // DELETE /events/:id/wide: the 4:3 is optional; the poster's tone is the one shown again.
  app.delete("/events/:id/wide", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      if (cur.status === "cancelled") return fail(c, 409, "cancelled", "A cancelled event can't be edited.");
      await tx.update(events).set({ wide: null, wideEdge: null, wideTone: null, updatedAt: at() }).where(eq(events.id, cur.id));
      return { was: cur.wide, tone: cur.posterTone };
    });
    if (done instanceof Response) return done;
    if (media) await drop(media, done.was, "events", got.event.id);
    return c.json({ tone: done.tone });
  });

  // ---------- Ticket types (H5.4) ----------

  // GET /events/:id/tickets: the Admins' and its lead's list, in the order shown.
  app.get("/events/:id/tickets", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    const list = await db.select().from(ticketTypes).where(eq(ticketTypes.eventId, got.event.id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt));
    return c.json(list.map(toTicket));
  });

  // The refusals every ticket change shares, on the event as read under its lock: a cancelled event, an ended one (its
  // tickets lock with the date and place, Hosts flow). The host and seat are checked by `locked`.
  const ticketsOpen = (c: Context<Env>, e: Event) =>
    e.status === "cancelled" ? fail(c, 409, "cancelled", "A cancelled event can't be edited.")
    : stageOf(e, now()) === "past" ? fail(c, 409, "ended", "This event has ended, so its tickets are locked.")
    : null;
  // Once a ticket type has confirmed bookings its price can't change and its quantity can't drop below the seats taken;
  // one with any booking can't be deleted (the bookings keep it). Counted under the event's lock, which a booking
  // shares, so none lands mid-check.

  // POST /events/:id/tickets: goes last in the order; at most 20 on an event.
  // ponytail: 20 is a guess; the flow doc sets none.
  app.post("/events/:id/tickets", auth, async (c) => {
    const b = await parse(c, NewTicketType);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const no = ticketsOpen(c, cur); // the event's lock means two adds can't both pass the cap
      if (no) return no;
      const [s] = await tx.select({ n: count(), last: max(ticketTypes.sortOrder) }).from(ticketTypes).where(eq(ticketTypes.eventId, cur.id));
      if (s!.n >= MAX_TICKETS) return fail(c, 409, "tooManyTickets", `An event can have ${MAX_TICKETS} ticket types.`);
      const [row] = await tx
        .insert(ticketTypes)
        .values({
          eventId: cur.id, name: b.name, pricePaise: b.pricePaise, quantity: b.quantity,
          salesStartAt: b.salesStartAt ? new Date(b.salesStartAt) : null, salesEndAt: b.salesEndAt ? new Date(b.salesEndAt) : null,
          note: b.note, perPersonLimit: b.perPersonLimit, team: b.team, sortOrder: (s!.last ?? -1) + 1, createdAt: at(), updatedAt: at(),
        })
        .returning();
      return row!;
    });
    return done instanceof Response ? done : c.json(toTicket(done), 201);
  });

  // PATCH /events/:id/tickets/:ticketId: only what's sent changes.
  app.patch("/events/:id/tickets/:ticketId", auth, async (c) => {
    const b = await parse(c, EditTicketType);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    const tid = c.req.param("ticketId");
    if (!got || !isUuid(tid)) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const no = ticketsOpen(c, cur);
      if (no) return no;
      const [old] = await tx.select().from(ticketTypes).where(and(eq(ticketTypes.id, tid), eq(ticketTypes.eventId, cur.id)));
      if (!old) return nothing(c);
      // The contract checks the sales window only when both ends come together; this checks it as it'd be stored.
      const from = "salesStartAt" in b ? b.salesStartAt : iso(old.salesStartAt);
      const to = "salesEndAt" in b ? b.salesEndAt : iso(old.salesEndAt);
      if (from && to && Date.parse(to) <= Date.parse(from)) return invalid(c);
      const sold = (await seatsTaken(tx, [tid])).get(tid) ?? 0;
      if (sold && b.pricePaise !== undefined && b.pricePaise !== old.pricePaise) return fail(c, 409, "hasBookings", "People have booked this ticket, so its price can't change.");
      if (sold && b.team !== undefined && b.team !== old.team) return fail(c, 409, "hasBookings", "People have booked this ticket, so it can't change between a team ticket and an ordinary one.");
      if (b.quantity != null && b.quantity < sold) return fail(c, 409, "belowTaken", `${sold} ${sold === 1 ? "seat is" : "seats are"} already booked, so it can't go below that.`);
      const { salesStartAt, salesEndAt, ...rest } = b;
      const set: Partial<typeof ticketTypes.$inferInsert> = { ...rest, updatedAt: at() };
      if (salesStartAt !== undefined) set.salesStartAt = salesStartAt ? new Date(salesStartAt) : null;
      if (salesEndAt !== undefined) set.salesEndAt = salesEndAt ? new Date(salesEndAt) : null;
      const [row] = await tx.update(ticketTypes).set(set).where(eq(ticketTypes.id, tid)).returning();
      return row!;
    });
    return done instanceof Response ? done : c.json(toTicket(done));
  });

  // DELETE /events/:id/tickets/:ticketId: a published event keeps at least one ticket type, as publishing needed one.
  app.delete("/events/:id/tickets/:ticketId", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    const tid = c.req.param("ticketId");
    if (!got || !isUuid(tid)) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const no = ticketsOpen(c, cur);
      if (no) return no;
      // An unknown ticket is 404 before the last-one rule, which is only about one that exists.
      const mine = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.eventId, cur.id));
      if (!mine.some((t) => t.id === tid)) return nothing(c);
      if (cur.status === "published" && mine.length <= 1) return fail(c, 409, "lastTicket", "A published event needs at least one ticket type. Add another before removing this one.");
      const [booked] = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.ticketTypeId, tid)).limit(1);
      const [paying] = await tx.select({ id: payments.id }).from(payments).where(eq(payments.ticketTypeId, tid)).limit(1); // an order made, even unpaid
      if (booked || paying) return fail(c, 409, "hasBookings", "This ticket has had bookings, so it can't be removed.");
      await tx.delete(ticketTypes).where(eq(ticketTypes.id, tid));
      await dropTicket(tx, cur.id, tid, at());
      // A question ticked for it alone then asks nobody (EVENT18).
      if (cur.questions.some((q) => q.tickets?.includes(tid)))
        await tx.update(events).set({ questions: onTickets(cur.questions, new Map(mine.filter((t) => t.id !== tid).map((t) => [t.id, t.id]))), updatedAt: at() }).where(eq(events.id, cur.id));
      return null;
    });
    return done ?? c.body(null, 204);
  });

  // ---------- Coupons (EVENT19; coupons.ts) ----------

  // The host's Admins and the event's lead make, change and stop them, as they do ticket prices, sold or not. A change
  // holds the event for update, which /pay's shared lock waits for, so the uses it counts hold still.
  const couponsOpen = (c: Context<Env>, e: Event) =>
    e.status === "cancelled" ? fail(c, 409, "cancelled", "A cancelled event can't be edited.")
    : stageOf(e, now()) === "past" ? fail(c, 409, "ended", "This event has ended, so its coupons are locked.")
    : null;
  const codeTaken = (c: Context, code: string, on = "") => fail(c, 409, "codeTaken", `${on}You already have ${code} on this event.`);
  // Digits split it too, so a word with a number after it is still seen.
  const badCode = (code: string) => objectionable(code) || objectionable(code.replace(/\d+/g, " "));
  const couponDate = (c: Context) => fail(c, 400, "endInPast", "Pick an end that's still to come.");
  // Ticked for the event's own ticket types only.
  const ownTickets = async (tx: Tx, eventId: string, ticked: string[] | null | undefined) =>
    !ticked || (await tx.$count(ticketTypes, and(eq(ticketTypes.eventId, eventId), inArray(ticketTypes.id, ticked)))) === new Set(ticked).size;
  const ticketsGone = (c: Context) => fail(c, 409, "ticketsChanged", "This event's tickets changed. Pick them again.");
  // Who may, and the switch: the one answer for all of these.
  const couponSeat = async (c: Context<Env>) => {
    const got = await seatOn(c.req.param("id") ?? "", c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!couponsOn) return fail(c, 409, "couponsOff", "Coupons can't be made yet.");
    return got;
  };
  const oneCoupon = async (k: Coupon) => (await toTeamCoupons(db, [k], now()))[0]!;
  // One coupon under those locks: `step` answers its row, a refusal, or null once it's gone.
  const onCoupon = async (c: Context<Env>, step: (tx: Tx, k: Coupon, cur: Event) => Promise<Response | Coupon | null>) => {
    const got = await couponSeat(c);
    if (got instanceof Response) return got;
    const kid = c.req.param("couponId") ?? "";
    if (!isUuid(kid)) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const [k] = await tx.select().from(coupons).where(and(eq(coupons.id, kid), eq(coupons.eventId, cur.id))).for("update");
      return k ? (couponsOpen(c, cur) ?? step(tx, k, cur)) : nothing(c);
    });
    return done instanceof Response ? done : done ? c.json(await oneCoupon(done)) : c.body(null, 204);
  };
  // This date, and with `later` every later one of its series (restOf, locked after it), where the person must have a seat too.
  const couponDates = async (tx: Tx, cur: Event, userId: string, later: boolean) => {
    if (!later) return [cur];
    const dates = await restOf(tx, cur, now());
    for (const d of dates) if (!(await eventAs(tx, d.id, userId, now(), LEAD_TOO))) return null;
    return dates;
  };

  // GET /events/:id/coupons: TeamCoupon each, oldest first; a new date's, made at once, by code.
  app.get("/events/:id/coupons", auth, async (c) => {
    const got = await couponSeat(c);
    if (got instanceof Response) return got;
    return c.json(await toTeamCoupons(db, await db.select().from(coupons).where(eq(coupons.eventId, got.event.id)).orderBy(asc(coupons.createdAt), asc(coupons.code)), now()));
  });

  // POST /events/:id/coupons {NewCoupon}: `later` makes it on the later dates too, all or nothing; a date that refuses is
  // named. Answers this date's.
  app.post("/events/:id/coupons", auth, async (c) => {
    const b = await parse(c, NewCoupon);
    if (!b) return invalid(c);
    const got = await couponSeat(c);
    if (got instanceof Response) return got;
    if (!changeable(got.host)) return closed(c);
    if (badCode(b.code)) return notAllowed(c);
    if (b.endsAt && Date.parse(b.endsAt) <= now()) return couponDate(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const no = couponsOpen(c, cur);
      if (no) return no;
      if (!(await ownTickets(tx, cur.id, b.tickets))) return ticketsGone(c);
      const dates = await couponDates(tx, cur, c.var.user.id, b.later);
      if (!dates) return nothing(c);
      const rows: (typeof coupons.$inferInsert)[] = [];
      for (const d of dates) {
        const here = d.id === cur.id;
        const [k] = here ? [b] : onTickets([b], await sameTickets(tx, cur.id, d.id));
        if (k!.tickets?.length === 0) continue; // a later date without those tickets
        const had = await tx.select({ code: coupons.code }).from(coupons).where(eq(coupons.eventId, d.id));
        const on = here ? "" : `${dayName(d.startsAt)}: `;
        if (had.some((x) => x.code === b.code)) return codeTaken(c, b.code, on);
        if (had.length >= MAX_COUPONS) return fail(c, 409, "tooManyCoupons", `${on}An event can have ${MAX_COUPONS} coupons.`);
        const shift = here || !d.startsAt || !cur.startsAt ? 0 : d.startsAt.getTime() - cur.startsAt.getTime();
        rows.push({
          eventId: d.id, code: b.code, percent: b.percent, offPaise: b.offPaise, uses: b.uses, endsAt: b.endsAt ? new Date(Date.parse(b.endsAt) + shift) : null, tickets: k!.tickets,
          createdBy: c.var.user.id, createdAt: at(), updatedAt: at(),
        });
      }
      const made = await tx.insert(coupons).values(rows).returning();
      return made.find((k) => k.eventId === cur.id)!;
    });
    return done instanceof Response ? done : c.json(await oneCoupon(done), 201);
  });

  // PATCH /events/:id/coupons/:couponId {EditCoupon}: only what's sent changes. Once an order was made on it, its code and
  // what it takes off are fixed, as HQ's payment and any money still to land say them; its uses never go below those used.
  app.patch("/events/:id/coupons/:couponId", auth, async (c) => {
    const b = await parse(c, EditCoupon);
    if (!b) return invalid(c);
    return onCoupon(c, async (tx, k, cur) => {
      const { used, locked: fixed } = (await toTeamCoupons(tx, [k], now()))[0]!;
      const { endsAt, ...set } = { ...b, ...(b.percent !== undefined && { offPaise: null }), ...(b.offPaise !== undefined && { percent: null }) };
      const next = { ...k, ...set };
      if (fixed && (next.code !== k.code || next.percent !== k.percent || next.offPaise !== k.offPaise))
        return fail(c, 409, "couponUsed", "Someone has used this code, so the code and what it takes off can't change. Stop it and make another.");
      if (next.code !== k.code) {
        if (badCode(next.code)) return notAllowed(c);
        if (await tx.$count(coupons, and(eq(coupons.eventId, cur.id), eq(coupons.code, next.code)))) return codeTaken(c, next.code);
      }
      if (b.uses != null && b.uses !== k.uses && b.uses < used) return fail(c, 409, "belowUsed", `${used} ${used === 1 ? "is" : "are"} already used, so it can't go below that.`);
      const ends = endsAt === undefined ? k.endsAt : endsAt ? new Date(endsAt) : null;
      if (ends && ends.getTime() !== k.endsAt?.getTime() && ends.getTime() <= now()) return couponDate(c);
      if (!isDeepStrictEqual(next.tickets, k.tickets) && !(await ownTickets(tx, cur.id, b.tickets))) return ticketsGone(c);
      return (await tx.update(coupons).set({ ...set, endsAt: ends, updatedAt: at() }).where(eq(coupons.id, k.id)).returning())[0]!;
    });
  });

  // POST /events/:id/coupons/:couponId/stop {later?}: nobody new can use it; anyone already paying pays the price on their
  // order. `later` stops the same code on the later dates too.
  app.post("/events/:id/coupons/:couponId/stop", auth, async (c) => {
    const b = await parse(c, StopCoupon);
    if (!b) return invalid(c);
    return onCoupon(c, async (tx, k, cur) => {
      const dates = await couponDates(tx, cur, c.var.user.id, b.later);
      if (!dates) return nothing(c);
      await tx.update(coupons).set({ stoppedAt: at(), updatedAt: at() }).where(and(inArray(coupons.eventId, dates.map((d) => d.id)), eq(coupons.code, k.code), isNull(coupons.stoppedAt)));
      return (await tx.select().from(coupons).where(eq(coupons.id, k.id)))[0]!;
    });
  });

  // POST /events/:id/coupons/:couponId/start: a stopped one again, on this date alone.
  app.post("/events/:id/coupons/:couponId/start", auth, (c) =>
    onCoupon(c, async (tx, k) => {
      if (k.tickets?.length === 0) return fail(c, 409, "noTickets", "Pick a ticket for this coupon first.");
      return (await tx.update(coupons).set({ stoppedAt: null, updatedAt: at() }).where(eq(coupons.id, k.id)).returning())[0]!;
    }),
  );

  // DELETE /events/:id/coupons/:couponId: only one no order was ever made on, as a ticket type.
  app.delete("/events/:id/coupons/:couponId", auth, (c) =>
    onCoupon(c, async (tx, k) => {
      if ((await toTeamCoupons(tx, [k], now()))[0]!.locked) return fail(c, 409, "couponUsed", "Someone has used this code, so it can't be deleted. You can stop it.");
      await tx.delete(coupons).where(eq(coupons.id, k.id));
      return null;
    }),
  );

  // ---------- After the show (EVENT26; after.ts) ----------

  // The host's Admins, and the event's lead while they have a seat. `adding`: closes AFTER_DAYS after the end, as removing
  // never does.
  const afterClosed = (c: Context<Env>, e: Event, adding: boolean) =>
    e.status === "cancelled" ? fail(c, 409, "cancelled", "A cancelled event can't be edited.")
    : !isOver(e, now()) ? fail(c, 409, "notEnded", "This opens once the event has ended.")
    : adding && openUntil(e) <= now() ? fail(c, 409, "tooLate", `You can add to an event for ${AFTER_DAYS} days after it ends. You can still take things off.`)
    : null;

  // GET /events/:id/after: EventAfter.
  app.get("/events/:id/after", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    return afterClosed(c, got.event, false) ?? c.json(await hostAfter(db, got.event, got.host.visibility, now(), got.role === "lead", photosOn));
  });

  // PUT /events/:id/after {setlist?, winners?, nextEventId?}: answers EventAfter.
  app.put("/events/:id/after", auth, async (c) => {
    const b = await parse(c, EditAfter);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, host, cur, role) => {
      const lead = role === "lead";
      const no = afterClosed(c, cur, !!(b.setlist?.length || b.winners?.length || b.nextEventId));
      if (no) return no;
      for (const k of ["setlist", "winners"] as const)
        if (b[k] && !takesOf(cur.category).includes(k)) return fail(c, 409, "notThisKind", `This kind of event doesn't have ${k === "setlist" ? "a setlist" : "winners"} to add.`);
      if (b.nextEventId && !(await mayFollow(tx, cur, host.visibility, b.nextEventId, now(), lead))) return fail(c, 409, "cantFollow", "Pick one of this host's published events that hasn't started and that this page's visitors can open.");
      const { nextEventId, ...typed } = b;
      const [row] = await tx.update(events).set({ after: { ...cur.after, ...typed }, ...(nextEventId !== undefined && { nextEventId }), updatedAt: at() }).where(eq(events.id, cur.id)).returning();
      return { row: row!, host: host.visibility, lead };
    });
    return done instanceof Response ? done : c.json(await hostAfter(db, done.row, done.host, now(), done.lead, photosOn));
  });

  // POST /events/:id/photos: the form's `image`, 4:3 or 3:4, and `agreed` "true", the host's word that everyone clearly shown
  // is OK with it and nobody is under 18. One at a time, PHOTOS_MAX an event. Stored as picture() does. Answers HostPhoto.
  app.post("/events/:id/photos", tooBig, auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!photosOn) return fail(c, 409, "photosOff", "Photos can't be added yet.");
    if (!media) return fail(c, 503, "notSetUp", "Uploads aren't working right now. Try again later.");
    if (!changeable(got.host)) return closed(c);
    const no = afterClosed(c, got.event, true);
    if (no) return no;
    const { image: file, agreed } = (await c.req.parseBody().catch(() => null)) ?? {};
    if (!(file instanceof File)) return invalid(c);
    if (agreed !== "true") return fail(c, 400, "notAgreed", "Confirm that everyone clearly shown is OK with it, and no one is under 18.");
    if (file.size > PHOTO_MAX_BYTES) return fail(c, 413, "tooBig", TOO_BIG);
    const s = await spend([{ key: `photos:${got.event.id}`, ms: DAY, max: PHOTOS_PER_DAY, why: "Too many photos added to this event today. Try again tomorrow." }]);
    if (s.why) return tooMany(c, s.why);
    const image = await contentImage(new Uint8Array(await file.arrayBuffer()), "either");
    if ("error" in image) return badImage(c, image.error, "4:3 or 3:4", "1200 × 900 or 900 × 1200");
    const key = newKey("photos", got.event.id);
    await media.files.put(key, image.bytes, "image/webp");
    const link = linkOf(media, key);
    const unused = () => drop(media, link, "photos", got.event.id);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
      const no = afterClosed(c, cur, true);
      if (no) return no;
      if ((await photosOf(tx, cur.id)).length >= PHOTOS_MAX) return fail(c, 409, "tooManyPhotos", `An event can have ${PHOTOS_MAX} photos. Remove one to add another.`);
      const [row] = await tx.insert(eventPhotos).values({ eventId: cur.id, link, ratio: image.shape === "poster" ? "3:4" : "4:3", tone: image.tone, addedBy: c.var.user.id, addedAt: at() }).returning();
      return row!;
    }).catch(async (e) => {
      await unused();
      throw e;
    });
    if (done instanceof Response) {
      await unused();
      return done;
    }
    return c.json(toHostPhoto(done), 201);
  });

  // DELETE /events/:id/photos/:photoId: whenever, and whatever has become of the event; a reported one too, whose reports
  // stay for staff. Again is the same answer.
  app.delete("/events/:id/photos/:photoId", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    const pid = c.req.param("photoId");
    if (!got || !isUuid(pid)) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => (await removePhoto(tx, cur.id, pid, c.var.user.id, at())) ?? nothing(c));
    if (done instanceof Response) return done;
    await tidyPhoto(db, media, pid);
    return c.body(null, 204);
  });

  // ---------- Acts: other hosts on the event (A1) ----------

  // GET /events/:id/acts: in order, hidden ones marked (`shown` false: the page drops them).
  app.get("/events/:id/acts", auth, async (c) => {
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    return got ? c.json((await actsOf(db, got.event.id)).map(toTeamAct)) : nothing(c);
  });

  // PUT /events/:id/acts: the whole list, in order, until the event starts. Any public live host but this one, and
  // not one that left this event (setActs); the act isn't asked, but on a published event it's told, put on or taken off.
  app.put("/events/:id/acts", auth, async (c) => {
    const b = await parse(c, SetEventActs);
    if (!b) return invalid(c);
    const got = await seatOn(c.req.param("id"), c.var.user.id, LEAD_TOO);
    if (!got) return nothing(c);
    if (!changeable(got.host)) return closed(c);
    // Counted before the locks, so the store is never waited for under them, and given back when nothing was saved.
    const fresh = got.event.status === "published" ? b.hostIds.filter((id) => !b.shown.includes(id)) : [];
    const s = await spend(!fresh.length ? [] : [
      ...fresh.map((id) => ({ key: `putOn:${got.event.id}:${id}:${indiaMidnight(now())}`, ms: DAY, max: PUT_ONS_PER_DAY, why: `You've put the same act on this event ${PUT_ONS_PER_DAY} times today. Try again tomorrow.` })),
      { key: `acts:${got.host.id}`, ms: HOUR, n: fresh.length, max: ACTS_PER_HOUR, why: "Too many acts added in the last hour. Try again later." },
    ]);
    if (s.why) return tooMany(c, s.why);
    let saved = false;
    try {
      // ponytail: PUT /galaxy/hosts/:id/parent locks hosts for update in id order; one racing this can rarely deadlock
      // (Postgres aborts one with 40P01, a 500; saving again works). Add a retry if it's ever seen.
      const done = await locked(c, got, LEAD_TOO, async (tx, _host, cur) => {
        if (cur.status === "cancelled") return fail(c, 409, "cancelled", "A cancelled event can't be edited.");
        if (cur.startsAt && cur.startsAt.getTime() <= now()) return fail(c, 409, "started", "This event has started, so its acts are locked.");
        const set = await setActs(tx, c, cur, b, c.var.user.id, at());
        return set instanceof Response ? set : { ...set, event: cur, acts: await actsOf(tx, cur.id) };
      });
      if (done instanceof Response) return done;
      saved = true;
      tellActs(db, notify, done.event, done);
      return c.json(done.acts.map(toTeamAct));
    } catch (e) {
      if (unlinked(e)) return fail(c, 400, "noHost", "One of those hosts isn't on Orbit.");
      throw e;
    } finally {
      if (!saved) await s.back();
    }
  });

  return app;
}
