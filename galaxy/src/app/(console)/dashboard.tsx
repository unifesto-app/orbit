"use client";

import type { Tally } from "@orbit/contract";
import { useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import d from "./dashboard.module.css";

// The board's client parts (board.tsx has the rest): the day-by-day area, and the audience ring with its
// Age / Gender switch. Colours come from dashboard.module.css, from Orbit's tokens; nothing here names one.

// An id usable inside url(#…): React's ids carry characters that break it.
const useSvgId = () => useId().replace(/[^a-zA-Z0-9_-]/g, "");

const shortDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const n = (v: number) => v.toLocaleString("en-IN");

type Point = { day: string; count: number };

// A count a day as a line over a Lilac wash; hovering a day shows its count in a pill over a soft column.
// `unit`: "inr" shows counts as rupees.
export function DayArea({ days, series, unit }: { days: Point[]; series: string; unit?: "inr" }) {
  const id = useSvgId();
  const data = days.map((p) => ({ ...p, name: String(Number(p.day.slice(8))) }));
  return (
    <figure className={d.area} aria-label={`${series} a day, last 30 days`}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className={d.washTop} />
              <stop offset="100%" className={d.washBottom} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} interval="equidistantPreserveStart" minTickGap={36} fontSize={12} dy={8} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width="auto" />
          <Tooltip content={<Pill series={series} unit={unit} />} cursor={{ strokeWidth: 28, strokeLinecap: "round" }} isAnimationActive={false} />
          <Area type="linear" dataKey="count" name={series} fill={`url(#${id})`} strokeWidth={2} strokeLinejoin="round" activeDot={{ r: 4 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
      <Values caption={`${series} a day, last 30 days`} rows={days.map((p) => [shortDay(p.day), p.count])} />
    </figure>
  );
}

// A chart's values as text for screen readers. Hidden in a div: a table ignores the 1px box and overflows it.
function Values({ caption, rows }: { caption: string; rows: [string, number][] }) {
  return (
    <div className={d.srOnly}>
      <table>
        <caption>{caption}</caption>
        <tbody>
          {rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A day's count in a Stone pill.
function Pill({ active, payload, series, unit }: { active?: boolean; payload?: { payload: Point }[]; series: string; unit?: "inr" }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className={d.pill}>
      <strong>{unit === "inr" ? `₹${n(p.count)}` : n(p.count)}</strong>
      <span>
        {series}, <span className="num">{shortDay(p.day)}</span>
      </span>
    </div>
  );
}

// Accounts by age band or by gender as a ring, the total in its middle, and the shares beside it. "Not given" is
// hatched, as having no answer isn't a group.
export function Audience({ ages, genders, total }: { ages: Tally; genders: Tally; total: number }) {
  const [by, setBy] = useState<"age" | "gender">("age");
  const hatch = useSvgId();
  // Ages run Lilac to Pearl through Iris and Indigo, neighbours close in tone; genders keep the split's order.
  const seg = (i: number) => d[`seg${by === "age" ? [0, 3, 2, 1, 4][i % 5] : i % 5}`];
  const rows = (by === "age" ? ages : genders).filter((r) => r.count > 0);
  const sum = rows.reduce((s, r) => s + r.count, 0);
  const top = [...rows].filter((r) => r.name !== "Not given").sort((a, b) => b.count - a.count)[0];
  const share = (c: number) => (sum ? Math.round((c / sum) * 100) : 0);

  // Each band an arc of the ring (pathLength 100), a small gap between them.
  const gap = rows.length > 1 ? 1.2 : 0;
  const of100 = (c: number) => (sum ? (c / sum) * 100 : 0);
  const arcs = rows.map((r, i) => ({
    ...r,
    i,
    start: of100(rows.slice(0, i).reduce((s, x) => s + x.count, 0)),
    len: Math.max(0, of100(r.count) - gap),
  }));

  return (
    <>
      <div className={d.switch} role="group" aria-label="Show accounts by">
        {(["age", "gender"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>
            {k === "age" ? "Age" : "Gender"}
          </button>
        ))}
      </div>
      <div className={d.audience}>
        <div className={d.ring}>
          <svg viewBox="0 0 180 180" aria-hidden="true">
            <defs>
              <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" className={d.hatchGround} />
                <line x1="0" y1="0" x2="0" y2="6" className={d.hatchLine} />
              </pattern>
            </defs>
            <circle cx="90" cy="90" r="70" pathLength={100} className={d.ringTrack} />
            {arcs.map((a) => (
              <circle
                key={a.name}
                cx="90"
                cy="90"
                r="70"
                pathLength={100}
                strokeDasharray={`${a.len} ${100 - a.len}`}
                strokeDashoffset={-a.start}
                className={a.name === "Not given" ? undefined : seg(a.i)}
                style={a.name === "Not given" ? { stroke: `url(#${hatch})` } : undefined}
              />
            ))}
          </svg>
          <div className={d.ringMiddle}>
            <strong>{n(total)}</strong>
            <span>Accounts</span>
          </div>
        </div>
        <ul className={d.legend}>
          {arcs.map((a) => (
            <li key={a.name}>
              <i className={a.name === "Not given" ? d.dotNone : seg(a.i)} aria-hidden="true" />
              <span>{a.name}</span>
              <strong>{share(a.count)}%</strong>
            </li>
          ))}
          {!arcs.length && <li className={d.muted}>No accounts yet.</li>}
        </ul>
      </div>
      {top && (
        <p className={d.note}>
          <strong>Largest group:</strong> {top.name}, <span className="num">{share(top.count)}%</span> of accounts.
        </p>
      )}
    </>
  );
}
