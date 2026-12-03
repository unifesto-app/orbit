import type { SiteStats } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, PageHeader, ui } from "../../ui";
import { Big, Card, Facts, Gauge, Note, Rows, Small } from "../board";
import { DayArea } from "../dashboard";
import d from "../dashboard.module.css";

// Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web", "Our own visit log"): visits to heyorbit.in
// from the site's own log (contract visit.ts): no cookies, each visitor a code that changes daily, so a visitor here is
// a visitor-day. Conversion is read from the log alone, joins and visits alike, so it starts on the day the log did.
// API: GET /galaxy/website/stats, for holders of People. Laid out as the Dashboard's board (owner, 3 Dec 2026).
export const metadata: Metadata = { title: "Website" };

export default function Website() {
  return (
    <div className={ui.page}>
      <PageHeader title="Website" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : "–");
const count = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;
// "42 s", "3 min 5 s".
const secs = (s: number | null) => {
  if (s === null) return "–";
  const n = Math.round(s);
  return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min ${n % 60} s`;
};
const day = (x: string) => new Date(`${x}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Core Web Vitals in words, by Google's thresholds (good, then poor): the 75th percentile of views.
const rate = (v: number | null, good: number, poor: number, show: (v: number) => string): [string, string] =>
  v === null ? ["–", ""] : [show(v), v <= good ? "Good" : v <= poor ? "Needs work" : "Poor"];
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const msOf = (ms: number) => `${ms} ms`;

async function Body() {
  await connection(); // read on each visit: written to the audit log
  const r = await read<SiteStats>("/galaxy/website/stats");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  if (!t.since)
    return (
      <Card title="Visits">
        <Note lead="No visits logged yet.">They show here once the site with the visit log is live.</Note>
      </Card>
    );
  const f = t.funnel;
  return (
    <div className={d.wrap}>
      <div className={d.board}>
        <Card title="Visitors">
          <Big value={n(t.visitors)} />
          <p className={d.sub}>Last 30 days, a visitor counted once a day</p>
        </Card>
        <Card title="Page views">
          <Big value={n(t.views)} />
          <p className={d.sub}>Last 30 days</p>
        </Card>
        <Card title="Visitors today">
          <Big value={n(t.today.visitors)} />
          <p className={d.sub}>{count(t.today.views, "page view", "page views")} so far</p>
        </Card>
        <Gauge title="Joined" share={f.visitors ? Math.round((f.joined / f.visitors) * 100) : null} label="of visitors" sub={`${n(f.joined)} of ${n(f.visitors)} visitors joined the waitlist.`} />

        <Card title="Visitors a day" className={d.wide}>
          <DayArea days={t.days.map((x) => ({ day: x.day, count: x.visitors }))} series="Visitors" />
          <Note lead={`Logged since ${day(t.since)}.`}>Joins before then, and visits from browsers that block the log, aren&apos;t counted here.</Note>
        </Card>
        <Card title="From visit to join">
          <Rows
            of={f.visitors}
            data={[
              { name: "Visited", count: f.visitors },
              { name: "Started the form", count: f.started },
              { name: "Got a code", count: f.code },
              { name: "Joined", count: f.joined },
            ]}
          />
        </Card>
        <Card title="Where visitors came from">
          <Rows data={t.sources.map((s) => ({ name: s.name, count: s.visitors, value: `${n(s.visitors)} · ${n(s.joined)} joined (${pct(s.joined, s.visitors)})` }))} />
          <Note>Each visitor counts under the source of their first page that day.</Note>
        </Card>

        <Card title="Pages" className={d.wide}>
          <Rows data={t.pages.map((p) => ({ name: p.name, count: p.views, value: `${count(p.views, "view", "views")} · ${count(p.visitors, "visitor", "visitors")} · ${secs(p.seconds)}` }))} />
          <Note>Time is the median a view, counting only while the page was on screen.</Note>
        </Card>
        <Card title="Speed">
          <Facts
            facts={[
              ["Load (largest paint)", ...rate(t.vitals.lcp, 2500, 4000, sec)],
              ["Response to taps (INP)", ...rate(t.vitals.inp, 200, 500, msOf)],
              ["Layout shift (CLS)", ...rate(t.vitals.cls, 0.1, 0.25, String)],
              ["Server response (TTFB)", ...rate(t.vitals.ttfb, 800, 1800, msOf)],
            ]}
          />
          <Note>
            {t.vitals.samples
              ? `The slowest quarter of ${count(t.vitals.samples, "view", "views")} is at or above these, by Google’s Core Web Vitals.`
              : "Load times show once visits from real browsers are logged."}
          </Note>
        </Card>
        <Card title="Time on a page">
          <Small value={secs(t.seconds)} />
          <p className={d.sub}>The median a view, all pages</p>
        </Card>

        <Card title="Phone or computer">
          <Rows data={t.os} of={t.visitors} />
        </Card>
        <Card title="Browser or app">
          <Rows data={t.apps} of={t.visitors} />
        </Card>
        <Card title="Cities">
          <Rows data={t.cities} of={t.visitors} />
        </Card>
        <Card title="Countries">
          <Rows data={t.countries.map((x) => ({ ...x, name: country(x.name) }))} of={t.visitors} />
        </Card>
      </div>
    </div>
  );
}

// "India" from Cloudflare's "IN"; a code it can't name stays as it is.
const regions = new Intl.DisplayNames(["en"], { type: "region" });
function country(code: string) {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}
