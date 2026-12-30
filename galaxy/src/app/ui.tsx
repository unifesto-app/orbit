import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { TabStrip } from "./tab-strip";
import ui from "./ui.module.css";

export { ui };

// The title row. `back`: the list a detail page came from. `sub`: the line under the title; `description` is the same line
// in the quieter colour. `right`: a search or the page's main action. `count`: a number, or a node that
// reads one, so the row needn't wait for it.
export function PageHeader({
  title,
  count,
  description,
  back,
  sub = description && <span className={ui.secondary}>{description}</span>,
  right,
}: {
  title: string;
  count?: ReactNode;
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
            {count !== undefined && <span className={ui.counter}> {typeof count === "number" ? count.toLocaleString("en-IN") : count}</span>}
          </h1>
          {sub && <p className={ui.sub}>{sub}</p>}
        </div>
      </div>
      {right}
    </header>
  );
}

// A page the API won't show (a 403, or it can't be reached): its message under the page's name, with Back. A 404 is Page not found (api.ts, read).
export function Refused({ title, back, children }: { title: string; back: string; children: string }) {
  return (
    <div className={ui.page}>
      <PageHeader title={title} back={back} />
      <Alert>{children}</Alert>
    </div>
  );
}

// A host's or an event's page on heyorbit.in. A host's is at /h/.
export function Address({ kind, slug }: { kind: "event" | "host"; slug: string }) {
  const at = `heyorbit.in/${kind === "host" ? "h" : "event"}/${slug}`;
  return (
    <a className={ui.secondary} href={`https://${at}`} target="_blank" rel="noreferrer">
      {at}
    </a>
  );
}

// A section, open on the page. `side`: a detail page's, its title in a column on the left. `action`: a <details>
// whose button goes under that title, or at the right of an open section's, and whose form opens over the content.
export function Container({ title, count, side, action, children }: { title: string; count?: number; side?: boolean; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={side ? `${ui.container} ${ui.side}` : ui.container}>
      <h2 className={ui.containerHeader}>
        {title}
        {count !== undefined && <span className={ui.counter}> {count.toLocaleString("en-IN")}</span>}
      </h2>
      {!side && action}
      <div className={ui.containerBody}>{children}</div>
      {side && action}
    </section>
  );
}

// A list by status: the open tab carries the list's total, once it's read. No prefetch: some lists are written to the
// audit log. A page puts these, its ListTable and its Pages in ui.listing, which spaces them as the Events board does.
export function StatusTabs({ label, tabs, count }: { label: string; tabs: { href: string; label: string; on: boolean }[]; count?: number }) {
  return (
    <TabStrip label={label} on={`${tabs.find((t) => t.on)?.href} ${count}`}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} prefetch={false} className={ui.tab} aria-current={t.on ? "page" : undefined}>
          {t.label} {t.on && count !== undefined && <span className="num">{count.toLocaleString("en-IN")}</span>}
        </Link>
      ))}
    </TabStrip>
  );
}

// A list page's table, open on the page in its own sideways scroll box. `label` names it, as it has no heading. The box
// takes the focus, so the keyboard can scroll a table with no link in it (Safari doesn't do that by itself).
export function ListTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className={ui.scroll}>
      <table className={ui.table} aria-label={label}>
        {children}
      </table>
    </div>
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

// The row of facts under a detail page's title, each value over its label; one with no value is left out.
export function Facts({ facts }: { facts: [label: string, value: ReactNode][] }) {
  return (
    <dl className={ui.facts}>
      {facts.map(
        ([label, value]) =>
          value != null &&
          value !== "" && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

// A list's pages under its table; only the page number goes in the address, or `onPage` turns the page where an address
// can't carry the search (a person's name, phone or email). At either end that button shows, switched off. No prefetch:
// some of Galaxy's lists are written to the audit log.
type Turn = { path: string; onPage?: undefined } | { path?: undefined; onPage: (page: number) => void };
export function Pages({ path, onPage, total, page, pageSize }: Turn & { total: number; page: number; pageSize: number }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1 && page === 1) return null;
  const turn = (label: string, to: number | null) =>
    to === null ? (
      <button type="button" className={ui.btn} disabled>
        {label}
      </button>
    ) : onPage ? (
      // To the top, as a link's new page opens.
      <button type="button" className={ui.btn} onClick={() => (onPage(to), window.scrollTo(0, 0))}>
        {label}
      </button>
    ) : (
      // A path may carry its own query, as Requests' status.
      <Link className={ui.btn} href={`${path}${path.includes("?") ? "&" : "?"}page=${to}`} prefetch={false}>
        {label}
      </Link>
    );
  return (
    <nav aria-label="Pages" className={`${ui.row} ${ui.pager}`}>
      {/* From past the end (an old link), straight back to the last page. */}
      {turn("Previous", page > 1 ? Math.min(page - 1, last) : null)}
      <span className={ui.secondary}>
        Page <span className="num">{page}</span> of <span className="num">{last}</span>
      </span>
      {turn("Next", page < last ? page + 1 : null)}
    </nav>
  );
}
