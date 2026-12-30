import { EVENT_STATUSES, type EventStatus, type StaffEvents } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ListTable, PageHeader, Pages, StatusTabs, ui } from "../../ui";
import { time } from "../requests/status";
import { EventBadge, STATUS_LABELS } from "./status";

// Events (X1; API: GET /galaxy/events), for holders of Hosts: every host's events, newest first, by status, and one
// host's alone from its name in the table.
export const metadata: Metadata = { title: "Events" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function Events({ searchParams }: PageProps<"/events">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Events" />
      <Suspense fallback={<nav aria-label="Event status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/events">, "searchParams">) {
  const sp = await searchParams;
  const raw = first(sp.status);
  const status = EVENT_STATUSES.includes(raw as EventStatus) ? (raw as EventStatus) : null;
  const host = first(sp.host) ?? null;
  const page = first(sp.page) ?? "1"; // the API answers page 1 for anything it can't read
  const query = (s: EventStatus | null) => new URLSearchParams({ ...(s && { status: s }), ...(host && { host }) }).toString();
  const r = await read<StaffEvents>(`/galaxy/events?${query(status)}&page=${encodeURIComponent(page)}`);
  const at = (s: EventStatus | null) => `/events${query(s) && `?${query(s)}`}`;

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
              <Link href={status ? `/events?status=${status}` : "/events"} prefetch={false}>
                Every host
              </Link>
            </div>
          )}
          {r.data.events.length === 0 ? (
            <p className={ui.secondary}>No events here.</p>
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
                      <Link href={`/events?${new URLSearchParams({ ...(status && { status }), host: e.host.id })}`} prefetch={false}>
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
