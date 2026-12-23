import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { type ActivityPage, READ_ACTIONS } from "@orbit/contract";
import type { Deps } from "./auth/routes.ts";
import { auditLog, hosts, payouts, users } from "./db/schema.ts";
import { fail, isUuid, signedIn } from "./http.ts";
import { requirePage, type StaffEnv } from "./roles/access.ts";

export const ACTIVITY_PAGE = 50;

// HQ's Activity (HQ46): the audit log newest first, the platform owner's alone ("activity" is an OWNER_PAGES page).
// ?view=changes (the default) or reads (READ_ACTIONS); ?before=<a row's id> for the rows older than it. Opening the page
// is itself a read of personal data, so it's logged, once per opening: never for "Show more" (a `before`).
export function staffActivityRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const actor = alias(users, "actor");
  const target = alias(users, "target");

  app.get("/galaxy/activity", signedIn(db, secret, now), requirePage(db, now, "activity"), async (c) => {
    const view = c.req.query("view") ?? "changes";
    const before = c.req.query("before");
    if ((view !== "changes" && view !== "reads") || (before !== undefined && !isUuid(before))) return fail(c, 400, "invalid", "There's no such view.");
    const kind = view === "reads" ? inArray(auditLog.action, [...READ_ACTIONS]) : notInArray(auditLog.action, [...READ_ACTIONS]);
    // The row the cursor names, compared on (at, id), so rows with the same time are neither skipped nor repeated.
    const older = before
      ? sql`(${auditLog.at}, ${auditLog.id}) < (select a.at, a.id from audit_log a where a.id = ${before})`
      : undefined;
    // ponytail: no index on audit_log.at; add (at desc, id desc) when the log is big enough for this sort to show.
    const rows = await db
      .select({
        id: auditLog.id,
        at: auditLog.at,
        action: auditLog.action,
        actorId: auditLog.actorId,
        actorName: actor.name,
        user: target.name,
        host: hosts.name,
        reason: auditLog.reason,
        // Paise from the row, else from the payout it names (marked paid, cancelled).
        amountPaise: sql<number | null>`coalesce((${auditLog.data}->>'amountPaise')::bigint, ${payouts.amountPaise})::int`,
      })
      .from(auditLog)
      .innerJoin(actor, eq(actor.id, auditLog.actorId))
      .leftJoin(target, eq(target.id, auditLog.targetUser))
      .leftJoin(hosts, eq(hosts.id, auditLog.targetHost))
      .leftJoin(payouts, sql`${payouts.id}::text = ${auditLog.data}->>'payoutId'`)
      .where(and(kind, older))
      .orderBy(desc(auditLog.at), desc(auditLog.id))
      .limit(ACTIVITY_PAGE + 1);
    const page = rows.slice(0, ACTIVITY_PAGE);
    if (!before) await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "activity.view", data: { view }, at: new Date(now()) });
    return c.json({
      rows: page.map((r) => ({
        id: r.id,
        at: r.at.toISOString(),
        action: r.action,
        actor: { id: r.actorId, name: r.actorName },
        user: r.user,
        host: r.host,
        amountPaise: r.amountPaise,
        reason: r.reason,
      })),
      next: rows.length > ACTIVITY_PAGE ? page.at(-1)!.id : null,
    } satisfies ActivityPage);
  });

  return app;
}
