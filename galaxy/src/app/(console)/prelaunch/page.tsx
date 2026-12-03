import { deviceOf, type Feature, FEATURES, type InterestList, type InterestStats, SHARED, sourceOf } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Container, PageHeader, Pages, ui } from "../../ui";
import { Big, Card, Gauge, Note, Rows, Small } from "../board";
import { Columns, DayArea } from "../dashboard";
import d from "../dashboard.module.css";
import s from "./page.module.css";

// Prelaunch (owner, 17 Nov 2026: "create a page in galaxy web - prelaunch in that display all the info"): everyone on
// the landing page's waitlist, newest first, with the features they want and what their visit said. Rows from before
// 18 Nov 2026 have an email only. API: GET /galaxy/prelaunch, for holders of People.
export const metadata: Metadata = { title: "Prelaunch" };

export default function Prelaunch({ searchParams }: PageProps<"/prelaunch">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Prelaunch" />
      <Suspense fallback={null}>
        <Analytics searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const n = (v: number) => v.toLocaleString("en-IN");
// "12 am", "3 pm".
const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

// A time as staff read it, in India's time.
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

// "Chrome on iPhone", read as the analytics read it (contract deviceOf); the whole string is on hover.
function device(ua?: string) {
  if (!ua) return null;
  const { app, os } = deviceOf(ua);
  return app && os ? `${app} on ${os}` : (app ?? os ?? "Other");
}

// "India" from Cloudflare's "IN"; a code it can't name stays as it is.
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const country = (code: string) => {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
};

// The whole waitlist summed up (API GET /galaxy/prelaunch/stats), above the list, as the Dashboard's board (owner,
// 3 Dec 2026). Only joins are kept: no visits, so no conversion.
// Short names for the chart, where FEATURES' full labels would be cut.
const WANTS: Record<Feature, string> = {
  fests: "Fests",
  slots: "Turf, courts, gaming",
  hackathons: "Hackathons",
  inroom: "inRoom at meetups",
  performers: "Comedians and bands",
  host: "Hosting events",
};

async function Analytics({ searchParams }: Pick<PageProps<"/prelaunch">, "searchParams">) {
  const page = (await searchParams).page;
  if (page && page !== "1") return null; // on the first page only, so paging the list doesn't sum it all again
  await connection();
  const r = await read<InterestStats>("/galaxy/prelaunch/stats");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  const shared = t.sources.find((x) => x.name === SHARED)?.count ?? 0;
  const picked = t.asked - t.wantedNone;
  return (
    <div className={d.wrap}>
      <div className={d.board}>
        <Card title="People">
          <Big value={n(t.total)} />
          <p className={d.sub}>On the waitlist</p>
        </Card>
        <Card title="Joined today">
          <Big value={n(t.today)} />
          <p className={d.sub}>Since midnight, India time</p>
        </Card>
        <Card title="Last 7 days">
          <Big value={n(t.week)} />
          <p className={d.sub}>Today included</p>
        </Card>
        <Gauge
          title="Picked a feature"
          share={t.asked ? Math.round((picked / t.asked) * 100) : null}
          label="of those asked"
          sub={`${n(t.wantedNone)} picked none.${t.asked < t.total ? ` The first ${n(t.total - t.asked)} joined before features were asked.` : ""}`}
        />

        <Card title="Joins a day" className={d.wide}>
          <DayArea days={t.days} series="Joined" />
        </Card>
        <Card title="What they want">
          <Rows of={t.asked} data={t.wants.map((w) => ({ name: WANTS[w.feature], count: w.count }))} />
          <Note>A person can pick several.</Note>
        </Card>
        <Card title="Where they came from">
          <Rows data={t.sources} of={t.total} />
        </Card>

        <Card title="Hour they join" className={d.wide}>
          <Columns data={t.hours.map((count, h) => ({ name: hourName(h), count }))} series="Joined" label="Joins by hour of day, India time" interval={2} />
        </Card>
        <Card title="Age">
          <Columns data={t.ages} series="People" label="People by age" />
          <p className={d.sub}>Median age {t.medianAge ?? "–"}</p>
        </Card>
        <Card title="From shares">
          <Small value={n(shared)} />
          <p className={d.sub}>Joined from a link someone shared</p>
        </Card>

        <Card title="Phone or computer">
          <Rows data={t.os} of={t.total} />
        </Card>
        <Card title="Browser or app">
          <Rows data={t.apps} of={t.total} />
        </Card>
        <Card title="Cities">
          <Rows data={t.cities} />
          <Note>
            From Cloudflare, for joins since 18 Nov 2026: {n(t.located)} of {n(t.total)} so far.
          </Note>
        </Card>
        <Card title="Email domains">
          <Rows data={t.emailDomains} of={t.total} />
          <Note>College and work domains show where people study and work.</Note>
        </Card>
        {t.campaigns.length > 0 && (
          <Card title="Tagged links">
            <Rows data={t.campaigns} />
          </Card>
        )}
        <Card title="Countries">
          <Rows data={t.countries.map((x) => ({ ...x, name: country(x.name) }))} />
        </Card>
      </div>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/prelaunch">, "searchParams">) {
  await connection(); // the list is written to the audit log: never for a prefetch
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const r = await read<InterestList>(`/galaxy/prelaunch?page=${encodeURIComponent(page ?? "1")}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const list = r.data;
  return (
    <Container title="Waitlist" count={list.total}>
      {list.people.length === 0 ? (
        <p className={ui.secondary}>Nobody yet.</p>
      ) : (
        <div className={s.scroll}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>WhatsApp</th>
                <th>Date of birth</th>
                <th>Wants</th>
                <th>Email</th>
                <th>Joined</th>
                <th>Country</th>
                <th>Region, city</th>
                <th>Came from</th>
                <th>Campaign</th>
                <th>Device</th>
                <th>Languages</th>
                <th>Time zone</th>
                <th>Screen</th>
                <th>IP address</th>
              </tr>
            </thead>
            <tbody>
              {list.people.map((p) => (
                <tr key={p.id}>
                  <td>{p.name ?? "–"}</td>
                  <td>{p.phone ?? "–"}</td>
                  <td>{p.dob ?? "–"}</td>
                  <td>{p.features.map((f) => FEATURES[f] ?? f).join(", ") || "–"}</td>
                  <td>{p.email ?? "–"}</td>
                  <td>{when(p.createdAt)}</td>
                  <td>{p.country ?? "–"}</td>
                  <td>{[p.region, p.city].filter(Boolean).join(", ") || "–"}</td>
                  <td title={p.referrer}>{sourceOf(p)}</td>
                  <td>{p.utm ? Object.entries(p.utm).map(([k, v]) => `${k.replace(/^utm_/, "")}: ${v}`).join(", ") : "–"}</td>
                  <td title={p.userAgent}>{device(p.userAgent) ?? "–"}</td>
                  <td title={p.acceptLanguage}>{p.language ?? p.acceptLanguage?.split(",")[0] ?? "–"}</td>
                  <td>{p.timezone ?? "–"}</td>
                  <td>{p.screen ?? "–"}</td>
                  <td>{p.ip ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pages path="/prelaunch" {...list} />
    </Container>
  );
}
