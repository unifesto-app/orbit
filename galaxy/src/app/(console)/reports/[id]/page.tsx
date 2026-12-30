import { hasPage, REPORT_REASON_LABELS, type StaffReportDetail } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../../api";
import { Address, Container, Facts, LoadingPage, PageHeader, Pairs, phone, Refused, ui } from "../../../ui";
import { Act, Actions, Copy } from "../../act";
import { dismissReport, resolveReport } from "../../actions";
import { time } from "../../requests/status";
import { KINDS, ReportBadge } from "../status";

// One report (X15; API: GET /galaxy/reports/:id). Resolve or dismiss only closes it; acting on the event or host
// (unpublish, cancel, suspend) is on that event's or host's own page, linked here. A person in a room is acted on in
// that room's page (remove the card, bar from rooms), linked to their card.
export const metadata: Metadata = { title: "Report" };

export default function ReportPage({ params }: PageProps<"/reports/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/reports" sub facts={3} actions sections={["pairs"]} />}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: Pick<PageProps<"/reports/[id]">, "params">) {
  const { id } = await params;
  const [r, viewer] = await Promise.all([read<StaffReportDetail>(`/galaxy/reports/${encodeURIComponent(id)}`), me()]);
  if (!r.ok) return <Refused title="Report" back="/reports">{r.error.message}</Refused>;
  const q = r.data;
  const staff = viewer.ok ? viewer.data.staff : null;
  // A person's page is Users'; holders of Reports alone see the name.
  const people = hasPage(staff, "users");
  const name = q.reporter.name ?? "No name yet";
  const s = q.subject;
  // A host's page is Hosts', an event's Events', a room Rooms'; holders of Reports alone see the name.
  const subjectPage = s.kind === "host" ? "hosts" : "events";
  const hostsToo = s.kind !== "person" && hasPage(staff, subjectPage);
  const rooms = hasPage(staff, "rooms");
  const kind = KINDS[s.kind];
  // No prefetch: opening a host's page is written to the audit log.
  const subject = hostsToo ? (
    <Link href={`/${s.kind === "host" ? "hosts" : "events"}/${q.subject.id}`} prefetch={false}>
      {q.subject.name}
    </Link>
  ) : (
    q.subject.name
  );

  // No prefetch: opening a room is written to the audit log.
  const room =
    s.kind === "person" && rooms ? (
      <Link href={`/rooms/${s.id}${s.person.memberId ? `#${s.person.memberId}` : ""}`} prefetch={false}>
        {s.person.memberId ? "Their card in the room" : "The room"}
      </Link>
    ) : null;
  const personName = s.kind === "person" ? (s.person.name ?? "No name yet") : "";

  return (
    <div className={ui.page}>
      <PageHeader title={s.kind === "person" ? `${personName} in ${s.name}` : s.name} back="/reports" description={`${kind} reported ${time(q.createdAt)}`} />

      <Facts
        facts={[
          ["Status", <ReportBadge key="s" status={q.status} />],
          ["Reason", REPORT_REASON_LABELS[q.reason]],
          ["Open reports on it", String(q.openOnSubject)],
        ]}
      />

      {q.status === "open" && (
        <Actions>
          <p className={ui.secondary}>
            {s.kind === "person" ? (
              room ? <>To remove their card or bar them from rooms, open {room}.</> : "Ask someone with Rooms to remove their card or bar them."
            ) : hostsToo ? (
              <>
                To unpublish, cancel or suspend, open the {kind.toLowerCase()}&apos;s page: {subject}.
              </>
            ) : (
              `Ask someone with ${s.kind === "host" ? "Hosts" : "Events"} to act on it.`
            )}
          </p>
          <Act label="Resolve" action={resolveReport} hidden={{ id: q.id }} who="Staff see this; the reporter doesn't" optional />
          <Act label="Dismiss" action={dismissReport} hidden={{ id: q.id }} who="Staff see this; the reporter doesn't" optional />
        </Actions>
      )}

      <Container side title="Report">
        <Pairs
          pairs={[
            ...((s.kind === "person"
              ? [
                  ["Person", people ? <Link href={`/users/${s.person.userId}`} prefetch={false}>{personName}</Link> : personName],
                  ["Their card", s.person.line ?? "Gone with their account"],
                  ["Room", room],
                  ["Event", subject],
                ]
              : [[kind, subject]]) as [string, ReactNode][]),
            ["Link", <Address key="l" kind={s.kind === "host" ? "host" : "event"} slug={s.slug} />],
            ["Their note", q.note, true],
            ["Sent by", people ? <Link href={`/users/${q.reporter.id}`} prefetch={false}>{name}</Link> : name],
            ["Phone", q.reporter.phone && phone(q.reporter.phone)],
            ["Email", q.reporter.email],
            ["Decided", q.decidedAt && `${time(q.decidedAt)}${q.decidedBy ? ` by ${q.decidedBy.name ?? "staff"}` : ""}`],
            ["Staff note", q.staffNote, true],
            ["Id", <Copy key="i" value={q.id} />, true],
          ]}
        />
      </Container>
    </div>
  );
}
