import type { CheckInEvents } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ListTable, LoadingList, PageHeader, Pages, ui } from "../../ui";
import { time } from "../requests/status";

// Check-in (X5; API: GET /galaxy/check-in), for holders of Hosts: events whose door is open (24 hours before the start
// to 3 hours after the end) or that ended in the last 7 days, booked seats against how many came in.
export const metadata: Metadata = { title: "Check-in" };

const rate = (booked: number, inside: number) => (booked ? `${Math.round((inside / booked) * 100)}%` : "–");

export default function CheckIn({ searchParams }: PageProps<"/check-in">) {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Check-in" />
            <LoadingList cols={6} />
          </>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/check-in">, "searchParams">) {
  const raw = (await searchParams).page;
  const page = (Array.isArray(raw) ? raw[0] : raw) ?? "1";
  const r = await read<CheckInEvents>(`/galaxy/check-in?page=${encodeURIComponent(page)}`);
  if (!r.ok)
    return (
      <>
        <PageHeader title="Check-in" />
        <div className={ui.listing}>
          <Alert>{r.error.message}</Alert>
        </div>
      </>
    );
  return (
    <>
      <PageHeader title="Check-in" count={r.data.total} />
      <div className={ui.listing}>
        {r.data.events.length === 0 ? (
          <p className={ui.secondary}>No doors open, and none closed this week.</p>
        ) : (
          <ListTable label="Events">
            <thead>
              <tr>
                <th>Event</th>
                <th>Host</th>
                <th>Starts</th>
                <th className={ui.amount}>Booked</th>
                <th className={ui.amount}>In</th>
                <th className={ui.amount}>Rate</th>
              </tr>
            </thead>
            <tbody>
              {r.data.events.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link href={`/check-in/${e.id}`} prefetch={false}>
                      {e.title}
                    </Link>
                  </td>
                  <td>{e.hostName}</td>
                  <td className="num">{time(e.startsAt)}</td>
                  <td className={`num ${ui.amount}`}>{e.booked.toLocaleString("en-IN")}</td>
                  <td className={`num ${ui.amount}`}>{e.in.toLocaleString("en-IN")}</td>
                  <td className={`num ${ui.amount}`}>{rate(e.booked, e.in)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
        <Pages path="/check-in" {...r.data} />
      </div>
    </>
  );
}
