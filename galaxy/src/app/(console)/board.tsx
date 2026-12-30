import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../icons";
import { Bar, drawing, times } from "../ui";
import d from "./dashboard.module.css";

// The board's pieces, shared by the Dashboard, Analytics, Website and Careers: numbers open on the page with a
// week-on-week pill, a titled card with a round link for a graph, a ring of bars for a share, and a ranked list as
// bars. Styles in dashboard.module.css.

const n = (v: number) => v.toLocaleString("en-IN");

// A card: a title, and a round link to the page behind it. No prefetch: opening Website or Analytics is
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

// This week against the one before, as a pill: Lilac up, red down. Nothing when there was nothing the week before.
function Delta({ now, before }: { now?: number; before?: number }) {
  if (now === undefined || !before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return (
    <span className={p < 0 ? d.down : d.up}>
      {p > 0 ? "+" : p < 0 ? "−" : ""}
      {Math.abs(p)}%<span className={d.srOnly}> on last week</span>
    </span>
  );
}

// Numbers open on the page, in no card: each value, its label, a line. In the page the label comes first, so a screen
// reader hears what the number is. `week`: the smaller ones under hairlines. `size`: Analytics', Website's and Careers', 56 for a
// page's or a section's main numbers (three across, but four sit two by two), 24 for the lesser ones, four across. One
// with an href opens its page from anywhere on it; no prefetch, as a card's link.
export type Num = { value: string; label: string; line?: ReactNode; href?: string; now?: number; before?: number };
const numbers = (size?: 56 | 24, week?: boolean) => [d.numbers, week && d.week, size === 56 && d.large, size === 24 && d.small].filter(Boolean).join(" ");
export const Numbers = ({ items, week, size }: { items: Num[]; week?: boolean; size?: 56 | 24 }) => (
  <dl className={numbers(size, week)}>
    {items.map((x) => (
      <div key={x.label}>
        <dt>
          {x.href ? (
            <Link href={x.href} prefetch={false}>
              {x.label}
            </Link>
          ) : (
            x.label
          )}
        </dt>
        <dd className={d.kpi}>
          <span className={d.number}>{x.value}</span>
          <Delta now={x.now} before={x.before} />
        </dd>
        {x.line && <dd className={d.sub}>{x.line}</dd>}
      </div>
    ))}
  </dl>
);

// Numbers while they're read: `n` of them, as bars. No "Loading" of its own: a page puts one beside it (ui.tsx).
export const LoadingNumbers = ({ n = 3, size }: { n?: number; size?: 56 | 24 }) => (
  <dl className={numbers(size)} {...drawing}>
    {times(n, (i) => (
      <div key={i}>
        <dt>
          <Bar width="6em" />
        </dt>
        <dd className={d.kpi}>
          <span className={d.number}>
            <Bar width="2em" />
          </span>
        </dd>
        <dd className={d.sub}>
          <Bar width="8em" />
        </dd>
      </div>
    ))}
  </dl>
);

// A share (0 to 100) as a ring of bars, the number in its middle; `children` go under it. The number and its label are
// drawn in the ring's own SVG, so they shrink with it in a narrow card and never reach the bars: at 34 units, "100%"
// is about 90 wide, inside the bars' inner ends (radius 72, less half a bar's 11) up to its top. The label sits under
// the flat bars.
export function Gauge({ title, href, share, label, sub, children }: { title: string; href?: string; share: number | null; label: string; sub?: ReactNode; children?: ReactNode }) {
  const count = 19;
  const lit = share === null ? 0 : Math.round((share / 100) * count);
  const value = share === null ? "–" : `${share}%`;
  return (
    <Card title={title} href={href}>
      <div className={d.gauge}>
        <svg viewBox="0 0 240 142" role="img" aria-label={`${value} ${label}`}>
          {Array.from({ length: count }, (_, i) => {
            const a = Math.PI - (i / (count - 1)) * Math.PI;
            const [cx, cy, r1, r2] = [120, 124, 72, 100];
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
          <text x="120" y="114" textAnchor="middle" className={d.gaugeValue}>
            {value}
          </text>
          <text x="120" y="139" textAnchor="middle" className={d.gaugeLabel}>
            {label}
          </text>
        </svg>
      </div>
      {sub && <p className={d.sub}>{sub}</p>}
      {children}
    </Card>
  );
}

// A ranked list, in the order given: each row its name and value, a Lilac bar under them sized against the largest.
// `of`: also show each row's share of it.
export function Rows({ data, of }: { data: { name: string; count: number; value?: ReactNode }[]; of?: number }) {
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
export const Note = ({ lead, children }: { lead?: ReactNode; children: ReactNode }) => (
  <p className={d.note}>
    {lead && <strong>{lead} </strong>}
    {children}
  </p>
);
