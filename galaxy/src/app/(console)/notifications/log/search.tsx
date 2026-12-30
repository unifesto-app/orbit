"use client";

import Link from "next/link";
import { type ReactNode, useActionState } from "react";
import { Icon } from "../../../icons";
import { LiveSearch, sendKeeping } from "../../../live-search";
import { Alert, Badge, Container, ListTable, PageHeader, ui } from "../../../ui";
import { capped } from "../../money/tabs";
import { time } from "../../requests/status";
import { type Looked, searchDeliveries } from "../actions";
import { DELIVERY_LOG_MAX, kindName } from "@orbit/contract";

// Why a send didn't go, in plain words (api/src/notifications.ts writes these reasons).
const REASONS: Record<string, string> = {
  killSwitch: "Switched off in HQ",
  switchOff: "They switched it off",
  capReached: "Over the daily limit",
  noDevice: "No phone signed in",
  noEmail: "No proved email",
  accountState: "Account suspended or closing",
  optionalHeld: "Optional email, not sent yet",
  notSetUp: "Sending not set up",
  stale: "Too late to send",
  gone: "Phone or address no longer there",
  refused: "Refused by the provider",
  throttled: "Provider busy, trying again",
  unknown: "Provider error",
  error: "Our error",
};
const tones: Record<string, "success" | "info" | "warning" | "error" | "neutral"> = {
  sent: "success",
  delivered: "success",
  queued: "info",
  held: "info",
  sending: "info",
  failed: "error",
  dropped: "neutral",
  skipped: "neutral",
};
const STATUS: Record<string, string> = { held: "Held for quiet hours" };
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

// `people`: holders of People also get a link to the person's page, which is theirs alone. `first`: the last sends to
// anyone, read with the page; an empty search brings them back. `children`: the tabs, under the title row that holds the
// search. No count: only the newest DELIVERY_LOG_MAX come back, and at that many a line says so.
export function LogSearch({ people, first, children }: { people: boolean; first: Looked; children: ReactNode }) {
  const [found, search] = useActionState(searchDeliveries, first);
  const log = found.log;
  const title = !found.q ? "Latest sends" : log?.person ? (log.person.name ?? "No name yet") : "No account";
  return (
    <>
      <PageHeader
        title="Notifications"
        right={
          <form action={search} onSubmit={sendKeeping(search)} role="search" className={ui.search}>
            <Icon name="search" />
            <LiveSearch className={ui.input} name="q" defaultValue={found.q} placeholder="Phone, email or account id" aria-label="Phone, email or account id" />
          </form>
        }
      />
      {children}
      <Alert>{found.error}</Alert>
      {log && (
        <Container title={title}>
          {log.person && people && (
            <p className={ui.secondary}>
              <Link href={`/users/${log.person.id}`} prefetch={false}>
                Open their page
              </Link>
            </p>
          )}
          {capped(log.deliveries.length, DELIVERY_LOG_MAX).line}
          {log.deliveries.length === 0 ? (
            <p className={ui.secondary}>{found.q ? "Nothing sent to them in the last 180 days." : "Nothing sent in the last 180 days."}</p>
          ) : (
            <ListTable label={title}>
              <thead>
                <tr>
                  <th>Message</th>
                  <th>Channel</th>
                  <th>To</th>
                  <th>Status</th>
                  <th>Why</th>
                  <th>Tries</th>
                  <th>Made</th>
                  <th>Sent</th>
                </tr>
              </thead>
              <tbody>
                {log.deliveries.map((d) => (
                  <tr key={d.id}>
                    <td>{kindName(d.kind)}</td>
                    <td>{cap(d.channel)}</td>
                    <td>{d.to ?? "–"}</td>
                    <td>
                      <Badge tone={tones[d.status] ?? "neutral"}>{STATUS[d.status] ?? cap(d.status)}</Badge>
                    </td>
                    <td>{d.reason ? (REASONS[d.reason] ?? d.reason) : "–"}</td>
                    <td className="num">{d.tries}</td>
                    <td className="num">{time(d.createdAt)}</td>
                    <td className={d.sentAt ? "num" : undefined}>{d.sentAt ? time(d.sentAt) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          )}
        </Container>
      )}
    </>
  );
}
