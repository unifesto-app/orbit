import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or } from "drizzle-orm";
import { Hono, type Context } from "hono";
import {
  Admit, type CounterStation, DeclineAsk, EditStation, FreeOne, type InTheWay, NewBlock, NewHold, NewSlotAlert, NewStation, type PublicSlots, type SlotAlert, type SlotClaim,
  type SlotHold, slotPrice, SlotScan, type SlotScanResult, type StationRow, VENUE_GONE, type VenueEventAsk, VenueSetup, type VenueDay, type VenueSettings, type VenueWeek, WalkIn, type WalkInPrice, WalkInPriceQuery, type Week,
} from "@orbit/contract";
import { NO_TICKET, ticketIn } from "../bookings.ts";
import type { Db } from "../db/index.ts";
import { events, hosts, payments, slotAlerts, stationClaims, stations, teamRoles, users, venueAsks, venues } from "../db/schema.ts";
import { demoHost, seesDemo } from "../auth/review.ts";
import { fail, invalid, isUuid, maybeSignedIn, type Notify, parse, signedIn, taken, type Env } from "../http.ts";
import type { Razorpay } from "../payments/razorpay.ts";
import { changeable, teamOf } from "../roles/access.ts";
import type { Store } from "../auth/store.ts";
import { type AlertResult, askAlert } from "./alerts.ts";
import { addBlocks, askOut, fullOf, keepsHold, liftBlocks, takenLine, tellAdmins, unitsOn } from "./asks.ts";
import { confirmHold, type Held, type HoldResult, hold, lockHold, SLOT_DAYS, toClaim } from "./hold.ts";
import { dayFrom, door, hours, HOUR, MIN, admitTo, mondayOf, openingOf, openOn, outsideWeek, publicStarts, scanRefusal, stranded, taken as takenAt, timeLabel, walkIn, walkInSpan } from "./rules.ts";

// A Venue's setup and its counter (Orbit flows: Play, "Setting up a venue" and "At the desk"). Admins set the venue up
// and edit it; Admins and Desk (a crew seat on a Venue host) run the counter. Desk never sees a price list, only what
// one walk-in costs (GET …/walk-ins/price).
// The capacity guarantee: a station type's row is locked for update by every write that adds a claim, then its live
// claims are read and the pure rule (rules.ts) decides. Two writes on one station never run side by side.

type Deps = { db: Db; store: Store; notify: Notify; secret: string; razorpay?: Razorpay; now?: () => number };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Row = typeof stationClaims.$inferSelect;
type Station = typeof stations.$inferSelect;
type Venue = typeof venues.$inferSelect;

const IST = 330 * MIN;
// ponytail: a guess (the Play doc sets no number); one venue rarely has more than a dozen kinds.
const MAX_STATIONS = 50;
const iso = (ms: number) => new Date(ms).toISOString();
const isoOrNull = (d: Date | null) => d?.toISOString() ?? null;

// A refusal inside a transaction, said once outside it.
type No = { no: { status: 400 | 404 | 409; error: string; message: string; extra?: object } };
const no = (status: 400 | 404 | 409, error: string, message: string, extra?: object): No => ({ no: { status, error, message, extra } });
const GONE = no(404, "notFound", "There's nothing here.");
const CLOSED = no(409, "hostClosed", "This host can't change anything right now.");
const NO_VENUE = no(409, "noVenue", "Set the venue's address and hours first.");
const said = (c: Context, r: No) => fail(c, r.no.status, r.no.error, r.no.message, r.no.extra);
const nothing = (c: Context) => fail(c, 404, VENUE_GONE.notFound, "There's nothing here.");
// A seat on a venue nobody has set up yet: not the same 404 as no seat, so Station can tell "set it up" from "you're off the team".
const noVenue = (c: Context) => fail(c, 404, VENUE_GONE.noVenue, "This venue isn't set up yet.");
// A hold's refusals, as the player hears them.
const HOLD_NO: Record<Exclude<HoldResult, { ok: true }>["error"], [400 | 401 | 404 | 409 | 429, string, string?]> = {
  signedOut: [401, "You're signed out. Sign in again."],
  notFound: [404, "There's nothing here."],
  hostClosed: [409, "This venue isn't taking bookings right now."],
  badTime: [400, "That time can't be booked. Pick another."],
  badCount: [400, "Pick how many."],
  tooMany: [409, "The venue doesn't have that many."],
  tooOften: [429, "Too many holds here in the last hour. Try again later.", "tooMany"],
  full: [409, "That slot just filled up. Pick another."],
};
const ALERT_NO: Record<Exclude<AlertResult, { ok: true }>["error"], [400 | 404 | 409 | 429, string, string?]> = {
  notFound: HOLD_NO.notFound as [404, string],
  hostClosed: HOLD_NO.hostClosed as [409, string],
  badTime: HOLD_NO.badTime as [400, string],
  badCount: HOLD_NO.badCount as [400, string],
  tooMany: HOLD_NO.tooMany as [409, string],
  tooOften: [429, "You're waiting on 5 slots already. Stop one first.", "tooMany"],
  notFull: [409, "That slot is free. Book it now."],
};
const DAY = 24 * HOUR;
// A hold as its own player reads it (payments/routes.ts too): the ticket only once it's booked.
export const holdOut = (h: Held): SlotHold => ({
  id: h.id, stationId: h.stationId, start: h.startsAt.toISOString(), end: h.endsAt.toISOString(), count: h.count, holdEndsAt: isoOrNull(h.holdEndsAt),
  status: h.status, qr: h.status === "paid" || h.status === "checked_in" ? h.qr : null, code: h.status === "paid" || h.status === "checked_in" ? h.code : null,
});

// "Meera P.": a booking's name as the counter says it.
const shortName = (name: string | null) => {
  const [first, ...rest] = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return first ? (rest.length ? `${first} ${rest.at(-1)![0]!.toUpperCase()}.` : first) : "Someone";
};

const counterStation = (s: Station): CounterStation => ({
  id: s.id, name: s.name, unit: s.unit, tile: s.tile, count: s.count, whole: s.whole, step: s.step as 30 | 60, archived: s.archivedAt !== null,
  charges: s.pricePaise > 0,
});
// A booking just confirmed (free here, paid in payments/routes.ts settle): everyone on the venue's team (Admins and
// Desk) hears of it in Orbit Play Partner, in the caller's transaction, once per claim.
export async function tellTeam(tx: Tx, notify: Notify, claim: Held) {
  const { team, data } = await venueTeam(tx, claim);
  for (const t of team) await notify({ to: { userId: t.id! }, kind: "slotBooked", data, key: claim.id }, tx);
  // And the player, with the code they show at the counter (a paid slot settles while the app may be closed).
  if (claim.userId && claim.code)
    await notify({ to: { userId: claim.userId }, kind: "slotConfirmed", data: { ...data, code: claim.code }, key: `booked:${claim.id}` }, tx);
}
// The player cancelled their own slot (payments/routes.ts): the same team hears of it, once per claim.
export async function tellCancelled(tx: Tx, notify: Notify, claim: Held) {
  const { team, data } = await venueTeam(tx, claim);
  for (const t of team) await notify({ to: { userId: t.id! }, kind: "slotCancelled", data, key: claim.id }, tx);
}
// The venue's team (started, not ended, with an account) and the words about this claim.
async function venueTeam(tx: Tx, claim: Held) {
  const [v] = await tx
    .select({ hostId: hosts.id, hostName: hosts.name, station: stations.name })
    .from(stations)
    .innerJoin(hosts, eq(hosts.id, stations.hostId))
    .where(eq(stations.id, claim.stationId));
  const team = await tx
    .select({ id: teamRoles.userId })
    .from(teamRoles)
    .where(and(eq(teamRoles.hostId, v!.hostId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNotNull(teamRoles.userId), isNull(teamRoles.eventId)));
  const data = { claimId: claim.id, hostId: v!.hostId, hostName: v!.hostName, station: v!.station, start: claim.startsAt.toISOString(), count: claim.count };
  return { team, data };
}

export const stationRow = (s: Station): StationRow => ({
  ...counterStation(s),
  pricePaise: s.pricePaise,
  coopPaise: s.coopPaise,
  offPeak: s.offPeakFrom === null ? null : { from: s.offPeakFrom, to: s.offPeakTo!, weekdays: s.offPeakWeekdays!, pricePaise: s.offPeakPaise! },
  games: s.games,
});

// A half hour on a station that starts on the hour: not a length it sells.
const halfOnHour = (s: Station, hrs: number) => s.step === 60 && !Number.isInteger(hrs);
// What the counter takes for a walk-in of `hrs` from `t`: from its step's start to that many hours on, or to closing.
// walkIn may start it at `t` instead (a station freed early this step); the price stays what the desk was shown. The
// price read and the POST both call this. Null when it isn't a walk-in this station sells: a half hour on an hourly
// station, co-op with no co-op rate, or an amount past what a column holds.
const walkInPrice = (s: Station, week: Week, t: number, hrs: number, cnt: number, coop: boolean) => {
  if (halfOnHour(s, hrs) || (coop && !s.coopPaise)) return null;
  const span = walkInSpan(week, s.step, t, hrs);
  if (!span.ok) return span;
  const pricePaise = slotPrice(stationRow(s), span.start, (span.end - span.start) / HOUR, cnt, coop);
  return pricePaise > 2_147_483_647 ? null : { ok: true as const, pricePaise, end: span.end };
};

export function slotsRoutes({ db, store, notify, secret, razorpay: rz, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());

  // The one place that decides who may touch a venue: Admins of a Venue host, and its Desk seats (role crew).
  const seatOn = async (hostId: string, userId: string) => {
    const t = await teamOf(db, hostId, userId);
    if (!t || t.host.kind !== "venue") return null;
    return { host: t.host, role: t.mine.role === "admin" ? ("admin" as const) : ("desk" as const) };
  };

  // Names for claims: the booker's, and who let them in.
  const names = async (ids: (string | null)[]) => {
    const want = [...new Set(ids.filter((i): i is string => !!i))];
    const rows = want.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, want)) : [];
    return new Map(rows.map((r) => [r.id, r.name]));
  };
  const claimOut = (r: Row, who: Map<string, string | null>): SlotClaim => ({
    id: r.id, stationId: r.stationId, kind: r.kind, status: r.status, count: r.count, start: r.startsAt.toISOString(), end: r.endsAt.toISOString(),
    who: r.userId ? (who.get(r.userId) ?? null) : null, why: r.reason, ...(r.askId ? { event: true as const } : {}), admitted: r.admitted,
    checkedInAt: isoOrNull(r.checkedInAt), checkedInBy: r.checkedInBy ? (who.get(r.checkedInBy) ?? null) : null, releasedAt: isoOrNull(r.releasedAt),
    holdEndsAt: r.status === "held" ? isoOrNull(r.holdEndsAt) : null,
  });
  const oneClaim = async (r: Row) => claimOut(r, await names([r.userId, r.checkedInBy]));

  // A write, in the order of locks every slots write takes: the host (shared) with the person's started seat read again,
  // then the venue row (shared, or for update when its hours change). The station is locked inside `body`. Whatever
  // landed since the first read stands: a suspension, a removed seat.
  const write = async (
    c: Context<Env>,
    hostId: string,
    adminOnly: boolean,
    venueLock: "share" | "update",
    body: (tx: Tx, k: { host: typeof hosts.$inferSelect; venue: Venue | undefined; userId: string }) => Promise<No | { json?: unknown; status?: 200 | 201 | 204; after?: () => Promise<void> }>,
  ) => {
    const userId = c.var.user.id;
    const seat = await seatOn(hostId, userId);
    if (!seat || (adminOnly && seat.role !== "admin")) return nothing(c);
    if (!changeable(seat.host)) return said(c, CLOSED);
    try {
      const done = await db.transaction(async (tx) => {
        const [host] = await tx.select().from(hosts).where(eq(hosts.id, hostId)).for("share");
        const [mine] = await tx
          .select({ role: teamRoles.role })
          .from(teamRoles)
          .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)));
        if (!mine || (adminOnly && mine.role !== "admin")) return GONE;
        if (!changeable(host!)) return CLOSED;
        if (host!.kind !== "venue") return GONE; // a kind change that landed since the first read
        const [venue] = await tx.select().from(venues).where(eq(venues.hostId, hostId)).for(venueLock);
        return body(tx, { host: host!, venue, userId });
      });
      if ("no" in done) return said(c, done);
      await done.after?.();
      return done.status === 204 ? c.body(null, 204) : c.json(done.json, done.status ?? 200);
    } catch (e) {
      // A check the rules should have caught: a refusal, not a 500.
      if (((e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code) === "23514") return invalid(c);
      throw e;
    }
  };

  // A station, locked for update. Every claim write and every count or archive edit goes through here.
  const lockStation = async (tx: Tx, hostId: string, id: string) => {
    if (!isUuid(id)) return undefined;
    const [s] = await tx.select().from(stations).where(and(eq(stations.id, id), eq(stations.hostId, hostId))).for("update");
    return s;
  };
  // The station's claims that can still matter at `from`: a step back covers a walk-in freed earlier in the same step.
  const claimsOf = async (tx: Tx, stationId: string, from: number) =>
    tx
      .select()
      .from(stationClaims)
      .where(and(eq(stationClaims.stationId, stationId), gt(stationClaims.endsAt, new Date(from - HOUR)), or(ne(stationClaims.status, "held"), gt(stationClaims.holdEndsAt, at()))));
  // What a setup change can strand: the venue's live bookings, and its holds for published events (API25), which it can't
  // release (keepsHold). Any other hold it can, so that one isn't here (a station's cut or archive checks it after).
  const liveBookings = async (tx: Tx, hostId: string, only?: string) => {
    const rows = await tx
      .select({ claim: stationClaims, station: stations.name, who: users.name, event: events.title })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .leftJoin(users, eq(users.id, stationClaims.userId))
      .leftJoin(venueAsks, eq(venueAsks.id, stationClaims.askId))
      .leftJoin(events, and(eq(events.id, venueAsks.eventId), keepsHold))
      .where(
        and(
          eq(stations.hostId, hostId),
          only ? eq(stations.id, only) : undefined,
          or(eq(stationClaims.kind, "booking"), isNotNull(events.id)),
          gt(stationClaims.endsAt, at()),
          or(inArray(stationClaims.status, ["paid", "checked_in"]), and(eq(stationClaims.status, "held"), gt(stationClaims.holdEndsAt, at()))),
        ),
      );
    return rows;
  };
  type Live = Awaited<ReturnType<typeof liveBookings>>;
  // As the rules read them: an event's hold stands in the way as a booking does.
  const asBookings = (live: Map<string, Live[number]>) => [...live.values()].map((r) => ({ ...toClaim(r.claim), kind: "booking" as const }));
  // "3 bookings need more stations than that. Cancel and refund them first: Meera P., 3 × Gaming PC, 7:30 to 10:30 PM; …"
  // An event's hold is named by its title. The venue can't cancel an event, so the line says who can; with no booking
  // among them it answers eventHold, as a client may add who refunds a booking to inTheWay.
  const inTheWay = (rows: Live, why: string) => {
    const n = rows.length;
    const line = (r: Live[number]) => `${r.event ?? shortName(r.who)}, ${r.claim.count} × ${r.station}, ${timeLabel(r.claim.startsAt.getTime())} to ${timeLabel(r.claim.endsAt.getTime())}`;
    const list = rows.slice(0, 3).map(line).join("; ") + (n > 3 ? `, and ${n - 3} more` : "");
    const bookings: InTheWay[] = rows.map((r) => ({
      id: r.claim.id, stationId: r.claim.stationId, who: r.event ?? r.who, count: r.claim.count, start: r.claim.startsAt.toISOString(), end: r.claim.endsAt.toISOString(),
    }));
    const e = new Set(rows.flatMap((r) => r.claim.askId ?? [])).size; // events: one may hold several stations
    if (e) {
      const b = rows.filter((r) => !r.claim.askId).length;
      const live = `${e} live event${e === 1 ? "" : "s"}`;
      return b
        ? no(409, "inTheWay", `${b} booking${b === 1 ? "" : "s"} and ${live} need ${why}. Cancel and refund each booking, and ask each event's host or Orbit to cancel it first: ${list}.`, { bookings })
        : no(409, "eventHold", `${live} need${e === 1 ? "s" : ""} ${why}. Ask ${e === 1 ? "its host or Orbit to cancel it" : "their hosts or Orbit to cancel them"} first: ${list}.`, { bookings });
    }
    return no(409, "inTheWay", `${n} booking${n === 1 ? " needs" : "s need"} ${why}. Cancel and refund ${n === 1 ? "it" : "them"} first: ${list}.`, { bookings });
  };
  const byId = (rows: Live) => new Map(rows.map((r) => [r.claim.id, r]));

  const settingsOf = async (hostId: string): Promise<VenueSettings | null> => {
    const [v] = await db.select().from(venues).where(eq(venues.hostId, hostId));
    if (!v) return null;
    const list = await db.select().from(stations).where(eq(stations.hostId, hostId)).orderBy(asc(stations.createdAt), asc(stations.id));
    return {
      hostId, address: v.address, area: v.area, lat: v.lat, lng: v.lng, placeId: v.placeId, deskPhone: v.deskPhone, week: v.week,
      cutoffMinutes: v.cutoffMinutes, logsWalkIns: v.logsWalkIns, stations: list.map(stationRow),
    };
  };

  // ---------- Admin setup ----------

  // PUT /venues/:hostId: the address, desk phone and weekly hours. Hours that would leave a live booking outside them are
  // refused, naming the bookings, and so for a published event it holds, unless its hold was outside the hours already.
  app.put("/venues/:hostId", auth, async (c) => {
    const b = await parse(c, VenueSetup);
    if (!b) return invalid(c);
    const hostId = c.req.param("hostId");
    for (let tries = 0; ; tries++) {
      try {
        let created = false;
        const r = await write(c, hostId, true, "update", async (tx, { venue }) => {
          const fields = { address: b.address, area: b.area, lat: b.lat, lng: b.lng, placeId: b.placeId ?? null, deskPhone: b.deskPhone, week: b.week, cutoffMinutes: b.cutoffMinutes, logsWalkIns: b.logsWalkIns };
          if (!venue) {
            created = true;
            await tx.insert(venues).values({ hostId, ...fields, createdAt: at(), updatedAt: at() });
          } else {
            if (JSON.stringify(venue.week) !== JSON.stringify(b.week)) {
              const live = byId(await liveBookings(tx, hostId));
              const already = new Set(outsideWeek(asBookings(live), venue.week, now()).map((o) => o.id));
              const out = outsideWeek(asBookings(live), b.week, now()).filter((o) => live.get(o.id)!.event === null || !already.has(o.id));
              if (out.length) return inTheWay(out.map((o) => live.get(o.id)!), "the old hours");
            }
            await tx.update(venues).set({ ...fields, updatedAt: at() }).where(eq(venues.hostId, hostId));
          }
          return {};
        });
        if (r.status !== 200) return r;
        return c.json(await settingsOf(hostId), created ? 201 : 200);
      } catch (e) {
        // Two first saves met on the same row: the second now finds it and updates.
        if (taken(e) && tries < 1) continue;
        throw e;
      }
    }
  });

  // GET /venues/:hostId: Admins only (it holds the prices).
  app.get("/venues/:hostId", auth, async (c) => {
    const seat = await seatOn(c.req.param("hostId"), c.var.user.id);
    if (seat?.role !== "admin") return nothing(c);
    const out = await settingsOf(seat.host.id);
    return out ? c.json(out) : noVenue(c);
  });

  // POST /venues/:hostId/stations: gaming starts every 30 minutes and is booked by the seat; sports starts on the hour and
  // is booked whole (Play). Coop and games are gaming's.
  app.post("/venues/:hostId/stations", auth, async (c) => {
    const b = await parse(c, NewStation);
    if (!b) return invalid(c);
    return write(c, c.req.param("hostId"), true, "share", async (tx, { host, venue }) => {
      if (!venue) return NO_VENUE;
      const [n] = await tx.select({ n: count() }).from(stations).where(and(eq(stations.hostId, host.id), isNull(stations.archivedAt)));
      if (n!.n >= MAX_STATIONS) return no(409, "tooMany", `A venue can have ${MAX_STATIONS} kinds. Archive one first.`);
      const gaming = b.tile === "gaming";
      const [s] = await tx
        .insert(stations)
        .values({
          hostId: host.id, name: b.name, unit: b.unit, tile: b.tile, count: b.count, whole: !gaming, step: gaming ? 30 : 60, pricePaise: b.pricePaise,
          coopPaise: gaming ? (b.coopPaise ?? null) : null, games: gaming ? (b.games || null) : null,
          offPeakFrom: b.offPeak?.from ?? null, offPeakTo: b.offPeak?.to ?? null, offPeakWeekdays: b.offPeak?.weekdays ?? null, offPeakPaise: b.offPeak?.pricePaise ?? null,
          createdAt: at(), updatedAt: at(),
        })
        .returning();
      return { json: stationRow(s!), status: 201 };
    });
  });

  // PATCH /venues/:hostId/stations/:stationId: fewer stations, or archiving, is refused while bookings or an event's hold need them.
  app.patch("/venues/:hostId/stations/:stationId", auth, async (c) => {
    const b = await parse(c, EditStation);
    if (!b) return invalid(c);
    return write(c, c.req.param("hostId"), true, "share", async (tx, { host }) => {
      const s = await lockStation(tx, host.id, c.req.param("stationId"));
      if (!s) return GONE;
      const gaming = s.tile === "gaming";
      const price = b.pricePaise ?? s.pricePaise;
      const stored = s.offPeakFrom === null ? null : { from: s.offPeakFrom, to: s.offPeakTo!, weekdays: s.offPeakWeekdays!, pricePaise: s.offPeakPaise! };
      const off = b.offPeak === undefined ? stored : b.offPeak;
      if (off && off.pricePaise >= price) return no(400, "invalid", "Off-peak is cheaper than the price an hour.");
      const cnt = b.count ?? s.count;
      const archiving = b.archived === true && s.archivedAt === null;
      if (cnt < s.count || archiving) {
        const live = byId(await liveBookings(tx, host.id, s.id));
        const out = stranded(asBookings(live), s.id, archiving ? 0 : cnt, now());
        if (out.length) return inTheWay(out.map((o) => live.get(o.id)!), archiving ? "this station kind" : `more than ${cnt}`);
        // Any other hold, a draft's or an archived host's (B51), counts with them: the venue said yes to it, and can let it go in Events, not here.
        const held = (await tx.select().from(stationClaims).where(and(eq(stationClaims.stationId, s.id), isNotNull(stationClaims.askId), eq(stationClaims.status, "paid"), gt(stationClaims.endsAt, at()))))
          .map(toClaim);
        if (held.length) {
          const mine = [...held, ...[...live.values()].filter((r) => !r.claim.askId).map((r) => toClaim(r.claim))];
          const need = (t: number) => mine.filter((x) => x.start <= t && t < x.end).reduce((n, x) => n + x.count, 0);
          if (archiving || mine.some((x) => need(Math.max(x.start, now())) > cnt))
            return no(409, "eventHold", archiving ? "An event is held on this station. Let it go in Events first." : `An event held here needs more than ${cnt} then. Let it go in Events first.`);
        }
      }
      const [row] = await tx
        .update(stations)
        .set({
          name: b.name ?? s.name, unit: b.unit ?? s.unit, count: cnt, pricePaise: price,
          coopPaise: gaming ? (b.coopPaise === undefined ? s.coopPaise : b.coopPaise) : null,
          games: gaming ? (b.games === undefined ? s.games : b.games || null) : null,
          offPeakFrom: off?.from ?? null, offPeakTo: off?.to ?? null, offPeakWeekdays: off?.weekdays ?? null, offPeakPaise: off?.pricePaise ?? null,
          archivedAt: b.archived === undefined ? s.archivedAt : b.archived ? (s.archivedAt ?? at()) : null,
          updatedAt: at(),
        })
        .where(eq(stations.id, s.id))
        .returning();
      return { json: stationRow(row!) };
    });
  });

  // ---------- Counter ----------

  type Opening = ReturnType<typeof hours>;
  const openingOut = (h: Opening): VenueDay["opening"] => ({ day: iso(h.day), opens: iso(h.opens), closes: iso(h.closes), state: h.state });
  const stationsOf = (hostId: string) => db.select().from(stations).where(eq(stations.hostId, hostId)).orderBy(asc(stations.createdAt), asc(stations.id));
  // The venue's claims touching [from, to), soonest first. A lapsed hold is nobody's: left out whole.
  const claimsIn = async (hostId: string, from: number, to: number) =>
    to > from
      ? (
          await db
            .select({ claim: stationClaims })
            .from(stationClaims)
            .innerJoin(stations, eq(stations.id, stationClaims.stationId))
            .where(
              and(
                eq(stations.hostId, hostId),
                lt(stationClaims.startsAt, new Date(to)),
                gt(stationClaims.endsAt, new Date(from)),
                or(ne(stationClaims.status, "held"), gt(stationClaims.holdEndsAt, at())),
              ),
            )
            .orderBy(asc(stationClaims.startsAt), asc(stationClaims.id))
        ).map((r) => r.claim)
      : [];

  // GET /venues/:hostId/day: the opening that holds `at` (now unless given). No price anywhere: Desk reads it.
  app.get("/venues/:hostId/day", auth, async (c) => {
    const seat = await seatOn(c.req.param("hostId"), c.var.user.id);
    if (!seat) return nothing(c);
    const [venue] = await db.select().from(venues).where(eq(venues.hostId, seat.host.id));
    if (!venue) return noVenue(c);
    const q = c.req.query("at");
    const when = q === undefined ? now() : Date.parse(q);
    if (!Number.isFinite(when) || when < Date.UTC(2000, 0, 1) || when > Date.UTC(2100, 0, 1)) return invalid(c);
    const h = hours(venue.week, when);
    const list = await stationsOf(seat.host.id);
    const claims = await claimsIn(seat.host.id, h.opens, h.closes);
    const rule = claims.map(toClaim);
    const free: VenueDay["free"] = {};
    for (const s of list) {
      free[s.id] = [];
      // The step now is in reads from now, as a walk-in does: a station freed early this step is free again.
      for (let t = h.opens; t < h.closes; t += 30 * MIN) free[s.id]!.push({ at: iso(t), free: takenAt(rule, s, t <= now() && now() < t + 30 * MIN ? now() : t, now()).free });
    }
    const who = await names(claims.flatMap((r) => [r.userId, r.checkedInBy]));
    const out: VenueDay = {
      opening: openingOut(h),
      logsWalkIns: venue.logsWalkIns,
      stations: list.map(counterStation),
      claims: claims.map((r) => claimOut(r, who)),
      free,
    };
    return c.json(out);
  });

  // GET /venues/:hostId/week?from=YYYY-MM-DD: seven openings from that day (now's Monday unless given), in one read. A
  // claim sits on the opening it's in, so 1 AM is on the day that opened.
  app.get("/venues/:hostId/week", auth, async (c) => {
    const seat = await seatOn(c.req.param("hostId"), c.var.user.id);
    if (!seat) return nothing(c);
    const [venue] = await db.select().from(venues).where(eq(venues.hostId, seat.host.id));
    if (!venue) return noVenue(c);
    const today = hours(venue.week, now()).day;
    const q = c.req.query("from");
    const from = q === undefined ? mondayOf(today) : dayFrom(q);
    if (from === null || from < Date.UTC(2000, 0, 1) || from > Date.UTC(2100, 0, 1)) return invalid(c);
    const open = Array.from({ length: 7 }, (_, i) => openingOf(venue.week, from + i * DAY, now()));
    const list = await stationsOf(seat.host.id);
    const claims = await claimsIn(seat.host.id, open[0]!.opens, Math.max(...open.map((h) => h.closes))) /* a closed last day closes before the night before does */;
    const who = await names(claims.flatMap((r) => [r.userId, r.checkedInBy]));
    const out: VenueWeek = {
      today: iso(today),
      stations: list.map(counterStation),
      days: open.map((h) => ({
        opening: openingOut(h),
        claims: h.closes > h.opens ? claims.filter((r) => r.startsAt.getTime() < h.closes && r.endsAt.getTime() > h.opens).map((r) => claimOut(r, who)) : [],
      })),
    };
    return c.json(out);
  });

  // A walk-in or block that starts at the step `ref` is in, as the rules say, under the station's lock.
  const place = async (tx: Tx, host: typeof hosts.$inferSelect, venue: Venue | undefined, stationId: string, ref: number, hrs: number, cnt: number) => {
    if (!venue) return GONE;
    const s = await lockStation(tx, host.id, stationId);
    if (!s || s.archivedAt) return GONE;
    if (halfOnHour(s, hrs)) return no(400, "invalid", "Check what you typed and try again.");
    const claims = (await claimsOf(tx, s.id, ref)).map(toClaim);
    const fit = walkIn(claims, venue.week, { id: s.id, step: s.step as 30 | 60, count: s.count }, ref, hrs, cnt, now());
    return fit.ok ? { s, start: fit.start, end: fit.end } : no(409, "noRoom", fit.line);
  };

  // GET /venues/:hostId/walk-ins/price?stationId&hours&count&coop: what the counter takes for that walk-in now, for any
  // seat (Desk too: one amount, no price list). Room isn't checked here; the POST does that under the lock.
  app.get("/venues/:hostId/walk-ins/price", auth, async (c) => {
    const seat = await seatOn(c.req.param("hostId"), c.var.user.id);
    if (!seat) return nothing(c);
    const [venue] = await db.select().from(venues).where(eq(venues.hostId, seat.host.id));
    if (!venue) return noVenue(c);
    const q = WalkInPriceQuery.safeParse(c.req.query());
    if (!q.success) return invalid(c);
    const [s] = await db.select().from(stations).where(and(eq(stations.id, q.data.stationId), eq(stations.hostId, seat.host.id)));
    if (!s || s.archivedAt) return nothing(c);
    const p = walkInPrice(s, venue.week, now(), q.data.hours, q.data.count, q.data.coop ?? false);
    if (!p) return invalid(c);
    return p.ok ? c.json({ pricePaise: p.pricePaise, end: iso(p.end) } satisfies WalkInPrice) : fail(c, 409, "noRoom", p.line);
  });

  // POST /venues/:hostId/walk-ins: someone at the counter, from the current step. What they paid is kept (cashPaise),
  // worked out here; the reply has no money in it. Sent the amount the sheet showed, a different one now (the clock
  // crossed off-peak or closing, an Admin changed the price) is refused with the new one, and nothing is kept.
  app.post("/venues/:hostId/walk-ins", auth, async (c) => {
    const b = await parse(c, WalkIn);
    if (!b) return invalid(c);
    return write(c, c.req.param("hostId"), false, "share", async (tx, { host, venue, userId }) => {
      const t = now();
      const p = await place(tx, host, venue, b.stationId, t, b.hours, b.count);
      if ("no" in p) return p;
      const cash = walkInPrice(p.s, venue!.week, t, b.hours, b.count, b.coop ?? false);
      if (!cash || !cash.ok) return no(400, "invalid", "Check what you typed and try again.");
      if (b.pricePaise !== undefined && b.pricePaise !== cash.pricePaise)
        return no(409, "priceChanged", "The price just changed. Check it and tap again.", { pricePaise: cash.pricePaise });
      const [row] = await tx
        .insert(stationClaims)
        .values({
          stationId: p.s.id, kind: "walkin", status: "checked_in", count: b.count, startsAt: new Date(p.start), endsAt: new Date(p.end), admitted: b.count,
          cashPaise: cash.pricePaise,
          checkedInAt: at(), checkedInBy: userId, createdBy: userId, createdAt: at(), updatedAt: at(),
        })
        .returning();
      return { json: await oneClaim(row!), status: 201 };
    });
  });

  // POST /venues/:hostId/walk-ins/free: the minus. The latest walk-in on now ends now; of several, one splits off.
  app.post("/venues/:hostId/walk-ins/free", auth, async (c) => {
    const b = await parse(c, FreeOne);
    if (!b) return invalid(c);
    return write(c, c.req.param("hostId"), false, "share", async (tx, { host }) => {
      const s = await lockStation(tx, host.id, b.stationId);
      if (!s) return GONE;
      const t = now();
      const w = (await claimsOf(tx, s.id, t))
        .filter((r) => r.kind === "walkin" && r.status === "checked_in" && r.startsAt.getTime() <= t && t < r.endsAt.getTime())
        .sort((a, z) => z.startsAt.getTime() - a.startsAt.getTime())[0];
      if (!w) return no(409, "nothingToFree", "No walk-in is on that station now.");
      const one = { ...w, count: 1, admitted: 1 };
      if (w.count > 1) await tx.update(stationClaims).set({ count: w.count - 1, admitted: Math.min(w.admitted, w.count - 1), updatedAt: at() }).where(eq(stationClaims.id, w.id));
      // Added this very moment: it can't end at its own start (a claim ends after it starts), so freed before it began
      // it simply goes, and the reply is the claim as it was, one of it.
      if (w.startsAt.getTime() >= t) {
        if (w.count === 1) await tx.delete(stationClaims).where(eq(stationClaims.id, w.id));
        return { json: await oneClaim(one) };
      }
      if (w.count === 1) {
        const [row] = await tx.update(stationClaims).set({ status: "freed", endsAt: at(), updatedAt: at() }).where(eq(stationClaims.id, w.id)).returning();
        return { json: await oneClaim(row!) };
      }
      // The piece split off carries no cash: it stays on the walk-in it came from, so a minus never moves the week's takings.
      const { id: _id, ...rest } = one;
      const [row] = await tx.insert(stationClaims).values({ ...rest, cashPaise: null, status: "freed", endsAt: at(), updatedAt: at() }).returning();
      return { json: await oneClaim(row!) };
    });
  });

  // POST /venues/:hostId/blocks: a venue holds stations back for its own use (Play decision 16). Checked as a walk-in is,
  // from the current step, or from a start on the station's grid in the future.
  app.post("/venues/:hostId/blocks", auth, async (c) => {
    const b = await parse(c, NewBlock);
    if (!b) return invalid(c);
    return write(c, c.req.param("hostId"), false, "share", async (tx, { host, venue, userId }) => {
      let ref = now();
      if (b.start) {
        const s = await lockStation(tx, host.id, b.stationId);
        if (!s) return GONE;
        ref = Date.parse(b.start);
        if (ref <= now() || (ref + IST) % (s.step * MIN) !== 0) return no(400, "invalid", "Check what you typed and try again.");
      }
      const p = await place(tx, host, venue, b.stationId, ref, b.hours, b.count);
      if ("no" in p) return p;
      const [row] = await tx
        .insert(stationClaims)
        .values({
          stationId: p.s.id, kind: "block", status: "paid", count: b.count, startsAt: new Date(p.start), endsAt: new Date(p.end), reason: b.why,
          createdBy: userId, createdAt: at(), updatedAt: at(),
        })
        .returning();
      return { json: await oneClaim(row!), status: 201 };
    });
  });

  // A claim of this venue, read before its station is locked, and read again under the lock by the caller.
  const stationOf = async (hostId: string, claimId: string) => {
    if (!isUuid(hostId) || !isUuid(claimId)) return null;
    const [r] = await db
      .select({ stationId: stationClaims.stationId })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .where(and(eq(stationClaims.id, claimId), eq(stations.hostId, hostId)));
    return r?.stationId ?? null;
  };
  const claimUnder = async (tx: Tx, stationId: string, claimId: string) =>
    (await tx.select().from(stationClaims).where(and(eq(stationClaims.id, claimId), eq(stationClaims.stationId, stationId))))[0];

  // DELETE /venues/:hostId/blocks/:claimId: one not started goes; one started ends now.
  app.delete("/venues/:hostId/blocks/:claimId", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    const sid = await stationOf(hostId, claimId);
    if (!sid) return nothing(c);
    return write(c, hostId, false, "share", async (tx, { host }) => {
      if (!(await lockStation(tx, host.id, sid))) return GONE;
      const r = await claimUnder(tx, sid, claimId);
      if (!r || r.kind !== "block" || r.status !== "paid" || r.endsAt.getTime() <= now()) return GONE;
      if (r.askId) return no(409, "eventHold", "This is held for an event. An Admin can let it go in Events.");
      // ponytail: one starting this very moment goes too: it can't end at its own start.
      if (r.startsAt.getTime() >= now()) await tx.delete(stationClaims).where(eq(stationClaims.id, r.id));
      else await tx.update(stationClaims).set({ status: "ended", endsAt: at(), updatedAt: at() }).where(eq(stationClaims.id, r.id));
      return { status: 204 };
    });
  });

  // What a ticket at the counter can be. A refunded or released booking is found too, so the desk is told why it won't
  // let them in.
  const TICKETED: Row["status"][] = ["paid", "checked_in", "refunded", "released"];
  const ticketed = (r: Row | undefined) => r?.kind === "booking" && TICKETED.includes(r.status);
  // Have `total` of a booking in (admitTo), its station locked by the caller. The first time and who stay. Undefined when
  // its player's account was deleted meanwhile: that refunds and releases without the station's lock (auth/deletion.ts).
  const letIn = async (tx: Tx, r: Row, total: number, userId: string) => {
    const { admitted } = admitTo(toClaim(r), total, now(), userId);
    // ponytail: counting nobody in checks nobody in: it stays releasable as a no-show until someone is.
    if (admitted === 0) return r;
    const [row] = await tx
      .update(stationClaims)
      .set({ admitted, status: "checked_in", checkedInAt: r.checkedInAt ?? at(), checkedInBy: r.checkedInBy ?? userId, updatedAt: at() })
      .where(and(eq(stationClaims.id, r.id), inArray(stationClaims.status, ["paid", "checked_in"])))
      .returning();
    return row;
  };

  // POST /venues/:hostId/check-in/scan {text}: a slot ticket's QR or code. One, or a station booked whole, is in on the
  // scan; several ask how many are here, and admit takes the count. Always 200 with a result; a refusal names nobody.
  app.post("/venues/:hostId/check-in/scan", auth, async (c) => {
    const b = await parse(c, SlotScan);
    if (!b) return invalid(c);
    const hostId = c.req.param("hostId");
    if (!isUuid(hostId)) return nothing(c);
    const k = ticketIn(b.text);
    // Only where the claim is: the row read again under its station's lock decides.
    const [found] = k
      ? await db
          .select({ id: stationClaims.id, stationId: stationClaims.stationId, hostId: stations.hostId })
          .from(stationClaims)
          .innerJoin(stations, eq(stations.id, stationClaims.stationId))
          .where(and("qr" in k ? eq(stationClaims.qr, k.qr) : eq(stationClaims.code, k.code), eq(stationClaims.kind, "booking"), inArray(stationClaims.status, TICKETED)))
      : [];
    return write(c, hostId, false, "share", async (tx, { host, userId }) => {
      const say = (json: SlotScanResult) => ({ json });
      const unknown = say({ result: "unknown", message: NO_TICKET });
      if (!found) return unknown;
      if (found.hostId !== host.id) return say({ result: "wrongVenue", message: "This booking is for another venue." });
      const s = await lockStation(tx, host.id, found.stationId);
      const r = s && (await claimUnder(tx, s.id, found.id));
      if (!r || !ticketed(r)) return unknown;
      const why = scanRefusal(toClaim(r), now());
      if (why) {
        const when = why.error === "early" ? r.startsAt : why.error === "released" ? r.releasedAt : why.error === "ended" ? r.endsAt : null;
        return say({ result: why.error, message: why.message, ...(when && { at: when.toISOString() }) });
      }
      if (r.admitted >= r.count) return say({ result: "already", claim: await oneClaim(r) });
      if (r.count > 1 && !s.whole) return say({ result: "ask", claim: await oneClaim(r) });
      const row = await letIn(tx, r, r.count, userId);
      return row ? say({ result: "in", claim: await oneClaim(row) }) : unknown;
    });
  });

  // POST /venues/:hostId/claims/:claimId/admit: the desk's count of who is here, after the scan or from the day. The
  // same total twice changes nothing.
  app.post("/venues/:hostId/claims/:claimId/admit", auth, async (c) => {
    const b = await parse(c, Admit);
    if (!b) return invalid(c);
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    const sid = await stationOf(hostId, claimId);
    if (!sid) return nothing(c);
    return write(c, hostId, false, "share", async (tx, { host, userId }) => {
      if (!(await lockStation(tx, host.id, sid))) return GONE;
      const r = await claimUnder(tx, sid, claimId);
      if (!r || !ticketed(r)) return GONE;
      const why = scanRefusal(toClaim(r), now());
      if (why) return no(409, why.error, why.message);
      const row = await letIn(tx, r, b.total, userId);
      return row ? { json: await oneClaim(row) } : GONE;
    });
  });

  // POST /venues/:hostId/claims/:claimId/release: a no-show let go 15 minutes after the start. No refund; they're told.
  app.post("/venues/:hostId/claims/:claimId/release", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    const sid = await stationOf(hostId, claimId);
    if (!sid) return nothing(c);
    return write(c, hostId, false, "share", async (tx, { host, userId }) => {
      if (!(await lockStation(tx, host.id, sid))) return GONE;
      const r = await claimUnder(tx, sid, claimId);
      if (!r || r.kind !== "booking") return GONE;
      // A retried tap on one already released answers as the first did, and tells nobody twice.
      if (r.status === "released") return { json: await oneClaim(r) };
      if (r.status === "checked_in" || r.admitted > 0) return no(409, "here", "They've checked in.");
      if (r.status !== "paid") return no(409, "notOpen", "That booking can't be released.");
      const d = door(toClaim(r), now());
      if (d !== "noShow") {
        if (d === "missed") return no(409, "notOpen", "That booking can't be released.");
        return no(409, "tooEarly", "A booking can be released 15 minutes after it starts.");
      }
      const [row] = await tx
        .update(stationClaims)
        .set({ status: "released", releasedAt: at(), releasedBy: userId, updatedAt: at() })
        .where(eq(stationClaims.id, r.id))
        .returning();
      return {
        json: await oneClaim(row!),
        after: async () => {
          if (r.userId) await notify({ to: { userId: r.userId }, kind: "slotReleased", data: { claimId: r.id, hostId, hostName: host.name, start: r.startsAt.toISOString() } });
        },
      };
    });
  });

  // ---------- Players ----------

  // Whether money may still land on a hold of theirs at this venue that isn't booked, live or run out (it books late if
  // the slot is free): an attempt open at Razorpay (a UPI request unanswered), or taken and not settled yet. An order alone
  // says nothing: checkout closed unpaid leaves one too, so Razorpay is asked. Orders over an hour old aren't: a hold
  // takes them for 10 minutes, and Razorpay fails an abandoned attempt about 10 after that.
  const payOpen = async (hostId: string, userId: string): Promise<"no" | "open" | "unknown" | "tooMany"> => {
    if (!rz) return "no";
    const orders = await db
      .select({ id: payments.razorpayOrderId })
      .from(payments)
      .innerJoin(stationClaims, eq(stationClaims.id, payments.claimId))
      .where(
        and(
          eq(payments.userId, userId), eq(payments.hostId, hostId), eq(stationClaims.status, "held"),
          inArray(payments.status, ["created", "failed", "expired"]), gte(payments.createdAt, new Date(now() - HOUR)),
        ),
      );
    if (!orders.length) return "no";
    if ((await store.incr(`holdask:${userId}`, MIN)) > 10) return "tooMany";
    // 5 seconds: the app gives up on a request at 15, and a hold made after that is one it never sees.
    const tried = await Promise.all(orders.map((o) => rz.orderPayments(o.id, 5_000))).catch((e: Error) => (console.error("[slots] hold", e.message), null));
    if (!tried) return "unknown";
    return tried.flat().some((x) => x.status === "created" || x.status === "authorized" || x.status === "captured") ? "open" : "no";
  };

  // POST /venues/:hostId/holds: any signed-in person holds a slot for 10 minutes while they pay (hold.ts). No seat needed.
  // It ends their other hold here, so not while that one may still be paid: the money would come back, or book a second slot.
  // ponytail: asked before hold()'s locks, so a payment started on another phone in that moment slips through (as before
  // this check: refunded or booked); asking Razorpay under them would hold up the station.
  app.post("/venues/:hostId/holds", auth, async (c) => {
    const hostId = c.req.param("hostId");
    if (!isUuid(hostId)) return nothing(c);
    const b = await parse(c, NewHold);
    if (!b) return invalid(c);
    const paying = await payOpen(hostId, c.var.user.id);
    if (paying === "tooMany") return fail(c, 429, "tooMany", "Too many tries. Wait a minute.");
    if (paying === "unknown") return fail(c, 502, "paymentsDown", "We couldn't check your last payment here. Try again in a minute.");
    if (paying === "open") return fail(c, 409, "payOpen", "Your last payment here is still open. You can hold another time once it settles, usually within 10 minutes.");
    const r = await hold(db, { hostId, stationId: b.stationId, userId: c.var.user.id, start: Date.parse(b.start), hours: b.hours, count: b.count }, now());
    if (!r.ok) {
      const [status, message, error = r.error] = HOLD_NO[r.error];
      return fail(c, status, error, message);
    }
    return c.json(holdOut(r.claim), 201);
  });

  // POST /venues/:hostId/holds/:claimId/confirm: the player's own hold becomes a booking with its ticket, when the slot
  // is free (₹0). A paid one answers 402 with the total and changes nothing: it's paid through checkout (X2), whose
  // webhook calls the same confirmHold. A lapsed hold confirms if the slot is still free (hold.ts); one they let go (or
  // Galaxy released) is refused here: they hold again. A retry on one already confirmed answers as the first did, and
  // tells nobody twice. The venue's team hears in the same transaction as the booking.
  app.post("/venues/:hostId/holds/:claimId/confirm", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    if (!isUuid(hostId) || !isUuid(claimId)) return nothing(c);
    const r = await db.transaction(async (tx) => {
      const k = await lockHold(tx, claimId, { userId: c.var.user.id, hostId });
      if (!k || k.claim.kind !== "booking") return GONE;
      if (k.claim.status === "paid") return { claim: k.claim };
      if (k.claim.status !== "held") return no(409, "notHeld", "That hold can't be booked any more.");
      if (k.claim.releasedAt) return no(409, "letGo", "That hold was let go. Hold it again.");
      const c0 = k.claim;
      // ponytail: a hold doesn't record co-op, so it's priced solo per station; store it on the hold when co-op booking lands.
      const totalPaise = slotPrice(stationRow(k.station), c0.startsAt.getTime(), (c0.endsAt.getTime() - c0.startsAt.getTime()) / HOUR, c0.count);
      if (totalPaise > 0) return { totalPaise };
      const done = await confirmHold(tx, claimId, now());
      if (!done.ok) return done.error === "full" ? no(409, "full", HOLD_NO.full[1]) : no(409, "notHeld", "That hold can't be booked any more.");
      await tellTeam(tx, notify, done.claim);
      return { claim: done.claim };
    });
    if ("no" in r) return said(c, r);
    if ("totalPaise" in r) return c.json({ error: "paymentNeeded", message: "This slot needs paying for.", totalPaise: r.totalPaise }, 402);
    return c.json(holdOut(r.claim));
  });

  // DELETE /venues/:hostId/holds/:claimId: the player lets go of their live hold. It ends now and stops counting, marked
  // released (so the free confirm refuses it); the row stays for Galaxy and history.
  app.delete("/venues/:hostId/holds/:claimId", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const claimId = c.req.param("claimId");
    if (!isUuid(hostId) || !isUuid(claimId)) return nothing(c);
    const me = c.var.user.id;
    const ended = await db.transaction(async (tx) => {
      const k = await lockHold(tx, claimId, { userId: me, hostId });
      if (!k || k.claim.kind !== "booking" || k.claim.status !== "held" || k.claim.holdEndsAt! <= at()) return false;
      await tx.update(stationClaims).set({ holdEndsAt: at(), releasedAt: at(), releasedBy: me, updatedAt: at() }).where(eq(stationClaims.id, claimId));
      return true;
    });
    return ended ? c.body(null, 204) : nothing(c);
  });

  // POST /venues/:hostId/alerts: "Hear if it frees up" on a slot full for them now (alerts.ts). Asking twice is one ask.
  app.post("/venues/:hostId/alerts", auth, async (c) => {
    const hostId = c.req.param("hostId");
    if (!isUuid(hostId)) return nothing(c);
    const b = await parse(c, NewSlotAlert);
    if (!b) return invalid(c);
    const r = await askAlert(db, { hostId, stationId: b.stationId, userId: c.var.user.id, start: Date.parse(b.start), hours: b.hours, count: b.count }, now());
    if (!r.ok) {
      const [status, message, error = r.error] = ALERT_NO[r.error];
      return fail(c, status, error, message);
    }
    const a = r.alert;
    const out: SlotAlert = { id: a.id, stationId: a.stationId, start: a.startsAt.toISOString(), end: a.endsAt.toISOString(), count: a.count };
    return c.json(out, r.made ? 201 : 200);
  });

  // DELETE /venues/:hostId/alerts/:id: they stop waiting. Only their own, still waiting.
  app.delete("/venues/:hostId/alerts/:id", auth, async (c) => {
    const hostId = c.req.param("hostId");
    const id = c.req.param("id");
    if (!isUuid(hostId) || !isUuid(id)) return nothing(c);
    const gone = await db
      .delete(slotAlerts)
      .where(
        and(
          eq(slotAlerts.id, id),
          eq(slotAlerts.userId, c.var.user.id),
          isNull(slotAlerts.sentAt),
          inArray(slotAlerts.stationId, db.select({ id: stations.id }).from(stations).where(eq(stations.hostId, hostId))),
        ),
      )
      .returning({ id: slotAlerts.id });
    return gone.length ? c.body(null, 204) : nothing(c);
  });

  // ---------- Events asking to be held here (plan NB31, B51) ----------

  const askRow = (a: typeof venueAsks.$inferSelect, e: { id: string; title: string; status: VenueEventAsk["event"]["status"]; hostId: string; hostName: string }): VenueEventAsk => {
    const { venueHostId: _v, venueName: _n, address: _a, ...rest } = askOut(a, "", "");
    return { ...rest, event: e };
  };
  const eventOf = async (q: Db | Tx, eventId: string) =>
    (await q
      .select({ id: events.id, title: events.title, status: events.status, hostId: hosts.id, hostName: hosts.name })
      .from(events)
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(eq(events.id, eventId)))[0]!;
  const ASK_NOT_OPEN: Record<Exclude<typeof venueAsks.$inferSelect["status"], "asked">, string> = {
    held: "You're holding this already.",
    declined: "You said no to this already.",
    withdrawn: "They took this ask back.",
    ended: "Their event changed, so this ask has ended.",
  };

  // GET /venues/:hostId/events: Admins read the open asks and the events they hold whose hours haven't ended, newest first.
  // ponytail: the newest 100; paging when a venue has more.
  app.get("/venues/:hostId/events", auth, async (c) => {
    const seat = await seatOn(c.req.param("hostId"), c.var.user.id);
    if (seat?.role !== "admin") return nothing(c);
    const rows = await db
      .select({ a: venueAsks, e: { id: events.id, title: events.title, status: events.status, hostId: hosts.id, hostName: hosts.name } })
      .from(venueAsks)
      .innerJoin(events, eq(events.id, venueAsks.eventId))
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(and(eq(venueAsks.venueHostId, seat.host.id), inArray(venueAsks.status, ["asked", "held"]), gt(venueAsks.endsAt, at())))
      .orderBy(desc(venueAsks.askedAt))
      .limit(100);
    return c.json(rows.map((r) => askRow(r.a, r.e)));
  });

  // The ask, locked under the venue's write (host, venue), in `want` status. Its stations are locked after it.
  const lockAsk = async (tx: Tx, hostId: string, askId: string, want: "asked" | "held" = "asked") => {
    const [a] = await tx.select().from(venueAsks).where(and(eq(venueAsks.id, askId), eq(venueAsks.venueHostId, hostId))).for("update");
    if (!a) return GONE;
    if (a.status !== want) return no(409, want === "asked" ? "notAsked" : "notHeld", a.status === "asked" ? "You haven't said yes to this." : ASK_NOT_OPEN[a.status]);
    return a;
  };
  // A finished ask stays as it ended.
  const OVER = no(409, "over", "Those hours are over, so there's nothing to change.");
  // Decline and release take a reason or no body at all; a body that isn't a reason is refused.
  const reasonOf = async (c: Context) => {
    const t = await c.req.text();
    if (!t.trim()) return {};
    try {
      const r = DeclineAsk.safeParse(JSON.parse(t));
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  };

  // POST /venues/:hostId/events/:askId/accept: Admins say yes. In one transaction, under the locks a player's hold takes
  // (host, venue, then each station for update, in id order), the units are checked free again and blocked for the hours;
  // a second yes, or a player's booking racing this one, waits on those locks and then finds it held or full.
  app.post("/venues/:hostId/events/:askId/accept", auth, async (c) => {
    const askId = c.req.param("askId");
    if (!isUuid(askId)) return nothing(c);
    return write(c, c.req.param("hostId"), true, "share", async (tx, { host, venue, userId }) => {
      if (!venue) return GONE;
      if (host.status !== "live") return no(409, "hostClosed", HOLD_NO.hostClosed[1]); // as a player's booking
      const a = await lockAsk(tx, host.id, askId);
      if ("no" in a) return a;
      if (a.startsAt.getTime() <= now()) return no(409, "started", "Those hours have started, so it's too late to say yes.");
      const ids = [...new Set(a.units.map((u) => u.id.split(":")[0]!))];
      const list = await tx.select().from(stations).where(and(eq(stations.hostId, host.id), inArray(stations.id, ids))).orderBy(asc(stations.id)).for("update");
      const picked = unitsOn(list, a.units.map((u) => u.id));
      if (!picked) return no(409, "taken", "Something they asked for isn't here any more.");
      const full = await fullOf(tx, picked.counts, a.startsAt, a.endsAt, now());
      if (full.length) return no(409, "taken", takenLine(full));
      const e = await eventOf(tx, a.eventId);
      await addBlocks(tx, a, picked.counts, e.title, userId, at());
      const [row] = await tx.update(venueAsks).set({ status: "held", answeredBy: userId, answeredAt: at(), updatedAt: at() }).where(eq(venueAsks.id, a.id)).returning();
      await tellAdmins(tx, notify, e.hostId, "venueAccepted", {
        askId: a.id, eventId: e.id, venueName: host.name, title: e.title, start: a.startsAt.toISOString(), end: a.endsAt.toISOString(),
      }, a.id);
      return { json: askRow(row!, e) };
    });
  });

  // POST /venues/:hostId/events/:askId/decline: Admins say no, with a reason the host hears if given.
  app.post("/venues/:hostId/events/:askId/decline", auth, async (c) => {
    const b = await reasonOf(c);
    if (!b) return invalid(c);
    const askId = c.req.param("askId");
    if (!isUuid(askId)) return nothing(c);
    return write(c, c.req.param("hostId"), true, "share", async (tx, { host, userId }) => {
      const a = await lockAsk(tx, host.id, askId);
      if ("no" in a) return a;
      if (a.endsAt.getTime() <= now()) return OVER;
      const e = await eventOf(tx, a.eventId);
      const [row] = await tx
        .update(venueAsks)
        .set({ status: "declined", reason: b.reason ?? null, answeredBy: userId, answeredAt: at(), updatedAt: at() })
        .where(eq(venueAsks.id, a.id))
        .returning();
      await tellAdmins(tx, notify, e.hostId, "venueDeclined", {
        askId: a.id, eventId: e.id, venueName: host.name, title: e.title, start: a.startsAt.toISOString(), end: a.endsAt.toISOString(),
        ...(b.reason ? { reason: b.reason } : {}),
      }, a.id);
      return { json: askRow(row!, e) };
    });
  });

  // POST /venues/:hostId/events/:askId/release: Admins let a hold go after all (a reason is optional). The ask reads as
  // declined, its blocks go (as endAsk lifts them, under the same locks), and the event's Admins hear it as a no.
  // A published event keeps its hold (its guests booked for that place and time) unless its host is archived, and a finished ask stays as it ended.
  app.post("/venues/:hostId/events/:askId/release", auth, async (c) => {
    const b = await reasonOf(c);
    if (!b) return invalid(c);
    const askId = c.req.param("askId");
    if (!isUuid(askId)) return nothing(c);
    return write(c, c.req.param("hostId"), true, "share", async (tx, { host, userId }) => {
      // The event is locked before the ask, in the order Publish and the host's ask take them, so a release and a publish
      // can't cross: whichever goes second sees the other.
      const [of] = await tx.select({ eventId: venueAsks.eventId }).from(venueAsks).where(and(eq(venueAsks.id, askId), eq(venueAsks.venueHostId, host.id)));
      if (!of) return GONE;
      await tx.select({ id: events.id }).from(events).where(eq(events.id, of.eventId)).for("share");
      const [kept] = await tx.select({ id: events.id }).from(events).where(and(eq(events.id, of.eventId), keepsHold)); // read again under that lock
      const a = await lockAsk(tx, host.id, askId, "held");
      if ("no" in a) return a;
      if (a.endsAt.getTime() <= now()) return OVER;
      if (kept) return no(409, "published", "This event is live, so the hold stays. Ask Orbit to change it.");
      await liftBlocks(tx, a.id, at());
      const e = await eventOf(tx, a.eventId);
      const [row] = await tx
        .update(venueAsks)
        .set({ status: "declined", reason: b.reason ?? null, answeredBy: userId, answeredAt: at(), updatedAt: at() })
        .where(eq(venueAsks.id, a.id))
        .returning();
      await tellAdmins(tx, notify, e.hostId, "venueDeclined", {
        askId: a.id, eventId: e.id, venueName: host.name, title: e.title, start: a.startsAt.toISOString(), end: a.endsAt.toISOString(),
        ...(b.reason ? { reason: b.reason } : {}),
      }, `released:${a.id}`);
      return { json: askRow(row!, e) };
    });
  });

  // GET /public/venues/:hostId/slots?day=YYYY-MM-DD: anyone, no sign-in. One India day's opening (today's by default, or
  // the one still open after midnight) and, per live station, how many are free at each step still ahead (publicStarts). Days as
  // hold() takes them: this opening and the next 13. With where the venue is and its week, never the desk's phone. No
  // names, no claims.
  app.get("/public/venues/:hostId/slots", maybeSignedIn(db, secret, now), async (c) => {
    const hostId = c.req.param("hostId");
    if (!isUuid(hostId)) return nothing(c);
    const [venue] = await db
      .select({ v: venues })
      .from(venues)
      .innerJoin(hosts, eq(hosts.id, venues.hostId))
      .where(and(eq(venues.hostId, hostId), eq(hosts.kind, "venue"), seesDemo(c.var.user) ? demoHost : and(eq(hosts.visibility, "public"), eq(hosts.status, "live"))));
    if (!venue) return nothing(c);
    const { address, area, lat, lng, week } = venue.v;
    const place = { address, area, lat, lng, week };
    const t = now();
    const first = hours(week, t).day;
    const q = c.req.query("day");
    const day = q === undefined ? first : dayFrom(q);
    if (day === null) return invalid(c);
    const dayText = new Date(day + IST).toISOString().slice(0, 10);
    if (day < first || day > first + (SLOT_DAYS - 1) * DAY) return fail(c, 400, "badDay", "Pick a day in the next two weeks.");
    const list = await db.select().from(stations).where(and(eq(stations.hostId, hostId), isNull(stations.archivedAt))).orderBy(asc(stations.createdAt), asc(stations.id));
    const o = openOn(week, day);
    if (!o) return c.json({ day: dayText, opening: null, venue: place, stations: list.map((s) => ({ ...stationRow(s), free: [] })) } satisfies PublicSlots);
    const opens = day + o[0] * HOUR;
    const closes = day + o[1] * HOUR;
    const rows = await db
      .select({ claim: stationClaims })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .where(
        and(
          eq(stations.hostId, hostId),
          lt(stationClaims.startsAt, new Date(closes)),
          gt(stationClaims.endsAt, new Date(Math.max(opens, t))),
          or(ne(stationClaims.status, "held"), gt(stationClaims.holdEndsAt, at())),
        ),
      );
    const rule = rows.map((r) => toClaim(r.claim));
    const out: PublicSlots = {
      day: dayText,
      opening: { opens: iso(opens), closes: iso(closes) },
      venue: place,
      stations: list.map((s) => {
        const free = publicStarts(opens, closes, s.step, t).map((at) => ({ at: iso(at), free: takenAt(rule, s, at, t).free }));
        return { ...stationRow(s), free };
      }),
    };
    return c.json(out);
  });

  return app;
}
