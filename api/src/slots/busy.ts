import { and, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { Hono } from "hono";
import { VENUE_GONE, type VenueBusy, type Week } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { stationClaims, stations, venues } from "../db/schema.ts";
import { type Env, fail, signedIn } from "../http.ts";
import { teamOf } from "../roles/access.ts";
import { HOUR, hours, indiaMidnight, MIN, mondayOf, walkInStart } from "./rules.ts";

// When a venue is busy (PLAY16), for its Admin to set prices and hours by: the last 4 weeks by weekday and hour of play.

const DAY = 24 * HOUR;
const DAYS = 28;
const PLAYED = 5 * MIN; // less than this from the tap to its undoing was a mistake, not play

/** The claims of the 28 openings before today's (it's half played), each on the weekday of the opening it starts in: 1 AM
 * on Sunday, open Saturday till 2 AM, is Saturday's. In minutes played, so one station never adds up to more than it has.
 * `made`: when it was booked or tapped. A walk-in starts at its step, not at the tap, so only that tells one undone at once. */
export function busyOf(claims: readonly { start: number; end: number; count: number; made: number }[], week: Week, now: number): VenueBusy {
  const today = hours(week, now).day;
  const minutes = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let n = 0;
  for (const c of claims) {
    const { day } = hours(week, c.start);
    if (day < today - DAYS * DAY || day >= today) continue;
    if (c.end - Math.max(c.start, c.made) < PLAYED) continue;
    n++;
    const row = minutes[(day - mondayOf(day)) / DAY]!;
    // From the India clock hour the start is in.
    for (let at = walkInStart(60, c.start); at < c.end; at += HOUR)
      row[(at - indiaMidnight(at)) / HOUR]! += c.count * Math.round((Math.min(c.end, at + HOUR) - Math.max(c.start, at)) / MIN);
  }
  return { minutes, claims: n };
}

type Deps = { db: Db; secret: string; now?: () => number };

export function busyRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();

  // GET /venues/:hostId/busy: Admin only. Archived stations are left out: it's read against what the venue rents out now.
  app.get("/venues/:hostId/busy", signedIn(db, secret, now), async (c) => {
    const seat = await teamOf(db, c.req.param("hostId"), c.var.user.id);
    if (seat?.host.kind !== "venue" || seat.mine.role !== "admin") return fail(c, 404, VENUE_GONE.notFound, "There's nothing here.");
    const [venue] = await db.select().from(venues).where(eq(venues.hostId, seat.host.id));
    if (!venue) return fail(c, 404, VENUE_GONE.noVenue, "This venue isn't set up yet.");
    const at = now();
    const { day: today } = hours(venue.week, at);
    // Not 4 weeks old: some weekdays would have fewer openings behind them than others, so it reads as too little.
    if (venue.createdAt.getTime() > today - (DAYS - 1) * DAY) return c.json(busyOf([], venue.week, at));
    const rows = await db
      .select({ start: stationClaims.startsAt, end: stationClaims.endsAt, count: stationClaims.count, made: stationClaims.createdAt })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .where(
        and(
          eq(stations.hostId, seat.host.id),
          isNull(stations.archivedAt),
          inArray(stationClaims.kind, ["booking", "walkin"]),
          // Sold: a paid booking nobody came for counts too. A freed walk-in's end is when it was freed.
          inArray(stationClaims.status, ["paid", "checked_in", "freed"]),
          gte(stationClaims.startsAt, new Date(today - DAYS * DAY)),
          lt(stationClaims.startsAt, new Date(today + 6 * HOUR)), // yesterday's opening runs to 6 AM at the latest; busyOf drops today's own
        ),
      );
    return c.json(busyOf(rows.map((r) => ({ start: r.start.getTime(), end: r.end.getTime(), count: r.count, made: r.made.getTime() })), venue.week, at));
  });

  return app;
}
