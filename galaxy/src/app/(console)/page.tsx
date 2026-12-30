import { type AnalyticsStats, type DashboardStats, hasPage, type StaffPage } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { me, read } from "../../api";
import { hasQueue, waitingOn } from "../../waiting";
import { Alert, Loading, PageHeader, ui } from "../ui";
import { Card, Gauge, LoadingNumbers, type Num, Numbers } from "./board";
import { Audience, DayArea } from "./dashboard";
import d from "./dashboard.module.css";
import { inr } from "./money/tabs";

// The Dashboard (owner, 19 Nov 2026: "remove all in dashboard page", "add Analytics, Traction and all"; 23 Dec 2026: board
// G1, numbers and lists open on the page, cards only round graphs): Orbit's traction at a glance. API: GET /galaxy/dashboard,
// which sends only the blocks this staff member's pages open, and for holders of Analytics GET /galaxy/analytics too
// (the day-by-day, platforms, ages and retention). Each read is written to the audit log.

// The layout's "%s | Orbit Galaxy" template skips its own segment, so spell it out.
export const metadata: Metadata = { title: { absolute: "Dashboard | Orbit HQ" } };

export default function Dashboard() {
  return (
    <div className={ui.page}>
      <PageHeader title="Dashboard" />
      <Suspense
        fallback={
          <div className={`${d.wrap} ${d.dash}`}>
            <Loading />
            <LoadingNumbers />
          </div>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? Math.round((part / of) * 100) : 0);
const words = (v: number, one: string, many = `${one}s`) => (v === 1 ? one : many);
const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });

async function Body() {
  await connection(); // read on each visit: written to the audit log
  const [r, viewer] = await Promise.all([read<DashboardStats>("/galaxy/dashboard"), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  // Bookings has two pages: it links to the one this person holds, if either. Every other block comes only with its page.
  const to = (page: StaffPage, href: string) => (hasPage(viewer.ok ? viewer.data.staff : null, page) ? href : undefined);
  const { people, website, hosts, events, bookings, revenue, staff } = r.data;
  const waiting = waitingOn(r.data.waiting);
  // The people block is Analytics': only its holders get the day-by-day. A failed read leaves those cards out, not the page.
  const a = people ? await read<AnalyticsStats>("/galaxy/analytics") : null;
  const t = a?.ok ? a.data : null;

  const week: Num[] = [];
  if (website)
    week.push({
      value: n(website.visitors),
      label: "Visitors, 7 days",
      line: (
        <>
          <span className="num">{n(website.views)}</span> page {words(website.views, "view")}
        </>
      ),
      href: "/website",
    });
  if (hosts)
    week.push({
      value: n(hosts.total),
      label: "Hosts",
      line: (
        <>
          <span className="num">{n(hosts.verified)}</span> verified, <span className="num">{n(hosts.follows)}</span> {words(hosts.follows, "follow")}
        </>
      ),
      href: "/hosts",
    });
  if (events)
    week.push({
      value: n(events.upcoming),
      label: "Events coming up",
      line: (
        <>
          <span className="num">{n(events.week)}</span> published this week, <span className="num">{n(events.drafts)}</span> {words(events.drafts, "draft")}
        </>
      ),
      href: "/events",
    });
  if (bookings)
    week.push({
      value: n(bookings.week),
      label: "Bookings this week",
      now: bookings.week,
      before: bookings.prevWeek,
      line:
        bookings.checkInRate === null ? (
          "No check-ins yet"
        ) : (
          <>
            <span className="num">{Math.round(bookings.checkInRate * 100)}%</span> checked in over <span className="num">30</span> days
          </>
        ),
      href: to("bookings", "/money/bookings") ?? to("check-in", "/check-in"),
    });
  if (revenue)
    week.push({
      value: inr(revenue.week),
      label: "Paid this week",
      now: revenue.week,
      before: revenue.prevWeek,
      line: (
        <>
          By buyers, <span className="num">{inr(revenue.orbitWeek)}</span> of it Orbit’s fees
        </>
      ),
      href: "/money/payments",
    });
  if (staff) week.push({ value: n(staff.active), label: "Staff", line: "with access", href: "/staff" });

  if (!people && !week.length && !waiting.length)
    return (
      <p className={ui.secondary}>
        {/* Disputes have no line under Waiting on you till their page is built (HQ23 D5). */}
        {r.data.waiting?.disputes ? `Disputed payments to answer in Razorpay’s dashboard: ${r.data.waiting.disputes}.` : hasQueue(r.data.waiting) ? "Nothing is waiting on you." : "Nothing here for your access yet: the Dashboard shows each page’s numbers to those who hold it."}
      </p>
    );

  return (
    <div className={`${d.wrap} ${d.dash}`}>
      {people && (
        <Numbers
          items={[
            {
              value: n(people.total),
              label: "Accounts",
              line: (
                <>
                  <span className="num">+{n(people.today)}</span> today
                </>
              ),
            },
            {
              value: n(people.week),
              label: "New this week",
              now: people.week,
              before: people.prevWeek,
              line: (
                <>
                  <span className="num">{n(people.prevWeek)}</span> the week before
                </>
              ),
            },
            {
              value: n(people.active.week),
              label: "Active this week",
              now: people.active.week,
              // Only once the log covers the whole week before (its first day is the 17th of the 30).
              before: t?.since && t.since <= t.days[16]!.day ? people.active.prevWeek : undefined,
              line: (
                <>
                  <span className="num">{n(people.active.day)}</span> today so far
                </>
              ),
            },
          ]}
        />
      )}

      {waiting.length > 0 && (
        <section aria-labelledby="waiting" className={d.part}>
          <h2 id="waiting" className={d.section}>
            Waiting on you
          </h2>
          <ul className={d.waiting}>
            {waiting.map((w) => (
              <li key={w.words}>
                <Link href={w.href} prefetch={false} className={ui.btn}>
                  {n(w.count)} <span>{w.words}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(people || bookings) && (
        <div className={d.board}>
          {t && (
            <Card title={t.since ? "Active people" : "Sign-ups"} href="/analytics" className={d.wide}>
              <DayArea
                days={t.since ? t.days.map((x) => ({ day: x.day, count: x.active })) : (people?.days ?? [])}
                series={t.since ? "Active" : "Signed up"}
              />
            </Card>
          )}
          {t?.since && <Heatmap stats={t} />}
          {people ? (
            <Compare title="Sign-ups, this week and last" now={people.week} before={people.prevWeek} noun="Sign-ups" />
          ) : bookings ? (
            <Compare title="Bookings, this week and last" now={bookings.week} before={bookings.prevWeek} noun="Bookings" className={d.wide} />
          ) : null}
          {/* Without the day-by-day there are three cards for two columns: this one takes a row, so no gap is left. */}
          {people && <Insight people={people} stats={t} className={t?.since ? undefined : d.wide} />}
          {people && (
            <Gauge
              title="Stickiness"
              href="/analytics"
              share={people.active.month ? pct(people.active.day, people.active.month) : null}
              label="DAU of MAU"
              sub="Of the month’s active people, how many used Orbit today."
            />
          )}
          {t && (
            <Card title="Audience" className={d.wide}>
              <Audience ages={t.ages} genders={t.genders} total={people?.total ?? 0} />
            </Card>
          )}
        </div>
      )}

      {week.length > 0 && (
        <section aria-labelledby="week" className={d.part}>
          <h2 id="week" className={d.section}>
            This week
          </h2>
          <Numbers items={week} week />
        </section>
      )}
    </div>
  );
}

// The last 30 days by weekday, a row a week (Monday first): how many people were active each day, in three steps of
// the month's busiest day; a day with nobody is hatched. Under it, where they used Orbit.
function Heatmap({ stats }: { stats: AnalyticsStats }) {
  const days = stats.days;
  const max = Math.max(0, ...days.map((x) => x.active));
  const t1 = Math.ceil(max / 3);
  const t2 = Math.ceil((max * 2) / 3);
  const level = (v: number) => (v === 0 ? d.none : v <= t1 ? d.low : v <= t2 ? d.mid : d.high);
  // Pad the first week back to its Monday, then cut into weeks.
  const lead = days.length ? (new Date(`${days[0]!.day}T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells: (AnalyticsStats["days"][number] | null)[] = [...Array<null>(lead).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const monday = (w: number) => {
    const first = days[0]!.day;
    const ms = Date.parse(`${first}T00:00:00Z`) + (w * 7 - lead) * 86_400_000;
    return short(new Date(ms).toISOString().slice(0, 10));
  };
  const busiest = days.reduce<AnalyticsStats["days"][number] | null>((b, x) => (!b || x.active > b.active ? x : b), null);

  const platforms = stats.platforms.filter((p) => p.count > 0);
  const uses = platforms.reduce((s, p) => s + p.count, 0);

  return (
    <Card title="Active people by day" href="/analytics">
      {max > 0 && (
        <ul className={d.heatLegend}>
          <li>
            <i className={d.none} aria-hidden="true" />
            None
          </li>
          <li className="num">
            <i className={d.low} aria-hidden="true" />
            {t1 > 1 ? `1–${n(t1)}` : "1"}
          </li>
          {t2 > t1 && (
            <li className="num">
              <i className={d.mid} aria-hidden="true" />
              {t2 > t1 + 1 ? `${n(t1 + 1)}–${n(t2)}` : n(t2)}
            </li>
          )}
          {max > t2 && (
            <li className="num">
              <i className={d.high} aria-hidden="true" />
              {n(t2 + 1)}+
            </li>
          )}
        </ul>
      )}
      <table className={d.heat}>
        <caption className={d.srOnly}>People active each day, the last 30 days, a row a week</caption>
        <thead>
          <tr>
            <td />
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
              <th key={w} scope="col">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={i}>
              <th scope="row" className="num">
                {monday(i)}
              </th>
              {Array.from({ length: 7 }, (_, j) => {
                const c = w[j];
                return (
                  <td key={j}>
                    {c ? (
                      <span className={level(c.active)} title={`${weekday(c.day)} ${short(c.day)}: ${n(c.active)} active`}>
                        <span className={d.srOnly}>{n(c.active)}</span>
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {uses > 0 && (
        <>
          <div className={d.split} aria-hidden="true">
            {platforms.map((p, i) => (
              <span key={p.name} className={d[`seg${i % 5}`]} style={{ flexGrow: p.count }} />
            ))}
          </div>
          <ul className={d.splitKey}>
            {platforms.map((p) => (
              <li key={p.name}>
                <strong>{pct(p.count, uses)}%</strong>
                <span>{p.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {busiest && busiest.active > 0 && (
        <p className={d.note}>
          <strong>Busiest day:</strong>{" "}
          <span className="num">
            {weekday(busiest.day)} {short(busiest.day)}
          </span>
          , with <span className="num">{n(busiest.active)}</span> {words(busiest.active, "person", "people")} active, <span className="num">{n(busiest.new)}</span> of them new.
        </p>
      )}
    </Card>
  );
}

// Two numbers side by side as stacks of ten bars: this week in Lilac (red when it fell), last week in Stone.
function Compare({ title, now, before, noun, className }: { title: string; now: number; before: number; noun: string; className?: string }) {
  const top = Math.max(now, before, 1);
  const bars = (v: number) => Math.round((v / top) * 10);
  const change = before === 0 ? null : Math.round(((now - before) / before) * 100);
  const col = (label: string, v: number, tone: string) => (
    <div className={d.col}>
      <span className={d.value}>{n(v)}</span>
      <span className={d.sub}>{label}</span>
      <div className={d.stack} aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} className={10 - i <= bars(v) ? tone : undefined} />
        ))}
      </div>
    </div>
  );
  return (
    <Card title={title} className={className}>
      <div className={d.cols}>
        {col("This week", now, now < before ? d.fell : d.rose)}
        {col("Last week", before, d.past)}
      </div>
      <p className={d.note}>
        <strong>Change:</strong>{" "}
        {change === null
          ? now
            ? `${noun} started this week: none the week before.`
            : `No ${noun.toLowerCase()} this week or last.`
          : change === 0
            ? `${noun} held level with last week.`
            : (
              <>
                {noun} are {change > 0 ? "up" : "down"} <span className="num">{Math.abs(change)}%</span> on last week.
              </>
            )}
      </p>
    </Card>
  );
}

// One line worth reading, in the one filled card: how many of a week's sign-ups came back the week after (the newest weekly
// cohort that has finished its first week), or, before there is one, how much of the month's people used Orbit this
// week. The ten bars show the same share, to the percent.
function Insight({ people, stats, className }: { people: NonNullable<DashboardStats["people"]>; stats: AnalyticsStats | null; className?: string }) {
  const cohort = stats?.retention.findLast((c) => c.size > 0 && c.weeks[0] != null);
  const share = cohort ? Math.round(cohort.weeks[0]! * 100) : pct(people.active.week, people.active.month);
  const line: ReactNode = cohort ? (
    <>
      <mark className="num">{share}%</mark> of the people who signed up in the week of <span className="num">{short(cohort.week)}</span> came back the week after.
    </>
  ) : people.active.month ? (
    <>
      <mark className="num">{share}%</mark> of this month’s people used Orbit in the last 7 days.
    </>
  ) : (
    <>Nobody has used Orbit while signed in yet this month.</>
  );
  return (
    <section aria-label="Insight" className={className ? `${d.insight} ${className}` : d.insight}>
      <p className={d.insightLine}>{line}</p>
      <div className={d.meter} aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          // Each bar holds a tenth: 74% fills seven and 40% of the eighth.
          <i key={i}>
            <b style={{ width: `${Math.min(1, Math.max(0, share / 10 - i)) * 100}%` }} />
          </i>
        ))}
      </div>
    </section>
  );
}
