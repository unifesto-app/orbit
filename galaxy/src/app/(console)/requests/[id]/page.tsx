import { categories, HOST_KINDS, type StaffEventRequest } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../../api";
import { Alert, Container, PageHeader, Pairs, phone, ui } from "../../../ui";
import { Act } from "../../act";
import { PageLink } from "../../page-link";
import { approveRequest, askChanges, declineRequest } from "../../actions";
import { RequestBadge, time } from "../status";

// One Event Request (Hosts flow, H1.5; API: GET /galaxy/event-requests/:id). Approve makes the host (live, Unverified)
// and its first event as a draft; asking for changes or declining sends the reason to the requester. The API refuses
// staff their own request, but not the platform owner.
export const metadata: Metadata = { title: "Request" };

export default function RequestPage({ params }: PageProps<"/requests/[id]">) {
  return (
    <Suspense fallback={null}>
      <Request params={params} />
    </Suspense>
  );
}

async function Request({ params }: Pick<PageProps<"/requests/[id]">, "params">) {
  const { id } = await params;
  const [r, viewer] = await Promise.all([read<StaffEventRequest>(`/galaxy/event-requests/${encodeURIComponent(id)}`), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const q = r.data;
  const e = q.event;
  // A person's page is People's; holders of Hosts alone see the name.
  const people = viewer.ok && !!viewer.data.staff?.pages.includes("users");
  // The API refuses a staff member answering their own request (403 self), the owner aside; hide the buttons too.
  const own = viewer.ok && viewer.data.id === q.user.id && !viewer.data.staff?.owner;
  const name = q.user.name ?? "No name yet";
  const toldThem = "The requester sees this";

  const pairs: [string, ReactNode][] = [
    ["Status", <RequestBadge key="s" status={q.status} />],
    ["Sent by", people ? <Link href={`/users/${q.user.id}`} prefetch={false}>{name}</Link> : name],
    ["Phone", q.user.phone && <span key="p" className="num">{phone(q.user.phone)}</span>],
    ["Email", q.user.email],
    ["Last changed", <span key="c" className="num">{time(q.updatedAt)}</span>],
    ["Answered", q.decidedAt && <span key="a" className="num">{time(q.decidedAt)}</span>],
  ];
  if (q.note) pairs.push(["Reason given", q.note]);
  // No prefetch: opening a host's page is written to the audit log.
  if (q.hostId) pairs.push(["Host", <PageLink key="h" page="hosts" href={`/hosts/${q.hostId}`}>Open the new host</PageLink>]);

  return (
    <div className={ui.page}>
      <PageHeader title={q.host.name} description={`Sent ${time(q.createdAt)}`} />

      <Container title="Request">
        <Pairs pairs={pairs} />
      </Container>

      <Container title="Host">
        <Pairs
          pairs={[
            ["Name", q.host.name],
            ["Kind", HOST_KINDS[q.host.kind] ?? q.host.kind],
            ["City", q.host.city],
            ["About", q.host.about],
          ]}
        />
      </Container>

      <Container title="First event">
        {e ? (
          <Pairs
            pairs={[
              ["Title", e.title],
              ["Category", categories.find((c) => c.slug === e.category)?.label ?? e.category],
              ["Starts", <span key="s" className="num">{time(e.startsAt)}</span>],
              ["Venue", e.venue],
              ["Tickets", e.paid ? "Paid" : "Free"],
              ["Expected size", e.expectedSize == null ? null : <span key="x" className="num">{e.expectedSize.toLocaleString("en-IN")}</span>],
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

      {!own && (q.status === "open" || q.status === "changes") && (
        <Container title="Actions">
          <div className={ui.page}>
            {q.status === "open" && (
              <>
                <Act label="Approve" action={approveRequest} hidden={{ id: q.id }} who="Staff see this; the requester doesn't" />
                <Act label="Ask for changes" action={askChanges} hidden={{ id: q.id }} who={toldThem} />
              </>
            )}
            <Act label="Decline" action={declineRequest} hidden={{ id: q.id }} who={toldThem} />
          </div>
        </Container>
      )}
    </div>
  );
}
