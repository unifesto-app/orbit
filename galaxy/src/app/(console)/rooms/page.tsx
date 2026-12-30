import type { StaffRooms } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ListTable, LoadingList, PageHeader, Pages, ui } from "../../ui";
import { time } from "../requests/status";

// Rooms (inRoom, Feature 3; API: GET /galaxy/rooms), for holders of Queues: meetups whose checked-in guests meet in the
// app, newest first. Rooms of a host the viewer is on are left out.
export const metadata: Metadata = { title: "Rooms" };

export default function Rooms({ searchParams }: PageProps<"/rooms">) {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Rooms" />
            <LoadingList cols={6} />
          </>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/rooms">, "searchParams">) {
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const r = await read<StaffRooms>(`/galaxy/rooms?page=${encodeURIComponent(page ?? "1")}`);
  if (!r.ok)
    return (
      <>
        <PageHeader title="Rooms" />
        <div className={ui.listing}>
          <Alert>{r.error.message}</Alert>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title="Rooms" count={r.data.total} />
      <div className={ui.listing}>
        {r.data.rooms.length === 0 ? (
          <p className={ui.secondary}>{r.data.total === 0 ? "No meetups with a room yet." : "Nothing on this page."}</p>
        ) : (
          <ListTable label="Rooms">
            <thead>
              <tr>
                <th>Event</th>
                <th>Host</th>
                <th>Starts</th>
                <th>Closes</th>
                <th className={ui.amount}>In the room</th>
                <th className={ui.amount}>Removed</th>
              </tr>
            </thead>
            <tbody>
              {r.data.rooms.map((x) => (
                <tr key={x.eventId}>
                  <td>
                    {/* No prefetch: opening a room is written to the audit log. */}
                    <Link href={`/rooms/${x.eventId}`} prefetch={false}>
                      {x.title}
                    </Link>
                    {x.status !== "published" && <span className={ui.secondary}> · {x.status === "cancelled" ? "Cancelled" : x.status}</span>}
                  </td>
                  <td>{x.hostName}</td>
                  <td className="num">{x.startsAt ? time(x.startsAt) : "–"}</td>
                  <td className="num">{x.closesAt ? time(x.closesAt) : "–"}</td>
                  <td className={`num ${ui.amount}`}>{x.members.toLocaleString("en-IN")}</td>
                  <td className={`num ${ui.amount}`}>{x.removed.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
        <Pages path="/rooms" {...r.data} />
      </div>
    </>
  );
}
