import type { CareersStats } from "@orbit/contract";
import { connection } from "next/server";
import { read } from "../../../api";
import { Alert, ui } from "../../ui";
import { Card, Gauge, Note, Numbers, Rows } from "../board";
import { DayArea } from "../dashboard";
import d from "../dashboard.module.css";

// Careers analytics (owner, 22 Nov 2026: "bring analytics for careers"; API: GET /galaxy/careers/stats, for holders of
// People), above the openings: applications from the applications table, visitors and sources from the site's own
// cookieless visit log (a visitor is a visitor-day; "applied" is a careers visit the Apply form was sent from). Laid
// out as board G5 (owner, 23 Dec 2026): numbers open on the page, cards only round graphs.

const n = (v: number) => v.toLocaleString("en-IN");
const pct = (part: number, of: number) => (of ? `${Math.round((part / of) * 100)}%` : "–");

export async function Analytics() {
  await connection(); // the read is written to the audit log: never for a prefetch
  const r = await read<CareersStats>("/galaxy/careers/stats");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const t = r.data;
  const f = t.funnel;
  return (
    <div className={`${d.wrap} ${d.insights} ${ui.before}`}>
      <Numbers
        size={56}
        items={[
          { value: n(t.total), label: "Applications", line: "On file now" },
          { value: n(t.today), label: "Today", line: "Since midnight, India time" },
          { value: n(t.week), label: "Last 7 days", line: "Today included" },
        ]}
      />

      <div className={d.board}>
        <Gauge
          title="Opened a role and applied"
          share={f.opening ? Math.round((f.applied / f.opening) * 100) : null}
          label="of those who opened one"
          sub={
            <>
              <span className="num">{n(f.applied)}</span> of <span className="num">{n(f.opening)}</span> visitors who opened a role.
            </>
          }
        />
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
          <Note>The last 30 days, a visitor counted once a day. Some open a role from a link without seeing the list.</Note>
        </Card>
        <Card title="Applications a day" className={d.wide}>
          <DayArea days={t.days} series="Applications" />
          <Note>The last 30 days, in India&apos;s time.</Note>
        </Card>
        <Card title="Pipeline">
          <Rows data={t.statuses} of={t.total} />
        </Card>
        <Card title="By city">
          <Rows data={t.cities} of={t.total} />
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
        <Card title="By role" className={d.wide}>
          <Rows data={t.roles} of={t.total} />
        </Card>
      </div>
    </div>
  );
}
