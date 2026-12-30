import type { SiteStats } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, Container, ListTable, Loading, PageHeader, ui } from "../../ui";
import { Card, LoadingNumbers, Note, type Num, Numbers, Rows } from "../board";
import { DayArea } from "../dashboard";
import d from "../dashboard.module.css";

// Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web", "Our own visit log"): visits to heyorbit.in
// from the site's own log (contract visit.ts): no cookies, each visitor a code that changes daily, so a visitor here is
// a visitor-day.
// API: GET /galaxy/website/stats, for holders of People. Laid out as board G4 (owner, 23 Dec 2026):
// numbers and the Pages table open on the page, cards only round graphs.
export const metadata: Metadata = { title: "Website" };

export default function Website() {
  return (
    <div className={ui.page}>
      <PageHeader title="Website" />
      <Suspense
        fallback={
          <div className={`${d.wrap} ${d.insights}`}>
            <Loading />
            <LoadingNumbers n={4} size={56} />
          </div>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
const count = (v: number, one: string, many: string) => `${n(v)} ${v === 1 ? one : many}`;
// "42 s", "3 min 5 s".
const secs = (s: number | null) => {
  if (s === null) return "–";
  const n = Math.round(s);
  return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min ${n % 60} s`;
};
const day = (x: string) => new Date(`${x}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Core Web Vitals in words, by Google's thresholds (good, then poor): the 75th percentile of views.
function speed(label: string, v: number | null, good: number, poor: number, show: (v: number) => string): Num {
  if (v === null) return { label, value: "–" };
  const [tone, word] = v <= good ? (["success", "Good"] as const) : v <= poor ? (["warning", "Needs work"] as const) : (["error", "Poor"] as const);
  return { label, value: show(v), line: <Badge tone={tone}>{word}</Badge> };
}
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const msOf = (ms: number) => `${ms} ms`;

async function Body() {
  await connection(); // read on each visit: written to the audit log
  const r = await read<SiteStats>("/galaxy/website/stats");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  if (!t.since)
    return (
      <Container title="Visits">
        <Note lead="No visits logged yet.">They show here once the site with the visit log is live.</Note>
      </Container>
    );
  return (
    <div className={`${d.wrap} ${d.insights}`}>
      <Numbers
        size={56}
        items={[
          { value: n(t.visitors), label: "Visitors", line: "Last 30 days, a visitor counted once a day" },
          { value: n(t.views), label: "Page views", line: "Last 30 days" },
          {
            value: n(t.today.visitors),
            label: "Visitors today",
            line: (
              <>
                <span className="num">{n(t.today.views)}</span> {t.today.views === 1 ? "page view" : "page views"} so far
              </>
            ),
          },
          { value: secs(t.seconds), label: "Time on a page", line: "The median a view, all pages" },
        ]}
      />

      <div className={d.board}>
        <Card title="Visitors a day" className={d.wide}>
          <DayArea days={t.days.map((x) => ({ day: x.day, count: x.visitors }))} series="Visitors" />
          <Note
            lead={
              <>
                Logged since <span className="num">{day(t.since)}</span>.
              </>
            }
          >
            Visits from browsers that block the log aren&apos;t counted here.
          </Note>
        </Card>
        <Card title="Where visitors came from">
          <Rows data={t.sources.map((s) => ({ name: s.name, count: s.visitors }))} of={t.visitors} />
          <Note>Each visitor counts under the source of their first page that day.</Note>
        </Card>
        <Card title="Phone or computer">
          <Rows data={t.os} of={t.visitors} />
        </Card>
      </div>

      <Container title="Pages">
        {t.pages.length ? (
          <ListTable label="Pages">
            <thead>
              <tr>
                <th scope="col">Page</th>
                <th scope="col" className={ui.amount}>
                  Views
                </th>
                <th scope="col" className={ui.amount}>
                  Visitors
                </th>
                <th scope="col" className={ui.amount}>
                  Time
                </th>
              </tr>
            </thead>
            <tbody>
              {t.pages.map((p) => (
                <tr key={p.name}>
                  <th scope="row" className={d.path}>
                    {p.name}
                  </th>
                  <td className={`num ${ui.amount}`}>{n(p.views)}</td>
                  <td className={`num ${ui.amount}`}>{n(p.visitors)}</td>
                  <td className={`num ${ui.amount}`}>{secs(p.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        ) : (
          <p className={ui.secondary}>Nothing yet.</p>
        )}
        <Note>Time is the median a view, counting only while the page was on screen.</Note>
      </Container>

      <Container title="Speed">
        <Numbers
          size={24}
          items={[
            speed("Load (largest paint)", t.vitals.lcp, 2500, 4000, sec),
            speed("Response to taps (INP)", t.vitals.inp, 200, 500, msOf),
            speed("Layout shift (CLS)", t.vitals.cls, 0.1, 0.25, String),
            speed("Server response (TTFB)", t.vitals.ttfb, 800, 1800, msOf),
          ]}
        />
        <Note>
          {t.vitals.samples
            ? `The slowest quarter of ${count(t.vitals.samples, "view", "views")} is at or above these, by Google’s Core Web Vitals.`
            : "Load times show once visits from real browsers are logged."}
        </Note>
      </Container>

      <div className={d.board}>
        <Card title="Browser or app">
          <Rows data={t.apps} of={t.visitors} />
        </Card>
        <Card title="Countries">
          <Rows data={t.countries.map((x) => ({ ...x, name: country(x.name) }))} of={t.visitors} />
        </Card>
        <Card title="Cities" className={d.wide}>
          <Rows data={t.cities} of={t.visitors} />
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
