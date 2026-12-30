import { EVENT_STATUSES, type EventStatus, type StaffEvents } from "@orbit/contract";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Icon } from "../../icons";
import { LiveSearch } from "../../live-search";
import { Alert, ListTable, PageHeader, Pages, StatusTabs, ui } from "../../ui";
import { time } from "../requests/status";
import { EventBadge, STATUS_LABELS } from "./status";

// Events (X1; API: GET /galaxy/events), for holders of Hosts: every host's events, newest first, by status, one host's
// alone from its name in the table, and found by title or link.
export const metadata: Metadata = { title: "Events" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function Events({ searchParams }: PageProps<"/events">) {
  return (
    <div className={ui.page}>
      <PageHeader
        title="Events"
        right={
          <Suspense fallback={null}>
            <Search searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={<nav aria-label="Event status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Props = Pick<PageProps<"/events">, "searchParams">;

const asked = async ({ searchParams }: Props) => {
  const sp = await searchParams;
  const raw = first(sp.status);
  const status = EVENT_STATUSES.includes(raw as EventStatus) ? (raw as EventStatus) : null;
  // The API answers page 1 for anything it can't read.
  return { status, host: first(sp.host) ?? null, q: first(sp.q)?.trim() ?? "", page: first(sp.page) ?? "1" };
};

async function Search(props: Props) {
  const { status, host, q } = await asked(props);
  return (
    <Form action="/events" replace scroll={false} role="search" className={ui.search}>
      {status && <input type="hidden" name="status" value={status} />}
      {host && <input type="hidden" name="host" value={host} />}
      <Icon name="search" />
      <LiveSearch className={ui.input} name="q" defaultValue={q} placeholder="Event or link" aria-label="Event or link" minLength={2} />
    </Form>
  );
}

async function Body(props: Props) {
  const { status, host, q, page } = await asked(props);
  // Every link here keeps what's in the search box, so the box and the list never disagree.
  const query = (s: EventStatus | null, h = host) => new URLSearchParams({ ...(s && { status: s }), ...(h && { host: h }), ...(q && { q }) }).toString();
  const r = await read<StaffEvents>(`/galaxy/events?${query(status)}&page=${encodeURIComponent(page)}`);
  const at = (s: EventStatus | null, h = host) => `/events${query(s, h) && `?${query(s, h)}`}`;

  return (
    <div className={ui.listing}>
      <StatusTabs
        label="Event status"
        tabs={[null, ...EVENT_STATUSES].map((s) => ({ href: at(s), label: s ? STATUS_LABELS[s] : "All", on: s === status }))}
        count={r.ok ? r.data.total : undefined}
      />
      {!r.ok ? (
        <Alert>{r.error.message}</Alert>
      ) : (
        <>
          {host && (
            <div className={ui.row}>
              {r.data.events[0] && <h2 className={ui.containerHeader}>{r.data.events[0].host.name}</h2>}
              <Link href={at(status, "")} prefetch={false}>
                Every host
              </Link>
            </div>
          )}
          {r.data.events.length === 0 ? (
            <p className={ui.secondary}>{r.data.total === 0 ? "No events here." : "Nothing on this page."}</p>
          ) : (
            <ListTable label="Events">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Host</th>
                  <th>Status</th>
                  <th>Starts</th>
                  <th>City</th>
                  <th className={ui.amount}>Tickets sold</th>
                  <th>Made</th>
                </tr>
              </thead>
              <tbody>
                {r.data.events.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link href={`/events/${e.id}`} prefetch={false}>
                        {e.title}
                      </Link>
                    </td>
                    <td>
                      <Link href={at(status, e.host.id)} prefetch={false}>
                        {e.host.name}
                      </Link>
                    </td>
                    <td>
                      <EventBadge status={e.status} />
                    </td>
                    <td>{e.startsAt ? <span className="num">{time(e.startsAt)}</span> : <span className={ui.secondary}>Not set</span>}</td>
                    <td>{e.city ?? "–"}</td>
                    <td className={`num ${ui.amount}`}>{e.sold.toLocaleString("en-IN")}</td>
                    <td className="num">{time(e.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          )}
          <Pages path={at(status)} {...r.data} />
        </>
      )}
    </div>
  );
}
