import { BROADCAST_STATUS_WORDS, BROADCAST_TYPE_WORDS, type Broadcasts } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { Alert, Badge, ListTable, LoadingList, Pages, ui } from "../../../ui";
import { time } from "../../requests/status";
import { NotificationsHeader } from "../tabs";
import { segmentName, STATUS_TONES } from "./shared";

// Notifications › Broadcasts (notifications build plan, PR 9; API: GET /galaxy/notifications/broadcasts), for holders of
// Platform: newest first. Without Platform the API answers 404, and so does this page.
export const metadata: Metadata = { title: "Broadcasts" };

export default function BroadcastsPage({ searchParams }: PageProps<"/notifications/broadcasts">) {
  return (
    <div className={ui.page}>
      <NotificationsHeader
        current="broadcasts"
        right={
          <Suspense fallback={null}>
            <New />
          </Suspense>
        }
      />
      <Suspense fallback={<LoadingList cols={8} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function New() {
  const who = await me();
  if (!(who.ok && who.data.staff?.pages.includes("notifications"))) return null;
  return (
    <Link href="/notifications/broadcasts/new" prefetch={false} className={`${ui.btn} ${ui.primary}`}>
      New broadcast
    </Link>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/notifications/broadcasts">, "searchParams">) {
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const r = await read<Broadcasts>(`/galaxy/notifications/broadcasts?page=${encodeURIComponent(page ?? "1")}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  return (
    <div className={ui.listing}>
      {r.data.items.length === 0 ? (
        <p className={ui.secondary}>{r.data.total === 0 ? "No broadcasts yet." : "Nothing on this page."}</p>
      ) : (
        <ListTable label="Broadcasts">
          <thead>
            <tr>
              <th>Title</th>
              <th>Type</th>
              <th>To</th>
              <th>Status</th>
              <th>Sent</th>
              <th>Written by</th>
              <th>Confirmed by</th>
              <th>Made</th>
            </tr>
          </thead>
          <tbody>
            {r.data.items.map((b) => (
              <tr key={b.id}>
                <td>
                  <Link href={`/notifications/broadcasts/${b.id}`} prefetch={false}>
                    {b.title}
                  </Link>
                </td>
                <td>{BROADCAST_TYPE_WORDS[b.type]}</td>
                <td>{segmentName(b.segment)}</td>
                <td>
                  <Badge tone={STATUS_TONES[b.status]}>{BROADCAST_STATUS_WORDS[b.status]}</Badge>
                </td>
                <td>
                  <span className="num">{b.sent.toLocaleString("en-IN")}</span> of <span className="num">{b.audienceCount.toLocaleString("en-IN")}</span>
                </td>
                <td>{b.author.name ?? "–"}</td>
                <td>{b.confirmer ? (b.confirmer.name ?? "–") : b.autoSent ? "Sent after the 24 h wait" : "–"}</td>
                <td className="num">{time(b.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </ListTable>
      )}
      <Pages path="/notifications/broadcasts" {...r.data} />
    </div>
  );
}
