import { categories, HOST_KINDS, type StaffRequest } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../../api";
import { Container, Facts, LoadingPage, PageHeader, Pairs, phone, Refused, ui } from "../../../ui";
import { Act, Actions, Copy } from "../../act";
import { PageLink } from "../../page-link";
import { approveRequest, askChanges, declineRequest } from "../../actions";
import { RequestBadge, time } from "../status";
import { OwnerAsk } from "./owner";
import { VerifyAsk } from "./verify";

// One Event Request (Hosts flow, H1.5; API: GET /galaxy/event-requests/:id). Approve makes the host (live, Unverified)
// and its first event as a draft; asking for changes or declining sends the reason to the requester. The API refuses
// staff their own request, but not the platform owner. A host's ask to be verified (EVENT23) is verify.tsx's, a change of its
// owner (EVENT27) owner.tsx's.
export const metadata: Metadata = { title: "Request" };

export default function RequestPage({ params }: PageProps<"/requests/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/requests" sub facts={3} actions sections={["pairs", "pairs"]} />}>
      <Request params={params} />
    </Suspense>
  );
}

async function Request({ params }: Pick<PageProps<"/requests/[id]">, "params">) {
  const { id } = await params;
  const [r, viewer] = await Promise.all([read<StaffRequest>(`/galaxy/event-requests/${encodeURIComponent(id)}`), me()]);
  if (!r.ok) return <Refused title="Request" back="/requests">{r.error.message}</Refused>;
  const q = r.data;
  if (q.kind === "verify") return <VerifyAsk q={q} viewer={viewer.ok ? viewer.data : null} />;
  if (q.kind === "owner") return <OwnerAsk q={q} viewer={viewer.ok ? viewer.data : null} />;
  const e = q.event;
  // A person's page is People's; holders of Hosts alone see the name.
  const people = viewer.ok && !!viewer.data.staff?.pages.includes("users");
  // The API refuses a staff member answering their own request (403 self), the owner aside; hide the buttons too.
  const own = viewer.ok && viewer.data.id === q.user.id && !viewer.data.staff?.owner;
  const name = q.user.name ?? "No name yet";
  const toldThem = "The requester sees this";

  return (
    <div className={ui.page}>
      <PageHeader title={q.host.name} back="/requests" description={`Sent ${time(q.createdAt)}`} />

      <Facts
        facts={[
          ["Status", <RequestBadge key="s" status={q.status} />],
          ["Kind", HOST_KINDS[q.host.kind] ?? q.host.kind],
          ["City", q.host.city],
        ]}
      />

      {!own && (q.status === "open" || q.status === "changes") && (
        <Actions>
          {q.status === "open" && (
            <>
              <Act label="Approve" action={approveRequest} hidden={{ id: q.id }} who="Staff see this; the requester doesn't" />
              <Act label="Ask for changes" action={askChanges} hidden={{ id: q.id }} who={toldThem} />
            </>
          )}
          <Act label="Decline" action={declineRequest} hidden={{ id: q.id }} who={toldThem} />
        </Actions>
      )}

      <Container side title="Request">
        <Pairs
          pairs={[
            ...(q.note ? [["Reason given", q.note, true] as [string, ReactNode, boolean]] : []),
            ["Sent by", people ? <Link href={`/users/${q.user.id}`} prefetch={false}>{name}</Link> : name],
            ["Phone", q.user.phone && phone(q.user.phone)],
            ["Email", q.user.email],
            ["Last changed", time(q.updatedAt)],
            ["Answered", q.decidedAt && time(q.decidedAt)],
            // No prefetch: opening a host's page is written to the audit log.
            ...(q.hostId ? [["Host", <PageLink key="h" page="hosts" href={`/hosts/${q.hostId}`}>Open the new host</PageLink>] as [string, ReactNode]] : []),
            ["Id", <Copy key="i" value={q.id} />, true],
          ]}
        />
      </Container>

      <Container side title="Host">
        <Pairs
          pairs={[
            ["Name", q.host.name],
            ["About", q.host.about, true],
          ]}
        />
      </Container>

      <Container side title="First event">
        {e ? (
          <Pairs
            pairs={[
              ["Title", q.eventId ? <PageLink key="t" page="events" href={`/events/${q.eventId}`}>{e.title}</PageLink> : e.title],
              ["Category", categories.find((c) => c.slug === e.category)?.label ?? e.category],
              ["Starts", time(e.startsAt)],
              ["Venue", e.venue],
              ["Tickets", e.paid ? "Paid" : "Free"],
              ["Expected size", e.expectedSize?.toLocaleString("en-IN")],
            ]}
          />
        ) : (
          <p className={ui.secondary}>
            {q.host.kind === "venue"
              ? "A venue, no event. Once approved, they set up its address, hours and stations in Play Partner."
              : "Host only, no event yet."}
          </p>
        )}
      </Container>
    </div>
  );
}
