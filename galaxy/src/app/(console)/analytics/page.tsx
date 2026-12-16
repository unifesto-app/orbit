import type { AnalyticsStats } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, PageHeader, ui } from "../../ui";
import { Big, Card, Facts, Gauge, Note, Rows, Small } from "../board";
import { Audience, DayArea } from "../dashboard";
import d from "../dashboard.module.css";
import { inr } from "../money/tabs";

// Analytics (owner, 19 Nov 2026: "user analytics, mau, dau etc", "app analytics and more"; 3 Dec 2026: the Dashboard's
// board of cards): who uses Orbit, how often, on what, and whether they come back. Active people come from the API's
// activity log (api/src/activity.ts): one row per person a day, kept 90 days, so the charts start on the day the log
// did. Days are India's. API: GET /galaxy/analytics, for holders of People; each read is written to the audit log.
// Bookings and check-in (X17) for the same readers; revenue only for holders of Money (the API sends null to the rest).
export const metadata: Metadata = { title: "Analytics" };

export default function Analytics() {
  return (
    <div className={ui.page}>
      <PageHeader title="Analytics" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? Math.round((part / of) * 100) : 0);
const share = (v: number | null) => (v === null ? null : Math.round(v * 100));
const maybe = (v: number | null, f: (v: number) => string = n) => (v === null ? "–" : f(v));
const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

async function Body() {
  await connection(); // read on each visit: written to the audit log
  const r = await read<AnalyticsStats>("/galaxy/analytics");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  const a = t.active;
  const accounts = t.follows.people;
  const b = t.bookings;
  const m = t.revenue;

  return (
    <>
      <div className={d.wrap}>
        <div className={d.board}>
          <Card title="Today (DAU)">
            <Big value={n(a.day)} />
            <p className={d.sub}>So far today</p>
          </Card>
          <Card title="Last 7 days (WAU)">
            <Big value={n(a.week)} />
            <p className={d.sub}>Distinct people active</p>
          </Card>
          <Card title="Last 30 days (MAU)">
            <Big value={n(a.month)} />
            <p className={d.sub}>Distinct people active</p>
          </Card>
          <Gauge title="Stickiness" share={a.month ? pct(a.day, a.month) : null} label="DAU of MAU" sub="Of the month’s active people, how many used Orbit today." />

          {t.since ? (
            <>
              <Card title="Active people a day" className={d.wide}>
                <DayArea days={t.days.map((x) => ({ day: x.day, count: x.active }))} series="Active" />
              </Card>
              <Card title="New people a day" className={d.wide}>
                <DayArea days={t.days.map((x) => ({ day: x.day, count: x.new }))} series="New" />
              </Card>
            </>
          ) : (
            <Card title="Active people a day" className={d.wide}>
              <Note lead="Nobody counted yet.">The log starts with the first signed-in use.</Note>
            </Card>
          )}

          <Card title="Retention" className={d.wide}>
            {t.retention.some((w) => w.size) ? <Retention rows={t.retention} /> : <p className={d.muted}>No sign-ups in the last 8 full weeks yet.</p>}
          </Card>
          <Card title="Platforms, 30 days">
            <Rows data={t.platforms} of={a.month} />
          </Card>
          <Card title="App versions, 7 days">
            <Rows data={t.versions} of={a.week} />
          </Card>

          <Card title="Audience" className={d.wide}>
            <Audience ages={t.ages} genders={t.genders} total={accounts} />
          </Card>
          <Card title="Cities">
            <Rows data={t.cities} of={accounts} />
          </Card>
          <Gauge
            title="Following a host"
            share={accounts ? pct(t.follows.following, accounts) : null}
            label="of accounts"
            sub={
              t.follows.following
                ? `${n(t.follows.following)} people. A follower follows ${maybe(t.follows.p50)} hosts at the median, ${maybe(t.follows.p90)} at the 90th percentile.`
                : "Nobody follows a host yet."
            }
          />

          <Card title="Sign-ins, 30 days">
            <Rows data={t.signIns} />
          </Card>
          <Card title="Ways to sign in set up">
            <Rows data={t.ways} of={accounts} />
          </Card>
          <Card title="Deletions">
            <Facts
              facts={[
                ["Waiting out 30 days", n(t.deletions.pending)],
                ["Deleted, 30 days", n(t.deletions.month)],
              ]}
            />
          </Card>
        </div>
      </div>

      <h2 className={d.section}>Bookings and check-in, last 30 days</h2>
      <div className={d.wrap}>
        <div className={d.board}>
          <Card title="Bookings made">
            <Big value={n(b.total)} />
            <p className={d.sub}>Whatever became of them</p>
          </Card>
          <Card title="Still confirmed">
            <Big value={n(b.confirmed)} />
            <p className={d.sub}>
              <span className="num">{n(b.cancelled)}</span> cancelled
            </p>
          </Card>
          <Card title="Tickets">
            <Big value={n(b.tickets)} />
            <p className={d.sub}>On confirmed bookings</p>
          </Card>
          <Gauge
            title="Check-in rate"
            share={share(t.checkIn.rate)}
            label="of tickets"
            sub={t.checkIn.tickets ? `${n(t.checkIn.admitted)} of ${n(t.checkIn.tickets)} tickets at ${n(t.checkIn.events)} events that ended.` : "No event with tickets has ended yet."}
          >
            <Facts
              facts={[
                ["An event, median", maybe(share(t.checkIn.p50), (v) => `${v}%`)],
                ["Lowest tenth", maybe(share(t.checkIn.p10), (v) => `${v}%`)],
              ]}
            />
          </Gauge>

          <Card title="Bookings a day" className={d.wide}>
            <DayArea days={b.days} series="Booked" />
          </Card>
          <Card title="Where bookings came from">
            <Rows data={b.sources} of={b.confirmed} />
          </Card>
          <Card title="Paid and free">
            <Rows
              data={[
                { name: "Paid", count: b.paid },
                { name: "Free", count: b.free },
              ]}
              of={b.confirmed}
            />
            <Facts
              facts={[
                ["Tickets a booking, median", maybe(b.perBooking.p50)],
                ["90th percentile", maybe(b.perBooking.p90)],
              ]}
            />
          </Card>
        </div>
      </div>

      {m && (
        <>
          <h2 className={d.section}>Revenue, last 30 days</h2>
          <div className={d.wrap}>
            <div className={d.board}>
              <Card title="Paid by buyers">
                <Small value={inr(m.gross)} />
                <p className={d.sub}>
                  <span className="num">{n(m.payments)}</span> payments
                </p>
              </Card>
              <Card title="Orbit’s fees">
                <Small value={inr(m.orbit)} />
                <p className={d.sub}>Buyer fee and commission</p>
              </Card>
              <Card title="Refunded">
                <Small value={inr(m.refunded)} />
              </Card>
              <Card title="A payment">
                <Facts
                  facts={[
                    ["Median", maybe(m.order.p50, inr)],
                    ["90th percentile", maybe(m.order.p90, inr)],
                  ]}
                />
              </Card>
              <Card title="Paid a day" className={d.wide}>
                <DayArea days={m.days.map((x) => ({ day: x.day, count: Math.round(x.count / 100) }))} series="Paid" unit="inr" />
              </Card>
              <Card title="Paid by kind" className={d.wide}>
                <Rows data={m.kinds.map((k) => ({ ...k, value: inr(k.count) }))} />
              </Card>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// Weekly sign-up cohorts, newest last: the share of each that came back in each of the four weeks after, as steps
// (under a fifth, under two fifths, more). A blank while that week is still going.
function Retention({ rows }: { rows: AnalyticsStats["retention"] }) {
  const step = (s: number) => (s === 0 ? d.none : s < 0.2 ? d.low : s < 0.4 ? d.mid : d.high);
  return (
    <table className={d.cohorts}>
      <caption className={d.srOnly}>Share of each week’s sign-ups active in each of the four weeks after</caption>
      <thead>
        <tr>
          <th scope="col">Week of</th>
          <th scope="col">People</th>
          {[1, 2, 3, 4].map((w) => (
            <th key={w} scope="col">
              Week {w}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.week}>
            <th scope="row" className="num">
              {short(r.week)}
            </th>
            <td>{n(r.size)}</td>
            {r.weeks.map((s, i) => (
              <td key={i}>{s === null || !r.size ? null : <span className={step(s)}>{Math.round(s * 100)}%</span>}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
