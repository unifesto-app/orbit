import { PAYMENT_STATUS_WORDS, PAYMENT_STATUSES, type PaymentList, type PaymentStatus } from "@orbit/contract";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Icon } from "../../../icons";
import { LiveSearch } from "../../../live-search";
import { Alert, Badge, ListTable, Pages, StatusTabs, ui } from "../../../ui";
import { first, inr, MoneyHeader, STATUS_TONES, when } from "../tabs";

// Money › Payments (API: GET /galaxy/money/payments): every Razorpay order, newest first, by status, and found by
// event, host or an id. Never by the buyer: what's typed is in the address.
export const metadata: Metadata = { title: "Payments" };

export default function Payments({ searchParams }: PageProps<"/money/payments">) {
  return (
    <div className={ui.page}>
      <MoneyHeader
        current="payments"
        right={
          <Suspense fallback={null}>
            <Search searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={<nav aria-label="Payment status" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Props = Pick<PageProps<"/money/payments">, "searchParams">;

const asked = async ({ searchParams }: Props) => {
  const sp = await searchParams;
  const raw = first(sp.status);
  const status = PAYMENT_STATUSES.includes(raw as PaymentStatus) ? (raw as PaymentStatus) : null;
  return { status, q: first(sp.q)?.trim() ?? "", page: first(sp.page) ?? "1" };
};

async function Search(props: Props) {
  const { status, q } = await asked(props);
  return (
    <Form action="/money/payments" replace scroll={false} role="search" className={ui.search}>
      {status && <input type="hidden" name="status" value={status} />}
      <Icon name="search" />
      <LiveSearch className={ui.input} name="q" defaultValue={q} placeholder="Event, host or payment id" aria-label="Event, host or payment id" />
    </Form>
  );
}

async function Body(props: Props) {
  const { status, q, page } = await asked(props);
  const query = (s: PaymentStatus | null) => new URLSearchParams({ ...(s && { status: s }), ...(q && { q }) }).toString();
  // A tab keeps what's in the search box, so the box and the list never disagree.
  const at = (s: PaymentStatus | null) => `/money/payments${query(s) && `?${query(s)}`}`;
  const r = await read<PaymentList>(`/galaxy/money/payments?${query(status)}&page=${encodeURIComponent(page)}`);
  return (
    <div className={ui.listing}>
      <StatusTabs
        label="Payment status"
        tabs={[null, ...PAYMENT_STATUSES].map((s) => ({ href: at(s), label: s ? PAYMENT_STATUS_WORDS[s] : "All", on: s === status }))}
        count={r.ok ? r.data.total : undefined}
      />
      {!r.ok ? (
        <Alert>{r.error.message}</Alert>
      ) : (
        <>
          {r.data.payments.length === 0 ? (
            <p className={ui.secondary}>{r.data.total === 0 ? "No payments here." : "Nothing on this page."}</p>
          ) : (
            <ListTable label="Payments">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Status</th>
                  <th className={ui.amount}>Amount</th>
                  <th>Buyer</th>
                  <th>Event</th>
                  <th>Host</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {r.data.payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/money/payments/${p.id}`} prefetch={false} className="num">
                        {p.razorpayOrderId}
                      </Link>
                    </td>
                    <td>
                      <Badge tone={STATUS_TONES[p.status]}>{PAYMENT_STATUS_WORDS[p.status]}</Badge>
                    </td>
                    <td className={`num ${ui.amount}`}>{inr(p.amountPaise)}</td>
                    <td>{p.userName ?? <span className={ui.secondary}>No name yet</span>}</td>
                    <td>{p.eventTitle ?? `${p.hostName} (slot)`}</td>
                    <td>{p.hostName}</td>
                    <td className="num">{when(p.createdAt)}</td>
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
