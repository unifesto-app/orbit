import { hasPage, type RefundQueue } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { Alert, Container, ui } from "../../../ui";
import { MoneyHeader, RefundTable } from "../tabs";

// Money › Refunds (API: GET /galaxy/money/refunds): those on their way, and those Razorpay refused, which the poller
// retries hourly for a day and staff can send again.
export const metadata: Metadata = { title: "Refunds" };

export default function Refunds() {
  return (
    <div className={ui.page}>
      <MoneyHeader current="refunds" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const [r, who] = await Promise.all([read<RefundQueue>("/galaxy/money/refunds"), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const payments = who.ok && hasPage(who.data.staff, "payments");
  return (
    <>
      <Container title="Failed" count={r.data.failed.length}>
        {r.data.failed.length === 0 ? <p className={ui.secondary}>None failed.</p> : <RefundTable rows={r.data.failed} retry payments={payments} />}
      </Container>
      <Container title="On the way" count={r.data.open.length}>
        {r.data.open.length === 0 ? <p className={ui.secondary}>Nothing on the way.</p> : <RefundTable rows={r.data.open} payments={payments} />}
      </Container>
    </>
  );
}
