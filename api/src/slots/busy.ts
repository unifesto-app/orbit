import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { Hono } from "hono";
import { VENUE_GONE, type VenueBusy, type Week } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { stationClaims, stations, venues } from "../db/schema.ts";
import { type Env, fail, signedIn } from "../http.ts";
import { teamOf } from "../roles/access.ts";
import { HOUR, hours as openingAt, indiaMidnight, mondayOf, walkInStart } from "./rules.ts";

// When a venue is busy (PLAY16), for its Admin to set prices and hours by: the last 4 weeks by weekday and hour of play.

const DAY = 24 * HOUR;
const DAYS = 28;

/** The claims of the 28 openings before today's (it's half played), each on the weekday of the opening it starts in: 1 AM
 * on Sunday, open Saturday till 2 AM, is Saturday's. An hour counts whole however little of it is played. */
export function busyOf(claims: readonly { start: number; end: number; count: number }[], week: Week, now: number): VenueBusy {
  const today = openingAt(week, now).day;
  const hours = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  let n = 0;
  for (const c of claims) {
    const { day } = openingAt(week, c.start);
    if (day < today - DAYS * DAY || day >= today) continue;
    n++;
    const row = hours[(day - mondayOf(day)) / DAY]!;
    // From the India clock hour the start is in.
    for (let at = walkInStart(60, c.start); at < c.end; at += HOUR) row[(at - indiaMidnight(at)) / HOUR]! += c.count;
  }
  return { hours, claims: n };
}

type Deps = { db: Db; secret: string; now?: () => number };

export function busyRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();

  // GET /venues/:hostId/busy: Admin only. Archived stations' claims are in: the play happened.
  app.get("/venues/:hostId/busy", signedIn(db, secret, now), async (c) => {
    const seat = await teamOf(db, c.req.param("hostId"), c.var.user.id);
    if (seat?.host.kind !== "venue" || seat.mine.role !== "admin") return fail(c, 404, VENUE_GONE.notFound, "There's nothing here.");
    const [venue] = await db.select().from(venues).where(eq(venues.hostId, seat.host.id));
    if (!venue) return fail(c, 404, VENUE_GONE.noVenue, "This venue isn't set up yet.");
    const at = now();
    const { day: today } = openingAt(venue.week, at);
    const rows = await db
      .select({ start: stationClaims.startsAt, end: stationClaims.endsAt, count: stationClaims.count })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .where(
        and(
          eq(stations.hostId, seat.host.id),
          inArray(stationClaims.kind, ["booking", "walkin"]),
          // Sold: a paid booking nobody came for counts too. A freed walk-in's end is when it was freed.
          inArray(stationClaims.status, ["paid", "checked_in", "freed"]),
          gte(stationClaims.startsAt, new Date(today - DAYS * DAY)),
          lt(stationClaims.startsAt, new Date(today + DAY)), // yesterday's opening can run into today; busyOf drops today's own
        ),
      );
    return c.json(busyOf(rows.map((r) => ({ start: r.start.getTime(), end: r.end.getTime(), count: r.count })), venue.week, at));
  });

  return app;
}
