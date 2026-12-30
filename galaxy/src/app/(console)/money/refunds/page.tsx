import { hasPage, REFUNDS_MAX, type RefundAsk, type RefundAsks, type RefundQueue } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { Alert, Container, ListTable, LoadingSections, Pages, ui } from "../../../ui";
import { Act } from "../../act";
import { answerAsk } from "../actions";
import styles from "../money.module.css";
import { signed } from "../paid";
import { capped, first, inr, MoneyHeader, RefundTable, when } from "../tabs";

// Money › Refunds (API: GET /galaxy/money/refunds and /galaxy/money/refund-requests): buyers' refund asks that are
// Orbit's to answer (the host's Admins didn't within 3 days, or the event's refund cut-off has passed), a page at a
// time, then refunds on their way, and those Razorpay refused, which the poller retries hourly for a day and staff can
// send again.
export const metadata: Metadata = { title: "Refunds" };

export default function Refunds({ searchParams }: PageProps<"/money/refunds">) {
  return (
    <div className={ui.page}>
      <MoneyHeader current="refunds" />
      <Suspense fallback={<LoadingSections sections={[10, 8, 7]} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/money/refunds">, "searchParams">) {
  const page = first((await searchParams).page) ?? "1"; // the API answers page 1 for anything it can't read
  const [r, asks, who] = await Promise.all([read<RefundQueue>("/galaxy/money/refunds"), read<RefundAsks>(`/galaxy/money/refund-requests?page=${encodeURIComponent(page)}`), me()]);
  if (!r.ok || !asks.ok)
    return (
      <div className={ui.listing}>
        <Alert>{!r.ok ? r.error.message : !asks.ok ? asks.error.message : undefined}</Alert>
      </div>
    );
  const payments = who.ok && hasPage(who.data.staff, "payments");
  const failed = capped(r.data.failed.length, REFUNDS_MAX);
  const open = capped(r.data.open.length, REFUNDS_MAX);
  return (
    <>
      <Container title="Asked for" count={asks.data.total}>
        {asks.data.asks.length === 0 ? (
          <p className={ui.secondary}>{asks.data.total === 0 ? "No refund asks for Orbit to answer." : "Nothing on this page."}</p>
        ) : (
          <div className={styles.wide}>
            <AskTable rows={asks.data.asks} />
          </div>
        )}
        <Pages path="/money/refunds" {...asks.data} />
      </Container>
      <Container title="Failed" count={failed.count}>
        {failed.line}
        {r.data.failed.length === 0 ? <p className={ui.secondary}>None failed.</p> : <RefundTable label="Failed" rows={r.data.failed} retry payments={payments} />}
      </Container>
      <Container title="On the way" count={open.count}>
        {open.line}
        {r.data.open.length === 0 ? <p className={ui.secondary}>Nothing on the way.</p> : <RefundTable label="On the way" rows={r.data.open} payments={payments} />}
      </Container>
    </>
  );
}

// Each ask with its money in its own columns: what the buyer paid, what an approve sends back (the price, never the
// buyer fee), and what comes off the host's earnings for the event.
function AskTable({ rows }: { rows: RefundAsk[] }) {
  return (
    <ListTable label="Asked for">
      <thead>
        <tr>
          <th>Event</th>
          <th>Host</th>
          <th>Buyer</th>
          <th className={ui.amount}>Paid</th>
          <th className={ui.amount}>Back to buyer</th>
          <th className={ui.amount}>Off host earnings</th>
          <th>Their reason</th>
          <th>Asked</th>
          <th>Starts</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((a) => (
          <tr key={a.id}>
            <td>{a.eventTitle}</td>
            <td>{a.hostName}</td>
            <td>
              {a.buyerName ?? "–"}, {a.ticketTypeName} × <span className="num">{a.quantity}</span>
            </td>
            <td className={`num ${ui.amount}`}>{inr(a.paidPaise)}</td>
            <td className={`num ${ui.amount}`}>{inr(a.amountPaise)}</td>
            <td className={`num ${ui.amount}`}>{signed(-a.earningsPaise)}</td>
            <td>{a.reason}</td>
            <td className="num">{when(a.createdAt)}</td>
            <td className="num">{when(a.startsAt)}</td>
            <td>
              <div className={ui.row}>
                <Act label="Approve" title={`Approve ${inr(a.amountPaise)} back to ${a.buyerName ?? "the buyer"}`} action={answerAsk} hidden={{ id: a.id, verdict: "approve" }} who="The buyer reads this" note="The ticket is cancelled and the price goes back. Logged, and everyone with Refunds is emailed." />
                <Act label="Decline" title={`Decline ${a.buyerName ?? "the buyer"}’s refund for ${a.eventTitle}`} action={answerAsk} hidden={{ id: a.id, verdict: "decline" }} who="The buyer reads this" />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </ListTable>
  );
}
