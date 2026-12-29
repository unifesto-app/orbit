import { PAYMENT_STATUS_WORDS, type PaymentDetail } from "@orbit/contract";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { read } from "../../../../../api";
import { Alert, Badge, Container, Pairs, ui } from "../../../../ui";
import { Act } from "../../../act";
import { refund } from "../../actions";
import { paidRows } from "../../paid";
import { inr, MoneyHeader, RefundTable, STATUS_TONES, when } from "../../tabs";

// Money › one payment (API: GET /galaxy/money/payments/:id): its frozen terms, what they add up to, Razorpay's ids and fee, its refunds, and
// a staff refund up to what's left.
export const metadata: Metadata = { title: "Payment" };

export default function Payment({ params }: PageProps<"/money/payments/[id]">) {
  return (
    <div className={ui.page}>
      <MoneyHeader current="payments" />
      <Suspense fallback={null}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}

async function Body({ params }: Pick<PageProps<"/money/payments/[id]">, "params">) {
  const { id } = await params;
  const r = await read<PaymentDetail>(`/galaxy/money/payments/${encodeURIComponent(id)}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const { payment: p, refunds, refundablePaise } = r.data;
  const took = p.status === "paid" || p.status === "refundPending" || p.status === "refunded"; // Razorpay took the money
  return (
    <>
      <Container title="Details">
        <Pairs
          pairs={[
            ["Status", <Badge key="s" tone={STATUS_TONES[p.status]}>{PAYMENT_STATUS_WORDS[p.status]}</Badge>],
            ["Buyer", p.userName ?? "No name yet"],
            ["Event", p.eventTitle],
            ["Host", p.hostName],
            ["Fee plan", `${p.plan}${p.feeIncluded ? ", fee in the price" : ""}`],
            ...(p.feeIncluded ? [["Buyer fee", <span key="f" className="num">{inr(p.buyerFeePaise)}</span>] as [string, ReactNode]] : []),
            ["Commission", <span key="c" className="num">{inr(p.commissionPaise)}</span>],
            [
              "Razorpay fee",
              p.razorpayFeePaise == null ? null : (
                <>
                  <span className="num">{inr(p.razorpayFeePaise)}</span> (GST <span className="num">{inr(p.razorpayTaxPaise ?? 0)}</span>)
                </>
              ),
            ],
            ["Order", p.razorpayOrderId],
            ["Payment", p.razorpayPaymentId],
            ["Booking", p.bookingId],
            ["Created", <span key="t" className="num">{when(p.createdAt)}</span>],
          ]}
        />
      </Container>
      <Container title={took ? "What they paid" : "The order"}>
        <table className={ui.table}>
          <tbody>
            {paidRows(p).map((l) => (
              <tr key={l.what}>
                <td>
                  {l.what} <span className="num">{l.n}</span>
                </td>
                <td className={`num ${ui.amount}`}>{l.paise < 0 ? `− ${inr(-l.paise)}` : inr(l.paise)}</td>
              </tr>
            ))}
            <tr>
              <th scope="row">{took ? "Charged" : "Order total"}</th>
              <td className={`num ${ui.amount}`}>{inr(p.amountPaise)}</td>
            </tr>
          </tbody>
        </table>
      </Container>
      <Container title="Refunds" count={refunds.length}>
        {refunds.length === 0 ? <p className={ui.secondary}>No refunds.</p> : <RefundTable rows={refunds} payments />}
        {refundablePaise > 0 && (
          <Act label="Refund" action={refund} hidden={{ id: p.id, left: String(refundablePaise) }} who="The buyer is told the amount; the reason stays with staff" keyed="refund">
            <label>
              Amount in rupees, up to <span className="num">{inr(refundablePaise)}</span>
              <input className={ui.input} name="rupees" type="number" min="0.01" step="0.01" max={refundablePaise / 100} required />
            </label>
          </Act>
        )}
      </Container>
    </>
  );
}
