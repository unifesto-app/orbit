import type { AnalyticsStats, DashboardStats } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { read } from "../../api";
import { Alert, Container, PageHeader, ui } from "../ui";
import { Big, Card, Gauge, Small } from "./board";
import { Audience, DayArea } from "./dashboard";
import d from "./dashboard.module.css";
import { inr } from "./money/tabs";

// The Dashboard (owner, 19 Nov 2026: "remove all in dashboard page", "add Analytics, Traction and all"; 3 Dec 2026: a
// board of cards like a reference shot, in Orbit's palette): Orbit's traction at a glance. API: GET /galaxy/dashboard,
// which sends only the blocks this staff member's features open, and for holders of People GET /galaxy/analytics too
// (the day-by-day, platforms, ages and retention). Each read is written to the audit log.

// The layout's "%s | Galaxy" template skips its own segment, so spell it out.
export const metadata: Metadata = { title: { absolute: "Dashboard | Galaxy" } };

export default function Dashboard() {
  return (
    <div className={ui.page}>
      <PageHeader title="Dashboard" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? Math.round((part / of) * 100) : 0);
const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });

async function Body() {
  await connection(); // read on each visit: written to the audit log
  const r = await read<DashboardStats>("/galaxy/dashboard");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const { people, waitlist, website, hosts, events, bookings, revenue, staff } = r.data;
  if (!people && !waitlist && !website && !hosts && !events && !bookings && !revenue && !staff)
    return (
      <Container title="Traction">
        <p className={ui.secondary}>Nothing here for your access yet: the Dashboard shows People, Hosts and events, Money and Staff numbers to those who hold them.</p>
      </Container>
    );
  // Analytics is People's: only its holders get the day-by-day. A failed read leaves those cards out, not the page.
  const a = people ? await read<AnalyticsStats>("/galaxy/analytics") : null;
  const t = a?.ok ? a.data : null;

  return (
    <>
      <div className={d.wrap}>
        <div className={d.board}>
          {people && (
            <>
              <Card title="Accounts" href="/users">
                <Big value={n(people.total)} />
                <p className={d.sub}>+{n(people.today)} today</p>
              </Card>
              <Card title="New this week" href="/analytics">
                <Big value={n(people.week)} now={people.week} before={people.prevWeek} />
                <p className={d.sub}>{n(people.prevWeek)} the week before</p>
              </Card>
              <Card title="Active this week" href="/analytics">
                <Big value={n(people.active.week)} />
                <p className={d.sub}>{n(people.active.day)} today so far</p>
              </Card>
            </>
          )}
          {t?.since && <Heatmap stats={t} />}
          {t && (
            <Card title={t.since ? "Active people" : "Sign-ups"} href="/analytics" className={d.wide}>
              <DayArea
                days={t.since ? t.days.map((x) => ({ day: x.day, count: x.active })) : (people?.days ?? [])}
                series={t.since ? "Active" : "Signed up"}
              />
            </Card>
          )}
          {people ? (
            <Compare title="Sign-ups, this week and last" now={people.week} before={people.prevWeek} noun="Sign-ups" />
          ) : bookings ? (
            <Compare title="Bookings, this week and last" now={bookings.week} before={bookings.prevWeek} noun="Bookings" />
          ) : null}
          {people && <Insight people={people} stats={t} />}
          {t && (
            <Card title="Audience" href="/analytics" className={d.wide}>
              <Audience ages={t.ages} genders={t.genders} total={people?.total ?? 0} />
            </Card>
          )}
          {people && (
            <Gauge
              title="Stickiness"
              href="/analytics"
              share={people.active.month ? pct(people.active.day, people.active.month) : null}
              label="DAU of MAU"
              sub="Of the month’s active people, how many used Orbit today."
            />
          )}
        </div>
      </div>

      <div className={d.more}>
        {waitlist && (
          <Card title="Waitlist" href="/prelaunch">
            <Small value={n(waitlist.total)} now={waitlist.week} before={waitlist.prevWeek} />
            <p className={d.sub}>+{n(waitlist.week)} this week</p>
          </Card>
        )}
        {website && (
          <Card title="Visitors, 7 days" href="/website">
            <Small value={n(website.visitors)} />
            <p className={d.sub}>
              {n(website.views)} page views{website.visitors ? `, ${pct(website.joined, website.visitors)}% joined` : ""}
            </p>
          </Card>
        )}
        {hosts && (
          <Card title="Hosts" href="/hosts">
            <Small value={n(hosts.total)} />
            <p className={d.sub}>
              {n(hosts.verified)} verified, {n(hosts.follows)} follows
            </p>
          </Card>
        )}
        {events && (
          <Card title="Events coming up" href="/events">
            <Small value={n(events.upcoming)} />
            <p className={d.sub}>
              {n(events.week)} published this week, {n(events.drafts)} drafts
            </p>
          </Card>
        )}
        {bookings && (
          <Card title="Bookings" href="/money/bookings">
            <Small value={n(bookings.week)} now={bookings.week} before={bookings.prevWeek} />
            <p className={d.sub}>This week, {bookings.checkInRate === null ? "no check-ins yet" : `${Math.round(bookings.checkInRate * 100)}% checked in over 30 days`}</p>
          </Card>
        )}
        {revenue && (
          <Card title="Paid this week" href="/money/payments">
            <Small value={inr(revenue.week)} now={revenue.week} before={revenue.prevWeek} />
            <p className={d.sub}>By buyers, {inr(revenue.orbitWeek)} of it Orbit’s fees</p>
          </Card>
        )}
        {staff && (
          <Card title="Staff" href="/staff">
            <Small value={n(staff.active)} />
            <p className={d.sub}>with access</p>
          </Card>
        )}
      </div>
    </>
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
    <Card title="Active people by day" href="/analytics" className={d.tall}>
      {max > 0 && (
        <ul className={d.heatLegend}>
          <li>
            <i className={d.none} aria-hidden="true" />
            None
          </li>
          <li>
            <i className={d.low} aria-hidden="true" />
            {t1 > 1 ? `1–${n(t1)}` : "1"}
          </li>
          {t2 > t1 && (
            <li>
              <i className={d.mid} aria-hidden="true" />
              {t2 > t1 + 1 ? `${n(t1 + 1)}–${n(t2)}` : n(t2)}
            </li>
          )}
          {max > t2 && (
            <li>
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
              <th scope="row">{monday(i)}</th>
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
          <strong>Busiest day:</strong> {weekday(busiest.day)} {short(busiest.day)}, with {n(busiest.active)} people active, {n(busiest.new)} of them new.
        </p>
      )}
    </Card>
  );
}

// Two numbers side by side as stacks of ten bars: this week in Sage (red when it fell), last week in Stone.
function Compare({ title, now, before, noun }: { title: string; now: number; before: number; noun: string }) {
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
    <Card title={title}>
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
            : `${noun} are ${change > 0 ? "up" : "down"} ${Math.abs(change)}% on last week.`}
      </p>
    </Card>
  );
}

// One line worth reading, in a Forest card: how many of a week's sign-ups came back the week after (the newest weekly
// cohort that has finished its first week), or, before there is one, how much of the month's people used Orbit this
// week. The ten bars show the same share, to the percent.
function Insight({ people, stats }: { people: NonNullable<DashboardStats["people"]>; stats: AnalyticsStats | null }) {
  const cohort = stats?.retention.findLast((c) => c.size > 0 && c.weeks[0] != null);
  const share = cohort ? Math.round(cohort.weeks[0]! * 100) : pct(people.active.week, people.active.month);
  const line: ReactNode = cohort ? (
    <>
      <mark>{share}%</mark> of the people who signed up in the week of {short(cohort.week)} came back the week after.
    </>
  ) : people.active.month ? (
    <>
      <mark>{share}%</mark> of this month’s people used Orbit in the last 7 days.
    </>
  ) : (
    <>Nobody has used Orbit while signed in yet this month.</>
  );
  return (
    <section className={d.insight}>
      <span className={d.tag}>Insight</span>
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
