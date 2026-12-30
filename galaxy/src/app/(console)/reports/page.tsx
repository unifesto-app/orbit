import { REPORT_REASON_LABELS, REPORT_STATUSES, type ReportStatus, type StaffReportList } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ListTable, PageHeader, Pages, phone, StatusTabs, ui } from "../../ui";
import { time } from "../requests/status";
import { KINDS, STATUS_LABELS } from "./status";

// Reports (X15; API: GET /galaxy/reports), for holders of Queues: people flagging an event or a host from its page in
// the app, or a person in an event's room (inRoom), newest first. Contacts come masked.
export const metadata: Metadata = { title: "Reports" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function Reports({ searchParams }: PageProps<"/reports">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Reports" />
      <Suspense fallback={<nav aria-label="Report status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/reports">, "searchParams">) {
  const sp = await searchParams;
  const raw = first(sp.status);
  const status: ReportStatus = REPORT_STATUSES.includes(raw as ReportStatus) ? (raw as ReportStatus) : "open";
  const page = first(sp.page) ?? "1"; // the API answers page 1 for anything it can't read
  const r = await read<StaffReportList>(`/galaxy/reports?status=${status}&page=${encodeURIComponent(page)}`);

  return (
    <div className={ui.listing}>
      <StatusTabs
        label="Report status"
        tabs={REPORT_STATUSES.map((s) => ({ href: `/reports?status=${s}`, label: STATUS_LABELS[s], on: s === status }))}
        count={r.ok ? r.data.total : undefined}
      />
      {!r.ok ? (
        <Alert>{r.error.message}</Alert>
      ) : (
        <>
          {r.data.reports.length === 0 ? (
            <p className={ui.secondary}>{r.data.total === 0 ? "No reports here." : "Nothing on this page."}</p>
          ) : (
            <ListTable label="Reports">
              <thead>
                <tr>
                  <th>About</th>
                  <th>Kind</th>
                  <th>Reason</th>
                  <th>Open on it</th>
                  <th>Sent by</th>
                  <th>Sent</th>
                </tr>
              </thead>
              <tbody>
                {r.data.reports.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <Link href={`/reports/${q.id}`} prefetch={false}>
                        {q.subject.kind === "person" ? `${q.subject.person.name ?? "No name yet"} in ${q.subject.name}` : q.subject.name}
                      </Link>
                    </td>
                    <td>{KINDS[q.subject.kind]}</td>
                    <td>{REPORT_REASON_LABELS[q.reason]}</td>
                    <td className="num">{q.openOnSubject.toLocaleString("en-IN")}</td>
                    <td>{q.reporter.name ?? (q.reporter.phone ? phone(q.reporter.phone) : q.reporter.email) ?? "No name yet"}</td>
                    <td className="num">{time(q.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          )}
          <Pages path={`/reports?status=${status}`} {...r.data} />
        </>
      )}
    </div>
  );
}
