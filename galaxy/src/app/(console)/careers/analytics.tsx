import type { CareersStats } from "@orbit/contract";
import { connection } from "next/server";
import { read } from "../../../api";
import { Alert } from "../../ui";
import { Big, Card, Gauge, Note, Rows } from "../board";
import { DayArea } from "../dashboard";
import d from "../dashboard.module.css";

// Careers analytics (owner, 22 Nov 2026: "bring analytics for careers"; API: GET /galaxy/careers/stats, for holders of
// People), above the openings: applications from the applications table, visitors and sources from the site's own
// cookieless visit log (a visitor is a visitor-day; "applied" is a careers visit the Apply form was sent from). Laid
// out as the Dashboard's board (owner, 3 Dec 2026).

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : "–");

export async function Analytics() {
  await connection(); // the read is written to the audit log: never for a prefetch
  const r = await read<CareersStats>("/galaxy/careers/stats");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  const f = t.funnel;
  return (
    <div className={d.wrap}>
      <div className={d.board}>
        <Card title="Applications">
          <Big value={n(t.total)} />
          <p className={d.sub}>On file now</p>
        </Card>
        <Card title="Today">
          <Big value={n(t.today)} />
          <p className={d.sub}>Since midnight, India time</p>
        </Card>
        <Card title="Last 7 days">
          <Big value={n(t.week)} />
          <p className={d.sub}>Today included</p>
        </Card>
        <Gauge
          title="Opened a role and applied"
          share={f.opening ? Math.round((f.applied / f.opening) * 100) : null}
          label="of those who opened one"
          sub={
            <>
              <span className="num">{n(f.applied)}</span> of <span className="num">{n(f.opening)}</span> careers visitors.
            </>
          }
        />

        <Card title="Applications a day" className={d.wide}>
          <DayArea days={t.days} series="Applications" />
          <Note>Visitors are the last 30 days of the careers pages, a visitor counted once a day. Times are India&apos;s.</Note>
        </Card>
        <Card title="Pipeline">
          <Rows data={t.statuses} of={t.total} />
        </Card>
        <Card title="From visit to application">
          <Rows
            of={t.visitors}
            data={[
              { name: "Visited careers", count: t.visitors },
              { name: "Saw the list", count: f.list },
              { name: "Opened a role", count: f.opening },
              { name: "Applied", count: f.applied },
            ]}
          />
          <Note>Some visitors open a role from a link without seeing the list.</Note>
        </Card>

        <Card title="Where visitors came from" className={d.wide}>
          <Rows
            data={t.sources.map((s) => ({
              name: s.name,
              count: s.visitors,
              value: (
                <>
                  {n(s.visitors)} · {n(s.applied)}
                  <span className={d.words}> applied </span>({pct(s.applied, s.visitors)})
                </>
              ),
            }))}
          />
          <Note>
            Each visitor counts under the source of their first careers page that day. Applications sent before sources were tracked aren&apos;t counted as applied here.
          </Note>
        </Card>
        <Card title="By city">
          <Rows data={t.cities} of={t.total} />
        </Card>
        <Card title="Open roles">
          <Big value={n(t.open)} />
          <p className={d.sub}>Openings now Open</p>
        </Card>

        <Card title="By role" className={d.wide}>
          <Rows data={t.roles} of={t.total} />
        </Card>
        <Card title="Most applied" className={d.wide}>
          <Rows data={t.openings} />
        </Card>
      </div>
    </div>
  );
}
