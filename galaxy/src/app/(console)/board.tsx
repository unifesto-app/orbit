import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../icons";
import d from "./dashboard.module.css";

// The board's cards, shared by the Dashboard and Analytics (owner, 3 Dec 2026: "apply the same thing with Analytics"):
// a titled card with a round link, big and small numbers with a week-on-week pill, a ring of bars for a share, and a
// ranked list as bars. Styles in dashboard.module.css.

const n = (v: number) => v.toLocaleString("en-IN");

// A card: a title, and a round link to the page behind it. No prefetch: opening Prelaunch, Website or Analytics is
// written to the audit log.
export function Card({ title, href, className, children }: { title: string; href?: string; className?: string; children: ReactNode }) {
  return (
    <section className={className ? `${d.card} ${className}` : d.card}>
      <header className={d.head}>
        <h2 className={d.title}>{title}</h2>
        {href && (
          <Link href={href} prefetch={false} className={d.go} aria-label={`Open ${title}`}>
            <Icon name="arrow-up-right" />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

// This week against the one before, as a pill: Sage up, red down. Nothing when there was nothing the week before.
export function Delta({ now, before }: { now?: number; before?: number }) {
  if (now === undefined || !before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return (
    <span className={p < 0 ? d.down : d.up}>
      {p > 0 ? "+" : p < 0 ? "−" : ""}
      {Math.abs(p)}%<span className={d.srOnly}> on last week</span>
    </span>
  );
}

export const Big = ({ value, now, before }: { value: string; now?: number; before?: number }) => (
  <div className={d.kpi}>
    <span className={d.big}>{value}</span>
    <Delta now={now} before={before} />
  </div>
);

export const Small = ({ value, now, before }: { value: string; now?: number; before?: number }) => (
  <div className={d.kpi}>
    <span className={d.value}>{value}</span>
    <Delta now={now} before={before} />
  </div>
);

// A share (0 to 100) as a ring of bars, the number in its middle; `children` go under it. The number and its label are
// drawn in the ring's own SVG, so they shrink with it in a narrow card and never reach the bars: at 32 units, "100%"
// is about 85 wide, inside the bars' inner ends (radius 70, less half a bar's 11) up to its top. The label sits under
// the flat bars.
export function Gauge({ title, href, share, label, sub, children }: { title: string; href?: string; share: number | null; label: string; sub?: string; children?: ReactNode }) {
  const count = 19;
  const lit = share === null ? 0 : Math.round((share / 100) * count);
  const value = share === null ? "–" : `${share}%`;
  return (
    <Card title={title} href={href}>
      <div className={d.gauge}>
        <svg viewBox="0 0 240 142" role="img" aria-label={`${value} ${label}`}>
          {Array.from({ length: count }, (_, i) => {
            const a = Math.PI - (i / (count - 1)) * Math.PI;
            const [cx, cy, r1, r2] = [120, 120, 70, 112];
            return (
              <line
                key={i}
                x1={cx + r1 * Math.cos(a)}
                y1={cy - r1 * Math.sin(a)}
                x2={cx + r2 * Math.cos(a)}
                y2={cy - r2 * Math.sin(a)}
                className={i < lit ? d.barOn : d.barOff}
              />
            );
          })}
          <text x="120" y="110" textAnchor="middle" className={d.gaugeValue}>
            {value}
          </text>
          <text x="120" y="138" textAnchor="middle" className={d.gaugeLabel}>
            {label}
          </text>
        </svg>
      </div>
      {sub && <p className={d.sub}>{sub}</p>}
      {children}
    </Card>
  );
}

// A ranked list, in the order given: each row its name and value, a Sage bar under them sized against the largest.
// `of`: also show each row's share of it.
export function Rows({ data, of }: { data: { name: string; count: number; value?: string }[]; of?: number }) {
  if (!data.length) return <p className={d.muted}>Nothing yet.</p>;
  const top = Math.max(1, ...data.map((r) => r.count));
  return (
    <ul className={d.rows}>
      {data.map((r) => (
        <li key={r.name}>
          <span title={r.name}>{r.name}</span>
          <strong>
            {r.value ?? n(r.count)}
            {of ? <small> {Math.round((r.count / of) * 100)}%</small> : null}
          </strong>
          <i aria-hidden="true">
            <b style={{ width: `${(r.count / top) * 100}%` }} />
          </i>
        </li>
      ))}
    </ul>
  );
}

// The one-line reading at a card's foot.
export const Note = ({ lead, children }: { lead?: string; children: ReactNode }) => (
  <p className={d.note}>
    {lead && <strong>{lead} </strong>}
    {children}
  </p>
);

// A few labelled numbers, two to a row; a third string is a word under the number ("Good").
export const Facts = ({ facts }: { facts: [string, string, string?][] }) => (
  <dl className={d.facts}>
    {facts.map(([k, v, word]) => (
      <div key={k}>
        <dt>{k}</dt>
        <dd>
          {v}
          {word && <small>{word}</small>}
        </dd>
      </div>
    ))}
  </dl>
);
