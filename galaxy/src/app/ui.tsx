import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import ui from "./ui.module.css";

export { ui };

// The title row. `back`: the list a detail page came from. `sub`: the line under the title; `description` is the same line
// in the quieter colour. `right`: a search or the page's main action.
export function PageHeader({
  title,
  count,
  description,
  back,
  sub = description && <span className={ui.secondary}>{description}</span>,
  right,
}: {
  title: string;
  count?: number;
  description?: ReactNode;
  back?: string;
  sub?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className={ui.pageHeader}>
      <div className={ui.titled}>
        {back && (
          <Link className={ui.back} href={back} prefetch={false} aria-label="Back">
            <Icon name="angle-left" />
          </Link>
        )}
        <div>
          <h1 className={ui.h1}>
            {title}
            {count !== undefined && <span className={ui.counter}> {count}</span>}
          </h1>
          {sub && <p className={ui.sub}>{sub}</p>}
        </div>
      </div>
      {right}
    </header>
  );
}

// A section, open on the page. `side`: a detail page's, its title in a column on the left.
export function Container({ title, count, side, children }: { title: string; count?: number; side?: boolean; children: ReactNode }) {
  return (
    <section className={side ? `${ui.container} ${ui.side}` : ui.container}>
      <h2 className={ui.containerHeader}>
        {title}
        {count !== undefined && <span className={ui.counter}> {count}</span>}
      </h2>
      <div className={ui.containerBody}>{children}</div>
    </section>
  );
}

// "+919000000101" as Indian numbers are read, "+91 90000 00101". A masked one passes through.
export const phone = (e164: string) => e164.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");

// A day as staff read it, in India's time.
export const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

// A status: success is on, info and warning are waiting, error is bad, neutral is off.
type Tone = "success" | "info" | "warning" | "error" | "neutral";
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={ui.status}>
      <span aria-hidden="true" className={`${ui.dot} ${ui[tone]}`} />
      <span>{children}</span>
    </span>
  );
}

// The API's message when it says no.
export function Alert({ children }: { children?: string }) {
  return children ? (
    <p role="alert" className={ui.alert}>
      {children}
    </p>
  ) : null;
}

// A detail page's facts, each value over its label. A true after a pair marks long text, which takes the full width.
export function Pairs({ pairs }: { pairs: [label: string, value: ReactNode, long?: boolean][] }) {
  return (
    <dl className={ui.pairs}>
      {pairs.map(([k, v, long]) => (
        <div key={k} className={long ? ui.long : undefined}>
          <dt>{k}</dt>
          <dd>{v ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}

// One value over its label, for the row under a detail page's title.
export function Fact({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className={ui.fact}>
      <span className={ui.factValue}>{value}</span>
      <span className={ui.factLabel}>{label}</span>
    </div>
  );
}

// A list's pages under its table; only the page number goes in the address. At either end that button shows, switched
// off. No prefetch: some of Galaxy's lists are written to the audit log.
export function Pages({ path, total, page, pageSize }: { path: string; total: number; page: number; pageSize: number }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1 && page === 1) return null;
  const sep = path.includes("?") ? "&" : "?"; // a path may carry its own query, as Requests' status
  return (
    <nav aria-label="Pages" className={`${ui.row} ${ui.pager}`}>
      {page > 1 ? (
        // From past the end (an old link), straight back to the last page.
        <Link className={ui.btn} href={`${path}${sep}page=${Math.min(page - 1, last)}`} prefetch={false}>
          Previous
        </Link>
      ) : (
        <button type="button" className={ui.btn} disabled>
          Previous
        </button>
      )}
      <span className={ui.secondary}>
        Page <span className="num">{page}</span> of <span className="num">{last}</span>
      </span>
      {page < last ? (
        <Link className={ui.btn} href={`${path}${sep}page=${page + 1}`} prefetch={false}>
          Next
        </Link>
      ) : (
        <button type="button" className={ui.btn} disabled>
          Next
        </button>
      )}
    </nav>
  );
}
