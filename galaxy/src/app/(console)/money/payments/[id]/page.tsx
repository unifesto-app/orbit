import { captured, PAYMENT_STATUS_WORDS, type PaymentDetail } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../../api";
import { Alert, Badge, Container, Pairs, ui } from "../../../../ui";
import { Act } from "../../../act";
import { refund } from "../../actions";
import { feeRows, paidRows, signed } from "../../paid";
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
  const took = captured(p);
  const fees = took ? feeRows(r.data) : null; // nothing captured, nothing kept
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
            ["Order", p.razorpayOrderId],
            ["Payment", p.razorpayPaymentId],
            ["Booking", p.bookingId],
            ["Created", <span key="t" className="num">{when(p.createdAt)}</span>],
          ]}
        />
      </Container>
      <Container title={took ? "What they paid" : "The order"}>
        <Sums rows={paidRows(p)} total={took ? "Charged" : "Order total"} paise={p.amountPaise} />
      </Container>
      {fees && (
        <Container title="Orbit’s fees">
          <Sums rows={fees.rows} total="Orbit keeps" paise={fees.keeps} note={fees.note} />
        </Container>
      )}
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

// Rows that add up to their total; `note`: what the total says of itself.
function Sums({ rows, total, paise, note }: { rows: { what: string; n: string; paise: number }[]; total: string; paise: number; note?: string }) {
  return (
    <table className={ui.table}>
      <tbody>
        {rows.map((l) => (
          <tr key={l.what}>
            <td>
              {l.what} <span className="num">{l.n}</span>
            </td>
            <td className={`num ${ui.amount}`}>{signed(l.paise)}</td>
          </tr>
        ))}
        <tr>
          <th scope="row">
            {total}
            {note && <div className={ui.secondary}>{note}</div>}
          </th>
          <td className={`num ${ui.amount}`}>{signed(paise)}</td>
        </tr>
      </tbody>
    </table>
  );
}
