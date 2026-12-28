import { and, asc, eq, gt, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { SlotTicket } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { hosts, payments, stationClaims, stations, venues } from "../db/schema.ts";
import { type Env, fail, isUuid, signedIn } from "../http.ts";
import { refundsOf } from "../payments/galaxy.ts";
import { toHostCard } from "../people.ts";
import { cancelBack, cancelCut } from "./hold.ts";

// A player's own booked slots, for the app's slot ticket (APP42). Only ever the signed-in person's: who they are is in
// the where clause, so anyone else's reads as nothing there. A paused venue's or an archived station's still show: it's
// booked.

type Deps = { db: Db; secret: string; now?: () => number };
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

async function slotsWhere(db: Db, where: SQL | undefined, now: number): Promise<SlotTicket[]> {
  const rows = await db
    .select({
      c: stationClaims, s: stations, v: venues, h: hosts, p: payments,
      // Any order at all on it, paid or not: the cancel route doesn't take one with an order for a ₹0 booking.
      // ponytail: payments has no index on claim_id, so both reads of it here scan the table; add one when it's big.
      ordered: sql<boolean>`exists (select 1 from ${payments} o where o.claim_id = ${stationClaims.id})`,
    })
    .from(stationClaims)
    .innerJoin(stations, eq(stations.id, stationClaims.stationId))
    .innerJoin(venues, eq(venues.hostId, stations.hostId))
    .innerJoin(hosts, eq(hosts.id, stations.hostId))
    .leftJoin(payments, and(eq(payments.claimId, stationClaims.id), eq(payments.slotBooked, true))) // the one that booked it, never one paid twice or too late
    .where(and(eq(stationClaims.kind, "booking"), where))
    .orderBy(asc(stationClaims.startsAt), asc(stationClaims.id));
  const back = await refundsOf(db, rows.flatMap((r) => (r.p ? [r.p.id] : [])));
  return rows.map(({ c, s, v, h, p, ordered }) => {
    const live = c.status === "paid" || c.status === "checked_in";
    const asked = p ? (back.get(p.id)?.n ?? 0) : 0;
    // The cancel route's own checks, in its order (payments/routes.ts, POST …/holds/:claimId/cancel; keep the two alike).
    const cancel = (): SlotTicket["cancel"] => {
      if (c.status !== "paid" || c.admitted > 0 || c.startsAt.getTime() <= now) return null;
      if (p?.status === "paid") return p.razorpayPaymentId ? { until: new Date(cancelCut(c.startsAt, v)).toISOString(), backPaise: cancelBack(p, asked) } : null;
      return ordered ? null : { until: c.startsAt.toISOString(), backPaise: 0 };
    };
    return {
      id: c.id, venue: toHostCard(h), area: v.area, address: v.address, lat: v.lat, lng: v.lng,
      station: { name: s.name, unit: s.unit, whole: s.whole },
      start: c.startsAt.toISOString(), end: c.endsAt.toISOString(), count: c.count, status: c.status,
      noShow: c.status === "released" && c.releasedAt !== null, // the desk's release stamps it; a player's cancel of a ₹0 slot doesn't
      qr: live ? c.qr : null, code: live ? c.code : null, admitted: c.admitted, checkedInAt: c.checkedInAt?.toISOString() ?? null,
      paid: p ? { amountPaise: p.amountPaise, feePaise: p.buyerFeePaise } : null, refundPaise: asked, cancel: cancel(),
    };
  });
}

export function mySlotsRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);

  // GET /me/slots: booked and not over, soonest first.
  app.get("/me/slots", auth, async (c) =>
    c.json(await slotsWhere(db, and(eq(stationClaims.userId, c.var.user.id), inArray(stationClaims.status, ["paid", "checked_in"]), gt(stationClaims.endsAt, new Date(now()))), now())),
  );

  // GET /me/slots/:id: one of theirs that was ever booked (confirming gives a claim its QR for good), cancelled and
  // released ones too. A hold, a walk-in, a block or anyone else's is nothing there.
  app.get("/me/slots/:id", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const [slot] = await slotsWhere(db, and(eq(stationClaims.id, id), eq(stationClaims.userId, c.var.user.id), isNotNull(stationClaims.qr)), now());
    return slot ? c.json(slot) : nothing(c);
  });

  return app;
}
