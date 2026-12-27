import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { type AnalyticsStats, type CheckIn, type DayCount, PLATFORMS, type Platform } from "@orbit/contract";
import { istDay } from "./activity.ts";
import type { Deps } from "./auth/routes.ts";
import type { Db } from "./db/index.ts";
import { auditLog } from "./db/schema.ts";
import { signedIn } from "./http.ts";
import { requirePage, type StaffEnv } from "./roles/access.ts";
import { holds } from "./roles/rules.ts";
import { realPerson, realPersonU } from "./auth/review.ts";

// Galaxy's Analytics reading side (owner, 19 Nov 2026: "user analytics, mau, dau etc", "app analytics and more"). The
// numbers come from the activity log (activity.ts), kept "90 days", then summed into activityDays by sweepActivity.
// Days are India's (IST, a fixed UTC+5:30). The day math below is the one definition, shared with the Dashboard.
const DAY = 86_400_000;
const IST = 330 * 60_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`); // an IST day's label as a UTC time, for counting days
export const addDays = (day: string, n: number) => new Date(dayMs(day) + n * DAY).toISOString().slice(0, 10);
export const ts = (ms: number) => sql`${new Date(ms).toISOString()}::timestamptz`; // a raw template doesn't map a Date for the driver
export const startOf = (day: string) => ts(dayMs(day) - IST); // an IST day's midnight
/** The last 30 IST days, oldest first, today last. */
export const last30 = (at: number) => Array.from({ length: 30 }, (_, i) => addDays(istDay(at), i - 29));
/** Rows of {day, count} over the last 30 IST days, with the days missing from them as 0. */
export const fill30 = (at: number, rows: DayCount[]): DayCount[] => {
  const m = new Map(rows.map((r) => [r.day, r.count]));
  return last30(at).map((day) => ({ day, count: m.get(day) ?? 0 }));
};
const sum = (days: DayCount[]) => days.reduce((n, d) => n + d.count, 0);
/** Today, this week (the last 7 IST days) and the week before, read off a fill30 series, so they always agree with it. */
export const weeksOf = (days: DayCount[]) => ({ today: days[29]!.count, week: sum(days.slice(23)), prevWeek: sum(days.slice(16, 23)) });

type Tally = { name: string; count: number }[];
const byCount = (a: { name: string; count: number }, b: { name: string; count: number }) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const many = async <T>(db: Db, q: ReturnType<typeof sql>) => (await db.execute(q)) as unknown as T[];
// A real person's booking, on the alias `b`: not a review account's, nor a demo room guest's (auth/review-room.ts).
const realBooking = sql.raw("b.user_id in (select id from users where review is null)");

/** The one definition of "active": distinct people (accounts not deleted) in the activity log today, in the last 7 IST days, in the last 30, and in the 7 IST days before this week. */
export async function activeCounts(db: Db, at: number) {
  const today = istDay(at);
  const [r] = await many<{ day: number; week: number; month: number; prevWeek: number }>(
    db,
    sql`select (count(distinct a.user_id) filter (where a.day = ${today}::date))::int as day, (count(distinct a.user_id) filter (where a.day >= ${addDays(today, -6)}::date))::int as week, (count(distinct a.user_id) filter (where a.day >= ${addDays(today, -29)}::date))::int as month, (count(distinct a.user_id) filter (where a.day >= ${addDays(today, -13)}::date and a.day < ${addDays(today, -6)}::date))::int as "prevWeek" from activity a join users u on u.id = a.user_id where u.deleted_at is null and ${realPersonU} and a.day >= ${addDays(today, -29)}::date`,
  );
  return r!;
}

/** Active (as activeCounts) on each of the last 30 IST days, oldest first, and of them how many signed up that same IST day. */
export async function activeDays(db: Db, at: number) {
  const days = last30(at);
  const rows = await many<{ day: string; active: number; new: number }>(
    db,
    sql`select to_char(a.day, 'YYYY-MM-DD') as day, count(distinct a.user_id)::int as active, (count(distinct a.user_id) filter (where (u.created_at at time zone 'Asia/Kolkata')::date = a.day))::int as new from activity a join users u on u.id = a.user_id where u.deleted_at is null and ${realPersonU} and a.day >= ${days[0]!}::date group by a.day`,
  );
  const m = new Map(rows.map((r) => [r.day, r]));
  return days.map((day) => ({ day, active: m.get(day)?.active ?? 0, new: m.get(day)?.new ?? 0 }));
}

const round2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
// Money that landed: paid, or paid and given back since (refundPending, refunded). Revenue counts what came in; refunds
// are shown on their own.
const LANDED = sql`('paid', 'refundPending', 'refunded')`;

/** The one definition of the check-in rate: confirmed bookings at published events that ended in the last 30 IST days, before now. */
export async function checkInCounts(db: Db, at: number): Promise<CheckIn> {
  const [r] = await many<{ events: number; tickets: number; admitted: number; p50: number | null; p10: number | null }>(
    db,
    // percentile_cont: a share is a share, 0.85 between two events is a fair middle.
    sql`select count(*)::int as events, coalesce(sum(t), 0)::int as tickets, coalesce(sum(a), 0)::int as admitted, percentile_cont(0.5) within group (order by a::float / t) as p50, percentile_cont(0.1) within group (order by a::float / t) as p10 from (select sum(b.quantity) as t, sum(b.admitted) as a from events e join bookings b on b.event_id = e.id and b.status = 'confirmed' and ${realBooking} where e.status = 'published' and coalesce(e.ends_at, e.starts_at) >= ${startOf(addDays(istDay(at), -29))} and coalesce(e.ends_at, e.starts_at) < ${ts(at)} group by e.id) x`,
  );
  return { events: r!.events, tickets: r!.tickets, admitted: r!.admitted, rate: r!.tickets ? round2(r!.admitted / r!.tickets) : null, p50: round2(r!.p50), p10: round2(r!.p10) };
}

/** Confirmed ticket bookings made on each of the last 30 IST days, and today, this week and the week before read off them: the Dashboard's. */
export async function bookingDays(db: Db, at: number) {
  const rows = await many<DayCount>(
    db,
    sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as count from bookings b where status = 'confirmed' and ${realBooking} and created_at >= ${startOf(last30(at)[0]!)} group by 1`,
  );
  const days = fill30(at, rows);
  return { ...weeksOf(days), days };
}

/** Paise that landed on each of the last 30 IST days (refunded since included), today, this week and the week before read off them, and Orbit's part (buyer fee plus commission) of this week, on payments not refunded. Sums are float8: sum() is bigint and ::int would fail past 2^31 paise; postgres.js gives float8 as a number. */
export async function revenueDays(db: Db, at: number) {
  const rows = await many<{ day: string; count: number; orbit: number }>(
    db,
    sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, sum(amount_paise)::float8 as count, coalesce(sum(buyer_fee_paise + commission_paise) filter (where status = 'paid'), 0)::float8 as orbit from payments where status in ${LANDED} and created_at >= ${startOf(last30(at)[0]!)} group by 1`,
  );
  const days = fill30(at, rows);
  const orbit = fill30(at, rows.map((r) => ({ day: r.day, count: r.orbit })));
  return { ...weeksOf(days), orbitWeek: weeksOf(orbit).week, days };
}

export function analyticsRoutes({ db, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();

  app.get("/galaxy/analytics", signedIn(db, secret, now), requirePage(db, now, "analytics"), async (c) => {
    const at = now(); // one clock for the whole answer
    const today = istDay(at);
    const from30 = addDays(today, -29);
    const from7 = addDays(today, -6);
    // One query at a time, as the Dashboard does: all at once would hold every pooled connection.

    // Since: the first day anyone was counted, in the log or in the kept totals.
    const [first] = await many<{ day: string | null }>(
      db,
      sql`select to_char(least((select min(day) from activity), (select min(day) from activity_days)), 'YYYY-MM-DD') as day`,
    );

    const { prevWeek: _, ...active } = await activeCounts(db, at); // the Dashboard's change; not on this page

    const days = (await activeDays(db, at)).map((r) => ({ ...r, returning: r.active - r.new }));

    const plat = await many<{ platform: Platform; count: number }>(
      db,
      sql`select a.platform, count(distinct a.user_id)::int as count from activity a join users u on u.id = a.user_id where u.deleted_at is null and ${realPersonU} and a.day >= ${from30}::date group by a.platform`,
    );
    const platforms: Tally = plat.map((r) => ({ name: PLATFORMS[r.platform], count: r.count })).sort(byCount);

    const vers = await many<{ platform: "ios" | "android"; version: string; count: number }>(
      db,
      sql`select a.platform, a.version, count(distinct a.user_id)::int as count from activity a join users u on u.id = a.user_id where u.deleted_at is null and ${realPersonU} and a.day >= ${from7}::date and a.platform in ('ios', 'android') and a.version is not null group by a.platform, a.version`,
    );
    const versions: Tally = vers.map((r) => ({ name: `${PLATFORMS[r.platform]} ${r.version}`, count: r.count })).sort(byCount);

    // Retention: the last 8 full weeks (Monday to Sunday). ponytail: the cohorts' sign-ups and every activity row of theirs
    // since (up to about 62 days of person-day-platform rows) are loaded and counted here on each view; fine for a few
    // thousand sign-ups a week, past that move it to one SQL count(distinct) grouped by cohort week and weeks after.
    const monday = addDays(today, -((new Date(dayMs(today)).getUTCDay() + 6) % 7)); // this week's Monday
    const firstWeek = addDays(monday, -56);
    const signups = await many<{ id: string; day: string }>(
      db,
      sql`select id, to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day from users where deleted_at is null and ${realPerson} and (created_at at time zone 'Asia/Kolkata')::date >= ${firstWeek}::date and (created_at at time zone 'Asia/Kolkata')::date < ${monday}::date`,
    );
    const seen = await many<{ user_id: string; day: string }>(
      db,
      sql`select a.user_id, to_char(a.day, 'YYYY-MM-DD') as day from activity a join users u on u.id = a.user_id where u.deleted_at is null and ${realPersonU} and a.day >= ${addDays(firstWeek, 7)}::date and (u.created_at at time zone 'Asia/Kolkata')::date >= ${firstWeek}::date and (u.created_at at time zone 'Asia/Kolkata')::date < ${monday}::date`,
    );
    const weekOf = (day: string) => Math.floor((dayMs(day) - dayMs(firstWeek)) / (7 * DAY)); // 0..7 for a sign-up, more for activity
    const cohort = new Map(signups.map((s) => [s.id, weekOf(s.day)]));
    const size = Array<number>(8).fill(0);
    for (const w of cohort.values()) size[w]!++;
    const back = Array.from({ length: 8 }, () => Array.from({ length: 4 }, () => new Set<string>()));
    for (const r of seen) {
      const w = cohort.get(r.user_id)!;
      const k = weekOf(r.day) - w - 1; // 0 = the week after sign-up
      if (k >= 0 && k < 4) back[w]![k]!.add(r.user_id);
    }
    const retention = Array.from({ length: 8 }, (_, w) => {
      const start = addDays(firstWeek, 7 * w);
      return {
        week: start,
        size: size[w]!,
        // null until the (k+1)th week after has fully ended (its next IST midnight has passed), for an empty cohort, or for
        // a week that began before the log did: unknown, never 0%.
        weeks: Array.from({ length: 4 }, (_, k) =>
          size[w] && dayMs(addDays(start, 7 * (k + 2))) - IST <= at && !!first?.day && addDays(start, 7 * (k + 1)) >= first.day
            ? Math.round((back[w]![k]!.size / size[w]!) * 100) / 100
            : null,
        ),
      };
    });

    const ins = await many<{ via: "phone" | "email" | "google" | "apple" | "passkey"; count: number }>(
      db,
      // Not Galaxy's own sign-ins (its sessions are named "Galaxy · …"): staff at work aren't people using Orbit. Each
      // session's latest check: a later step-up code replaces how it began.
      sql`select fresh_via as via, count(*)::int as count from sessions where created_at >= ${ts(at - 30 * DAY)} and fresh_via is not null and split_part(name, ' · ', 1) not in ('Galaxy', 'HQ') and user_id not in (select id from users where review is not null) group by fresh_via`,
    );
    const VIA = { phone: "Phone code", email: "Email code", google: "Google", apple: "Apple", passkey: "Passkey" } as const;
    const signIns: Tally = ins.map((r) => ({ name: VIA[r.via], count: r.count })).sort(byCount);

    const [w] = await many<{ phone: number; email: number; google: number; apple: number; passkey: number }>(
      db,
      sql`select (count(*) filter (where phone is not null))::int as phone, (count(*) filter (where email is not null))::int as email, (count(*) filter (where exists (select 1 from identities i where i.user_id = users.id and i.provider = 'google')))::int as google, (count(*) filter (where exists (select 1 from identities i where i.user_id = users.id and i.provider = 'apple')))::int as apple, (count(*) filter (where exists (select 1 from passkeys p where p.user_id = users.id)))::int as passkey from users where deleted_at is null and ${realPerson}`,
    );
    const ways: Tally = [
      { name: "Phone", count: w!.phone },
      { name: "Email", count: w!.email },
      { name: "Google", count: w!.google },
      { name: "Apple", count: w!.apple },
      { name: "Passkey", count: w!.passkey },
    ];

    // Age on today's IST date; no dob is "Not given". All six bands are kept so the order never changes.
    const [a] = await many<Record<"u18" | "a18" | "a25" | "a35" | "a45" | "none", number>>(
      db,
      sql`select (count(*) filter (where age < 18))::int as u18, (count(*) filter (where age between 18 and 24))::int as a18, (count(*) filter (where age between 25 and 34))::int as a25, (count(*) filter (where age between 35 and 44))::int as a35, (count(*) filter (where age >= 45))::int as a45, (count(*) filter (where age is null))::int as none from (select extract(year from age(${today}::date, dob))::int as age from users where deleted_at is null and ${realPerson}) x`,
    );
    const ages: Tally = [
      { name: "Under 18", count: a!.u18 },
      { name: "18–24", count: a!.a18 },
      { name: "25–34", count: a!.a25 },
      { name: "35–44", count: a!.a35 },
      { name: "45+", count: a!.a45 },
      { name: "Not given", count: a!.none },
    ];

    // The app's four choices (app/src/app/account/edit.tsx); anything else typed in through the API is "Other", so no
    // one's own words reach this page.
    const g = await many<{ name: string; count: number }>(
      db,
      sql`select case when gender is null then 'Not given' when gender in ('Woman', 'Man', 'Non-binary', 'Rather not say') then gender else 'Other' end as name, count(*)::int as count from users where deleted_at is null and ${realPerson} group by 1`,
    );
    const genders: Tally = g.sort(byCount);

    const ct = await many<{ name: string; count: number }>(db, sql`select city as name, count(*)::int as count from users where deleted_at is null and ${realPerson} and city is not null group by city`);
    const sorted = ct.sort(byCount);
    const rest = sorted.slice(10).reduce((n, r) => n + r.count, 0);
    const cities: Tally = rest ? [...sorted.slice(0, 10), { name: "Others", count: rest }] : sorted;

    // Percentiles over the accounts following at least one host: over all accounts the median is 0 until half follow.
    // percentile_disc picks a real count (no 1.5 hosts).
    const [f] = await many<{ people: number; following: number; p50: number | null; p90: number | null }>(
      db,
      sql`select (select count(*) from users where deleted_at is null and ${realPerson})::int as people, count(*)::int as following, (percentile_disc(0.5) within group (order by n))::int as p50, (percentile_disc(0.9) within group (order by n))::int as p90 from (select count(*) as n from follows f join users u on u.id = f.user_id where u.deleted_at is null and ${realPersonU} group by f.user_id) x`,
    );
    const follows = f!;

    const [d] = await many<{ pending: number; month: number }>(
      db,
      sql`select (count(*) filter (where deletion_due_at is not null and deleted_at is null))::int as pending, (count(*) filter (where deleted_at >= ${ts(at - 30 * DAY)}))::int as month from users where ${realPerson}`,
    );

    // Bookings: every one made in the last 30 days, whatever became of it. A booking's payment is found through its event
    // (payments are indexed on event_id). Free: a confirmed booking without money that landed.
    // A seat a friend claimed off a booking, or a ticket since passed on, isn't one more booking (APP16); its seat is counted.
    const own = sql`parent_id is null and passed_to is null`;
    const [bk] = await many<{ total: number; confirmed: number; cancelled: number; tickets: number; paid: number; p50: number | null; p90: number | null }>(
      db,
      sql`select (count(*) filter (where ${own}))::int as total, (count(*) filter (where status = 'confirmed' and ${own}))::int as confirmed, (count(*) filter (where status <> 'confirmed' and ${own}))::int as cancelled, coalesce(sum(quantity) filter (where status = 'confirmed'), 0)::int as tickets, (count(*) filter (where status = 'confirmed' and exists (select 1 from payments p where p.event_id = b.event_id and p.booking_id = b.id and p.status in ${LANDED})))::int as paid, (percentile_disc(0.5) within group (order by quantity) filter (where status = 'confirmed' and ${own}))::int as p50, (percentile_disc(0.9) within group (order by quantity) filter (where status = 'confirmed' and ${own}))::int as p90 from bookings b where ${realBooking} and created_at >= ${startOf(from30)}`,
    );
    const bkDays = await many<{ day: string; count: number }>(
      db,
      sql`select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day, count(*)::int as count from bookings b where ${own} and ${realBooking} and created_at >= ${startOf(from30)} group by 1`,
    );
    const src = await many<{ source: "orbit" | "host" | "other"; count: number }>(
      db,
      sql`select source, count(*)::int as count from bookings b where status = 'confirmed' and ${own} and ${realBooking} and created_at >= ${startOf(from30)} group by source`,
    );
    const SOURCE = { orbit: "Orbit app", host: "Host", other: "Other" } as const;
    const bookings = {
      total: bk!.total,
      confirmed: bk!.confirmed,
      cancelled: bk!.cancelled,
      tickets: bk!.tickets,
      days: fill30(at, bkDays),
      sources: src.map((r) => ({ name: SOURCE[r.source], count: r.count })).sort(byCount),
      paid: bk!.paid,
      free: bk!.confirmed - bk!.paid,
      perBooking: { p50: bk!.p50, p90: bk!.p90 },
    };

    const checkIn = await checkInCounts(db, at);

    // Revenue: Money holders only. Others get bookings' paid/free counts (read through payments) but never an amount.
    let revenue: AnalyticsStats["revenue"] = null;
    if (holds(c.var.actor, "payments")) {
      const [p] = await many<{ gross: number; orbit: number; payments: number; tickets: number; slots: number; p50: number | null; p90: number | null }>(
        db,
        // percentile_disc: a real payment's amount, never one between two.
        sql`select coalesce(sum(amount_paise), 0)::float8 as gross, coalesce(sum(buyer_fee_paise + commission_paise) filter (where status = 'paid'), 0)::float8 as orbit, count(*)::int as payments, coalesce(sum(amount_paise) filter (where kind = 'ticket'), 0)::float8 as tickets, coalesce(sum(amount_paise) filter (where kind = 'slot'), 0)::float8 as slots, (percentile_disc(0.5) within group (order by amount_paise))::int as p50, (percentile_disc(0.9) within group (order by amount_paise))::int as p90 from payments where status in ${LANDED} and created_at >= ${startOf(from30)}`,
      );
      const [rf] = await many<{ n: number }>(
        db,
        // Joined on the payment's own Razorpay id, as Money does: a paid-twice refund returns money never counted in gross.
        sql`select coalesce(sum(r.amount_paise), 0)::float8 as n from refunds r join payments p on p.id = r.payment_id and p.razorpay_payment_id = r.razorpay_payment_id where r.status = 'processed' and r.updated_at >= ${startOf(from30)}`,
      );
      revenue = {
        gross: p!.gross,
        orbit: p!.orbit,
        refunded: rf!.n,
        payments: p!.payments,
        days: (await revenueDays(db, at)).days,
        kinds: [
          { name: "Tickets", count: p!.tickets },
          { name: "Slots", count: p!.slots },
        ].sort(byCount),
        order: { p50: p!.p50, p90: p!.p90 },
      };
    }

    await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "analytics.view", data: { revenue: revenue !== null }, at: new Date(at) });
    const body: AnalyticsStats = {
      since: first?.day ?? null,
      active,
      days,
      platforms,
      versions,
      retention,
      signIns,
      ways,
      ages,
      genders,
      cities,
      follows,
      deletions: d!,
      bookings,
      checkIn,
      revenue,
    };
    return c.json(body satisfies AnalyticsStats);
  });

  return app;
}

/** The 90-day rule (owner, 19 Nov 2026: "90 days"): each older day's totals go to activity_days, then its rows go, in one transaction. */
export async function sweepActivity(db: Db, now: number) {
  const keepFrom = addDays(istDay(now), -89); // today and the 89 days before it are kept: 90 days
  await db.transaction(async (tx) => {
    // Any row left by a request that raced its account's deletion goes now, before it could be counted, and so does any
    // of an App Store or Play reviewer's account (auth/review.ts).
    await tx.execute(sql`delete from activity a using users u where u.id = a.user_id and (u.deleted_at is not null or u.review is not null)`);
    await tx.execute(
      sql`insert into activity_days (day, active, ios, android, web, app) select day, count(distinct user_id)::int, (count(distinct user_id) filter (where platform = 'ios'))::int, (count(distinct user_id) filter (where platform = 'android'))::int, (count(distinct user_id) filter (where platform = 'web'))::int, (count(distinct user_id) filter (where platform = 'app'))::int from activity where day < ${keepFrom}::date group by day on conflict do nothing`,
    );
    await tx.execute(sql`delete from activity where day < ${keepFrom}::date`);
  });
}
