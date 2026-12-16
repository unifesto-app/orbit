import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { HostStatus } from "../hosts/status";
import { PageLink } from "../page-link";
import { Alert, Container, day, PageHeader, Pages, ui } from "../../ui";

// Team members (Galaxy flow, Hosts; API: GET /galaxy/teams), for holders of Hosts and events: everyone on a host's
// team, newest first: its Admins and Desk, and each event's lead and Crew until that event's check-in closes.
export const metadata: Metadata = { title: "Team members" };

type Seat = {
  id: string; userId: string; name: string | null; role: string; since: string; hostId: string; host: string; status: string; owner: boolean;
  event: { id: string; title: string } | null;
};
// Crew on the host itself is a Venue's Desk; on an event, its Crew.
const ROLES: Record<string, string> = { admin: "Admin", lead: "Event lead", crew: "Crew" };
const roleOf = (s: Seat) => (s.role === "crew" && !s.event ? "Desk" : (ROLES[s.role] ?? s.role));
type Seats = { seats: Seat[]; total: number; page: number; pageSize: number };

export default function Teams({ searchParams }: PageProps<"/teams">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Team members" />
      <Suspense fallback={null}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ searchParams }: Pick<PageProps<"/teams">, "searchParams">) {
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const [r, viewer] = await Promise.all([read<Seats>(`/galaxy/teams?page=${encodeURIComponent(page ?? "1")}`), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  // A person's page is People's; holders of Hosts alone see the name.
  const people = viewer.ok && !!viewer.data.staff?.pages.includes("users");

  return (
    <Container title="Team members" count={r.data.total}>
      {r.data.seats.length === 0 ? (
        <p className={ui.secondary}>No host has a team yet.</p>
      ) : (
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Host</th>
              <th>Event</th>
              <th>Role</th>
              <th>Since</th>
              <th>Host status</th>
            </tr>
          </thead>
          <tbody>
            {r.data.seats.map((s) => (
              <tr key={s.id}>
                <td>
                  {/* No prefetch: opening a person's or a host's page is written to the audit log. */}
                  {people ? (
                    <Link href={`/users/${s.userId}`} prefetch={false}>
                      {s.name ?? "No name yet"}
                    </Link>
                  ) : (
                    (s.name ?? "No name yet")
                  )}
                </td>
                <td>
                  <PageLink page="hosts" href={`/hosts/${s.hostId}`}>
                    {s.host}
                  </PageLink>
                </td>
                <td>
                  {s.event && (
                    <PageLink page="events" href={`/events/${s.event.id}`}>
                      {s.event.title}
                    </PageLink>
                  )}
                </td>
                <td>
                  {roleOf(s)}
                  {s.owner && ", Owner"}
                </td>
                <td className="num">{day(s.since)}</td>
                <td>
                  <HostStatus status={s.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pages path="/teams" {...r.data} />
    </Container>
  );
}
