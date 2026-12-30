import { and, count, eq, inArray, notInArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { DOC_AUDIENCES, DOC_PAGE, PM_CLOSED, PM_STATUSES, STAFF_PAGES, type DashboardStats, type DayCount, type RequestKind, type StaffPage } from "@orbit/contract";
import type { Deps } from "./auth/routes.ts";
import type { User } from "./auth/sessions.ts";
import type { Db } from "./db/index.ts";
import { activeCounts, activeDays, addDays, bookingDays, checkInCounts, fill30, last30, revenueDays, startOf, ts, weeksOf } from "./analytics.ts";
import { istDay } from "./activity.ts";
import { auditLog, documents, eventRequests, events, follows, hosts, payoutAccounts, payouts, pmTasks, refunds, signatures, supportThreads } from "./db/schema.ts";
import { forStaff as ownerForStaff } from "./hosts/owner.ts";
import { REFUNDS_FAILED } from "./payments/galaxy.ts";
import { disputesToAnswer } from "./payments/disputes.ts";
import { orbitAskCount } from "./payments/refund-requests.ts";
import { openReports } from "./reports.ts";
import { UNSIGNED } from "./sign/routes.ts";
import { signedIn } from "./http.ts";
import { requirePage, type StaffEnv } from "./roles/access.ts";
import { type Actor, holds, INVITE_DAYS } from "./roles/rules.ts";
import { realHost, realPerson } from "./auth/review.ts";

// Galaxy's Dashboard (owner, 19 Nov 2026: "remove all in dashboard page", "add Analytics, Traction and all"). One read
// for any staff; each block only if they hold the page that owns it, and only those blocks are worked out.
// Days are India's (IST, a fixed UTC+5:30), with Analytics' day math (analytics.ts).

// A close in the board's log (pm/board.ts upsertTask): "KEY: OLD → NEW, …", the status change first when there is one,
// from an open status to a closed one. Matched on what follows "KEY: ", so a key never reads as a status.
// Built from today's status names: a status renamed in PM_STATUSES stops matching the log rows written under its old name.
// ponytail: a note (add_note, "KEY: text") worded exactly as a close would count; a status column on pm_activity, if that matters.
const CLOSE = `^(${PM_STATUSES.filter((s) => !PM_CLOSED.includes(s)).join("|")}) → (${PM_CLOSED.join("|")})(,|$)`;

// The Dashboard's numbers for this staff member: each block only if they hold its page. Also Orbit AI's (ask.ts).
export async function dashboardOf(db: Db, actor: Actor, user: User, at: number): Promise<DashboardStats> {
  const has = (p: StaffPage) => holds(actor, p);
  const week = startOf(addDays(istDay(at), -6));
  const one = async <T>(q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as T[])[0]!;
  const many = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
  const n = async (q: Promise<{ n: number }[]>) => (await q)[0]!.n;

  // One query at a time: all at once would hold every pooled connection.
  const body: DashboardStats = {};
  if (has("analytics")) {
    const people = sql`deleted_at is null and ${realPerson}`;
    const { total } = await one<{ total: number }>(sql`select count(*)::int as total from users where ${people}`);
    // Sign-ups a day; today and the weeks are read off the same 30 days.
    const days = fill30(
      at,
      await many<DayCount>(
        sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as count from users where ${people} and created_at >= ${startOf(last30(at)[0]!)} group by 1`,
      ),
    );
    body.people = {
      total,
      ...weeksOf(days),
      days,
      // As Analytics counts: distinct people in the activity log, today, the last 7 IST days, the last 30, the 7 before
      // this week, and on each of the last 30 days.
      active: { ...(await activeCounts(db, at)), days: (await activeDays(db, at)).map((d) => ({ day: d.day, count: d.active })) },
    };
  }
  if (has("website")) {
    // As the Website page counts: a visitor is a visitor-day.
    body.website = await one(
      sql`select count(distinct (visitor, (at at time zone 'Asia/Kolkata')::date))::int as visitors, count(*)::int as views from visit where at >= ${week}`,
    );
  }
  if (has("hosts")) {
    body.hosts = await one(
      sql`select count(*)::int as total, (count(*) filter (where verified_at is not null))::int as verified, (count(*) filter (where created_at >= ${week}))::int as week, (select count(*) from follows join hosts h on h.id = follows.host_id where h.status <> 'archived' and ${realHost(follows.hostId)})::int as follows from hosts where status <> 'archived' and ${realHost(hosts.id)}`,
    );
  }
  if (has("events")) {
    body.events = await one(
      sql`select (count(*) filter (where status = 'published' and starts_at >= ${ts(at)}))::int as upcoming, (count(*) filter (where published_at >= ${week}))::int as week, (count(*) filter (where status = 'draft'))::int as drafts, (count(*) filter (where status = 'cancelled'))::int as cancelled from events where ${realHost(events.hostId)}`,
    );
  }
  if (has("bookings") || has("check-in")) {
    // As Analytics counts them (analytics.ts): confirmed ticket bookings, and the 30-day check-in rate.
    const b = await bookingDays(db, at);
    body.bookings = { week: b.week, prevWeek: b.prevWeek, checkInRate: (await checkInCounts(db, at)).rate, today: b.today, days: b.days };
  }
  if (has("payments")) body.revenue = await revenueDays(db, at);
  if (has("staff")) {
    // active: the same test as activePages (started, not ended), plus the platform owner whether or not they hold a
    // grant. invites: open as roles/rules.ts inviteOpen has it: not ended, not signed, not lapsed (INVITE_DAYS gone by).
    body.staff = await one(
      sql`select (select count(*) from (select user_id from staff_grants where ended_at is null and starts_at is not null and starts_at <= ${ts(at)} union select id from users where platform_owner and deleted_at is null) p)::int as active, (select count(*) from staff_invites where ended_at is null and signed_at is null and invited_at > ${ts(at - INVITE_DAYS * 86_400_000)})::int as invites`,
    );
  }
  if (has("notifications")) {
    // Email and push tried (sent, delivered, failed) a day, and of them not failed.
    const rows = await many<{ day: string; tried: number; ok: number }>(
      sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as tried, (count(*) filter (where status in ('sent', 'delivered')))::int as ok from deliveries where channel in ('email', 'push') and status in ('sent', 'delivered', 'failed') and created_at >= ${startOf(last30(at)[0]!)} group by 1`,
    );
    const days = fill30(at, rows.map((r) => ({ day: r.day, count: r.tried })));
    const delivered = fill30(at, rows.map((r) => ({ day: r.day, count: r.ok })));
    body.sends = { ...weeksOf(days), days, delivered: { week: weeksOf(delivered).week, days: delivered } };
  }
  // Tickets, any staff: open now, and opened and closed a day.
  const from = startOf(last30(at)[0]!);
  body.tickets = {
    open: await n(db.select({ n: count() }).from(pmTasks).where(notInArray(pmTasks.status, [...PM_CLOSED]))),
    opened: fill30(at, await many<DayCount>(sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as count from pm_tasks where created_at >= ${from} group by 1`)),
    closed: fill30(
      at,
      await many<DayCount>(
        sql`select to_char(a.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as count from pm_activity a join pm_tasks t on t.id = a.task_id where a.created_at >= ${from} and starts_with(a.message, t.key || ': ') and substr(a.message, length(t.key) + 3) ~ ${CLOSE} group by 1`,
      ),
    ),
  };

  // What waits on staff, each as its Galaxy list counts it (the list's own where), only for that list's page.
  const waiting: NonNullable<DashboardStats["waiting"]> = {};
  const openRequests = (kind: RequestKind) => n(db.select({ n: count() }).from(eventRequests).where(and(eq(eventRequests.kind, kind), kind === "owner" ? ownerForStaff : undefined, eq(eventRequests.status, "open"))));
  if (has("requests")) waiting.requests = await openRequests("host"); // /galaxy/event-requests
  if (has("requests")) waiting.verifyRequests = await openRequests("verify"); // /galaxy/event-requests?kind=verify
  if (has("requests")) waiting.ownerRequests = await openRequests("owner"); // /galaxy/event-requests?kind=owner
  if (has("support")) waiting.support = await n(db.select({ n: count() }).from(supportThreads).where(eq(supportThreads.status, "open"))); // /galaxy/support
  if (has("reports")) waiting.reports = await openReports(db, user, at); // /galaxy/reports
  if (has("refunds")) waiting.refunds = await n(db.select({ n: count() }).from(refunds).where(REFUNDS_FAILED)); // /galaxy/money/refunds, failed
  if (has("refunds")) waiting.refundAsks = await orbitAskCount(db, at); // /galaxy/money/refund-requests
  if (has("disputes")) waiting.disputes = await disputesToAnswer(db); // /galaxy/money/disputes?state=toAnswer
  if (has("payouts")) waiting.payouts = await n(db.select({ n: count() }).from(payouts).where(eq(payouts.status, "requested"))); // /galaxy/money/payouts
  if (has("payout-accounts")) waiting.payoutAccounts = await n(db.select({ n: count() }).from(payoutAccounts).where(eq(payoutAccounts.state, "checking"))); // /galaxy/money/payout-accounts
  // /galaxy/pm/board, any staff: the board's Mine, less Done and the shelved (parked, dropped).
  waiting.tickets = await n(
    db.select({ n: count() }).from(pmTasks).where(and(eq(pmTasks.assigneeId, user.id), notInArray(pmTasks.status, [...PM_CLOSED]))),
  );
  if (has("staff") || has("hosts")) {
    // /galaxy/documents' "waiting", over the documents the viewer's access opens.
    const mine = DOC_AUDIENCES.filter((a) => has(DOC_PAGE[a]));
    waiting.papers = await n(
      db.select({ n: count() }).from(signatures).innerJoin(documents, eq(documents.id, signatures.documentId)).where(and(inArray(documents.audience, mine), UNSIGNED)),
    );
  }
  body.waiting = waiting;
  return body;
}

export function dashboardRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();

  app.get("/galaxy/dashboard", signedIn(db, secret, now), requirePage(db, now, ...STAFF_PAGES), async (c) => {
    const at = now(); // one clock for the whole answer
    const actor = c.var.actor;
    const body = await dashboardOf(db, actor, c.var.user, at);
    await db.insert(auditLog).values({ actorId: actor.id, action: "dashboard.view", data: { blocks: Object.keys(body), waiting: Object.keys(body.waiting ?? {}) }, at: new Date(at) });
    return c.json(body satisfies DashboardStats);
  });

  return app;
}
