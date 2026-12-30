import { HOST_STATUS_WORDS, type StaffVenue, type StaffVenues } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, ListTable, LoadingList, PageHeader, phone, ui } from "../../ui";
import { PageLink } from "../page-link";
import { time } from "../requests/status";

// Venues (X9; API: GET /galaxy/venues), for holders of Hosts: every Venue host, A to Z. An approved venue request makes
// the host; Play Partner's setup adds the address, hours and stations, so until then it's Setup pending.
export const metadata: Metadata = { title: "Venues" };

// "₹80", or "₹80.50" when there are paise.
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

// The host's own state first: a venue that isn't live isn't taking bookings, set up or not.
function VenueBadge({ host, venue, stations }: StaffVenue) {
  if (host.status !== "live") return <Badge tone={host.status === "suspended" ? "error" : "neutral"}>{HOST_STATUS_WORDS[host.status]}</Badge>;
  if (!venue) return <Badge tone="warning">Setup pending</Badge>;
  if (!stations.some((s) => !s.archived)) return <Badge tone="warning">No stations</Badge>;
  return <Badge tone="success">Live</Badge>;
}

export default function Venues() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Venues" />
            <LoadingList cols={6} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<StaffVenues>("/galaxy/venues");
  if (!r.ok)
    return (
      <>
        <PageHeader title="Venues" />
        <div className={ui.listing}>
          <Alert>{r.error.message}</Alert>
        </div>
      </>
    );
  const all = r.data.venues;
  return (
    <>
      <PageHeader title="Venues" count={all.length} />
      <div className={ui.listing}>
        {all.length === 0 ? (
          <p className={ui.secondary}>No venues yet.</p>
        ) : (
          <ListTable label="Venues">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Status</th>
                <th>Area</th>
                <th>Desk phone</th>
                <th>Stations</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {all.map((v) => {
                const { host, venue, stations } = v;
                return (
                  <tr key={host.id}>
                    <td>
                      <PageLink page="hosts" href={`/hosts/${host.id}`}>
                        {host.name}
                      </PageLink>
                    </td>
                    <td>
                      <VenueBadge {...v} />
                    </td>
                    <td>{venue ? `${venue.area}, ${host.city}` : host.city}</td>
                    <td className={venue ? "num" : undefined}>{venue ? phone(venue.deskPhone) : "–"}</td>
                    <td>
                      {stations.length === 0 ? (
                        <span className={ui.secondary}>None yet</span>
                      ) : (
                        stations.map((s) => (
                          <div key={s.id} className={s.archived ? ui.secondary : undefined}>
                            {s.name} · <span className="num">{s.count}</span> {s.unit} · <span className="num">{rupees(s.pricePaise)}</span> an hour{s.archived ? " · Archived" : ""}
                          </div>
                        ))
                      )}
                    </td>
                    <td className="num">{time(host.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </ListTable>
        )}
      </div>
    </>
  );
}
