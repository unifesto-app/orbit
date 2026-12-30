import { SUPPORT_STATUSES, type StaffSupportList, type SupportStatus } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ListTable, PageHeader, Pages, StatusTabs, ui } from "../../ui";
import { time } from "../requests/status";
import { appLabel, STATUS_LABELS, who } from "./status";

// Support (X16; API: GET /galaxy/support), for holders of Queues: what people wrote from Help in the Orbit app, Event
// Partner and Play Partner, the newest message first. Contacts come masked.
export const metadata: Metadata = { title: "Support" };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default function Support({ searchParams }: PageProps<"/support">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Support" />
      <Suspense fallback={<nav aria-label="Thread status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/support">, "searchParams">) {
  const sp = await searchParams;
  const raw = first(sp.status);
  const status: SupportStatus = SUPPORT_STATUSES.includes(raw as SupportStatus) ? (raw as SupportStatus) : "open";
  const page = first(sp.page) ?? "1"; // the API answers page 1 for anything it can't read
  const r = await read<StaffSupportList>(`/galaxy/support?status=${status}&page=${encodeURIComponent(page)}`);

  return (
    <div className={ui.listing}>
      <StatusTabs
        label="Thread status"
        tabs={SUPPORT_STATUSES.map((s) => ({ href: `/support?status=${s}`, label: STATUS_LABELS[s], on: s === status }))}
        count={r.ok ? r.data.total : undefined}
      />
      {!r.ok ? (
        <Alert>{r.error.message}</Alert>
      ) : (
        <>
          {r.data.threads.length === 0 ? (
            <p className={ui.secondary}>{r.data.total === 0 ? "Nothing here." : "Nothing on this page."}</p>
          ) : (
            <ListTable label="Support">
              <thead>
                <tr>
                  <th>From</th>
                  <th>App</th>
                  <th>Last message</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {r.data.threads.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/support/${t.id}`} prefetch={false}>
                        {who(t.person)}
                      </Link>
                    </td>
                    <td>{appLabel(t.app)}</td>
                    <td>{t.preview}</td>
                    <td className="num">{time(t.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          )}
          <Pages path={`/support?status=${status}`} {...r.data} />
        </>
      )}
    </div>
  );
}
