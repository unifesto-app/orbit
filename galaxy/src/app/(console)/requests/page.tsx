import { HOST_KINDS, REQUEST_STATUSES, type RequestKind, type RequestStatus, type StaffEventRequest, type StaffVerifyRequest, VERIFY_STATUS_WORDS } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { read } from "../../../api";
import { linkOf } from "../../../link";
import { requestsIn, type RequestsPage } from "../../../requests";
import { Alert, ListTable, PageHeader, Pages, phone, StatusTabs, ui } from "../../ui";
import styles from "./requests.module.css";
import { STATUS_LABELS, time } from "./status";

// Event Requests (Hosts flow, H1.5; API: GET /galaxy/event-requests), for holders of Hosts: people asking to
// host, oldest first so the longest waiting is answered first. Contacts come masked. ?kind=verify (EVENT23): hosts asking
// to be verified, the queue's second kind.
export const metadata: Metadata = { title: "Requests" };

type Props = Pick<PageProps<"/requests">, "searchParams">;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const kindOf = (v: string | string[] | undefined): RequestKind => (first(v) === "verify" ? "verify" : "host");
const KINDS: { kind: RequestKind; label: string; href: string }[] = [
  { kind: "host", label: "New hosts", href: "/requests" },
  { kind: "verify", label: "Verify", href: "/requests?kind=verify" },
];
const VERIFY_STATUSES = Object.keys(VERIFY_STATUS_WORDS) as (keyof typeof VERIFY_STATUS_WORDS)[];

// One read of each list per request: the switch counts the open ones, and the page shows one of them. Cheaper than the
// Dashboard's counts, which read every block and write to the audit log.
const list = cache(async (kind: RequestKind, status: RequestStatus, page: string) => {
  const r = await read<RequestsPage>(`/galaxy/event-requests?kind=${kind}&status=${status}&page=${encodeURIComponent(page)}`);
  return r.ok ? { ...r, data: requestsIn(kind, r.data) } : r;
});

export default function Requests({ searchParams }: PageProps<"/requests">) {
  return (
    <div className={ui.page}>
      <PageHeader
        title="Requests"
        right={
          <Suspense fallback={<Switch />}>
            <Counted searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={<nav aria-label="Request status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Switch({ on, open }: { on?: RequestKind; open?: Partial<Record<RequestKind, number>> }) {
  return (
    <nav aria-label="Which requests" className={styles.switch}>
      {KINDS.map(({ kind, label, href }) => (
        <Link key={kind} href={href} prefetch={false} className={ui.btn} aria-current={kind === on ? "page" : undefined}>
          {label} {open?.[kind] !== undefined && <span className="num">{open[kind].toLocaleString("en-IN")}</span>}
        </Link>
      ))}
    </nav>
  );
}

async function Counted({ searchParams }: Props) {
  const on = kindOf((await searchParams).kind);
  const [host, verify] = await Promise.all([list("host", "open", "1"), list("verify", "open", "1")]);
  return <Switch on={on} open={{ host: host.ok ? host.data.total : undefined, verify: verify.ok ? verify.data.total : undefined }} />;
}

async function Body({ searchParams }: Props) {
  const sp = await searchParams;
  const kind = kindOf(sp.kind);
  const verify = kind === "verify";
  const statuses: readonly RequestStatus[] = verify ? VERIFY_STATUSES : REQUEST_STATUSES;
  const words: Partial<Record<RequestStatus, string>> = verify ? VERIFY_STATUS_WORDS : STATUS_LABELS;
  const status = statuses.find((s) => s === first(sp.status)) ?? "open";
  const at = (s: RequestStatus) => `/requests?${verify ? "kind=verify&" : ""}status=${s}`;
  const r = await list(kind, status, first(sp.page) ?? "1"); // the API answers page 1 for anything it can't read

  return (
    <div className={ui.listing}>
      <StatusTabs label="Request status" tabs={statuses.map((s) => ({ href: at(s), label: words[s]!, on: s === status }))} count={r.ok ? r.data.total : undefined} />
      {!r.ok ? (
        <Alert>{r.error.message}</Alert>
      ) : (
        <>
          {r.data.requests.length === 0 ? (
            <p className={ui.secondary}>No requests here.</p>
          ) : (
            <ListTable label={verify ? "Hosts asking to be verified" : "Requests"}>
              <thead>
                <tr>
                  <th>Host</th>
                  <th>Kind</th>
                  <th>City</th>
                  <th>{verify ? "Their link" : "First event"}</th>
                  <th>Sent by</th>
                  <th>Sent</th>
                </tr>
              </thead>
              <tbody>
                {r.data.requests.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <Link href={`/requests/${q.id}`} prefetch={false}>
                        {q.host.name}
                      </Link>
                    </td>
                    <td>{HOST_KINDS[q.host.kind] ?? q.host.kind}</td>
                    <td>{q.host.city}</td>
                    <td>{q.kind === "verify" ? <Site q={q} /> : q.kind === "owner" ? null : <FirstEvent q={q} />}</td>
                    <td>{q.user.name ?? (q.user.phone ? phone(q.user.phone) : q.user.email) ?? "No name yet"}</td>
                    <td className="num">{time(q.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          )}
          <Pages path={at(status)} {...r.data} />
        </>
      )}
    </div>
  );
}

// The site only, and not a link: it's opened from the ask's page, beside what to look for. A deleted account's link is gone.
const Site = ({ q }: { q: StaffVerifyRequest }) => <span className={styles.site}>{linkOf(q.link)?.site ?? q.link ?? "–"}</span>;

const FirstEvent = ({ q }: { q: StaffEventRequest }) =>
  q.event ? (
    <>
      {q.event.title}, <span className="num">{time(q.event.startsAt)}</span>
    </>
  ) : (
    <span className={ui.secondary}>Host only</span>
  );
