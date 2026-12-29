import { and, asc, eq, gt, ne } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LoveBody, type MyLoves } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { bookings, eventLoves, events } from "./db/schema.ts";
import { mine } from "./saves.ts";
import { fail, invalid, isUuid, parse, signedIn, type Env, type Tx } from "./http.ts";

// Loved it (plan F48 W10): a heart on an event you went to, once it's over. Kept on the API so loves can be counted
// (W12) and the app can sync (W11). Only people who were checked in can love it, so the count means people who went.
// A love may carry tags, what was good (APP40): the person's own reads return them, and the event's host
// gets a count of each (events/stats.ts), never who said what.
// ponytail: no rate limits here; they join the other writes when the API gets its per-account limits.

type Deps = { db: Db; secret: string; now?: () => number };

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

export function lovesRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  // Every write holds the person's row (saves.ts's mine), so it can't land after a deletion's scrub.
  const held = <R,>(c: Context, run: (tx: Tx) => Promise<R>) => mine(db, c, c.var.user.id, run);

  // GET /me/loves: your own list, oldest first; no visibility filter, it's what the app syncs.
  app.get("/me/loves", auth, async (c) => {
    const rows = await db
      .select({ id: eventLoves.eventId, tags: eventLoves.tags })
      .from(eventLoves)
      .where(eq(eventLoves.userId, c.var.user.id))
      .orderBy(asc(eventLoves.createdAt), asc(eventLoves.eventId));
    const body: MyLoves = { events: rows.map((r) => r.id), tags: Object.fromEntries(rows.filter((r) => r.tags.length).map((r) => [r.id, r.tags])) };
    return c.json(body);
  });

  // PUT /me/loves/:eventId: idempotent, the first tap's time kept. Over (endsAt passed, the events/rules.ts clock) and
  // you were in (your own confirmed booking with someone admitted). {tags} replaces the tags; without it, or with no body
  // as an older app sends, they stay as they were.
  app.put("/me/loves/:eventId", bodyLimit({ maxSize: 1024, onError: (c) => invalid(c) }), auth, async (c) => {
    const id = c.req.param("eventId");
    if (!isUuid(id)) return nothing(c);
    const b = (await c.req.text()).trim() ? await parse(c, LoveBody) : {};
    if (!b) return invalid(c);
    const u = c.var.user.id;
    const at = new Date(now());
    return held(c, async (tx) => {
      // A draft is a 404, as saves and interests answer, so a guessed id says nothing.
      const [e] = await tx.select({ endsAt: events.endsAt }).from(events).where(and(eq(events.id, id), ne(events.status, "draft")));
      if (!e) return nothing(c);
      if (!e.endsAt || e.endsAt > at) return fail(c, 409, "notEnded", "You can love it once it's over.");
      const [went] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.userId, u), eq(bookings.eventId, id), eq(bookings.status, "confirmed"), gt(bookings.admitted, 0)))
        .limit(1);
      if (!went) return fail(c, 403, "notAttended", "Only people who went can love it.");
      const love = tx.insert(eventLoves).values({ userId: u, eventId: id, createdAt: at, tags: b.tags });
      await (b.tags ? love.onConflictDoUpdate({ target: [eventLoves.userId, eventLoves.eventId], set: { tags: b.tags } }) : love.onConflictDoNothing());
      return c.body(null, 204);
    });
  });

  // DELETE /me/loves/:eventId: idempotent, whatever the event's state; it only ever takes off your own, tags and all.
  app.delete("/me/loves/:eventId", auth, async (c) => {
    const id = c.req.param("eventId");
    return held(c, async (tx) => {
      if (isUuid(id)) await tx.delete(eventLoves).where(and(eq(eventLoves.userId, c.var.user.id), eq(eventLoves.eventId, id)));
      return c.body(null, 204);
    });
  });

  return app;
}
