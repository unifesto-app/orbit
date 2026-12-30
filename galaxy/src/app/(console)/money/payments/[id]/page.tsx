import { captured, doorWords, PAYMENT_STATUS_WORDS, type PaymentDetail } from "@orbit/contract";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { read } from "../../../../../api";
import { type Line, statement } from "../../../../../statement";
import { Alert, Badge, Container, Facts, LoadingPage, PageHeader, Pairs, Refused, ui } from "../../../../ui";
import { Act, Copy } from "../../../act";
import { PageLink } from "../../../page-link";
import { refund } from "../../actions";
import styles from "../../money.module.css";
import { signed } from "../../paid";
import { inr, RefundTable, STATUS_TONES, when } from "../../tabs";

// Money › one payment (API: GET /galaxy/money/payments/:id; board G3): what was charged, its frozen terms and what they
// add up to (statement.ts), Razorpay's ids and fee, its refunds, and a staff refund up to what's left.
export const metadata: Metadata = { title: "Payment" };

export default function PaymentPage({ params }: PageProps<"/money/payments/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/money/payments" sub facts={5} sections={["text", "pairs", "table"]} />}>
      <Payment params={params} />
    </Suspense>
  );
}

async function Payment({ params }: Pick<PageProps<"/money/payments/[id]">, "params">) {
  const { id } = await params;
  const r = await read<PaymentDetail>(`/galaxy/money/payments/${encodeURIComponent(id)}`);
  if (!r.ok) return <Refused title="Payment" back="/money/payments">{r.error.message}</Refused>;
  const { payment: p, refunds, refundablePaise } = r.data;
  const { paid, fees } = statement(r.data);
  const took = captured(p);
  const ids: [string, string | null][] = [["Order", p.razorpayOrderId], ["Payment", p.razorpayPaymentId], ["Booking", p.bookingId]];
  return (
    <div className={ui.page}>
      <PageHeader title={inr(p.amountPaise)} back="/money/payments" crumb={p.razorpayOrderId} sub={`${p.userName ?? "No name yet"} · ${p.eventTitle ?? "Slot"}`} />

      <Facts
        facts={[
          ["Status", <Badge key="s" tone={STATUS_TONES[p.status]}>{PAYMENT_STATUS_WORDS[p.status]}</Badge>],
          ["Host", <PageLink key="h" page="hosts" href={`/hosts/${p.hostId}`}>{p.hostName}</PageLink>],
          ["Fee plan", `${p.plan}, fee ${p.feeIncluded ? "in the price" : "on top"}`],
          ["Where", doorWords(p)],
          ["Created", when(p.createdAt)],
        ]}
      />

      <Container side title={took ? "What they paid" : "The order"}>
        <Statement rows={paid.rows} total={took ? "Charged" : "Order total"} paise={paid.total} />
        {paid.included !== null && (
          <p className={ui.secondary}>
            of which buyer fee <span className="num">{inr(paid.included)}</span>
          </p>
        )}
        {!paid.adds && <Alert>These lines don’t add up to what was charged.</Alert>}
      </Container>

      {fees && (
        <Container side title="Orbit’s fees">
          <Statement rows={fees.rows} total="Orbit keeps" paise={fees.keeps} />
          <p className={ui.secondary}>
            {fees.razorpay ? (
              <>
                Razorpay’s fee on it: <span className="num">{inr(fees.razorpay.feePaise)}</span>
                {!!fees.razorpay.taxPaise && <> (GST <span className="num">{inr(fees.razorpay.taxPaise)}</span>)</>}, <span className="num">{signed(fees.razorpay.after)}</span> after it
              </>
            ) : (
              "Razorpay’s fee not in yet"
            )}
          </p>
        </Container>
      )}

      <Container side title="Ids">
        <Pairs pairs={ids.flatMap(([label, value]): [string, ReactNode, boolean][] => (value ? [[label, <Copy key={label} value={value} />, true]] : []))} />
      </Container>

      <Container
        side
        title="Refunds"
        count={refunds.length}
        action={
          refundablePaise > 0 && (
            <Act label="Refund" action={refund} hidden={{ id: p.id, left: String(refundablePaise) }} who="The buyer is told the amount; the reason stays with staff" keyed="refund">
              <label>
                Amount in rupees, up to <span className="num">{inr(refundablePaise)}</span>
                <input className={ui.input} name="rupees" type="number" min="0.01" step="0.01" max={refundablePaise / 100} required />
              </label>
            </Act>
          )
        }
      >
        {refunds.length === 0 ? <p className={ui.secondary}>No refunds.</p> : <RefundTable label="Refunds" rows={refunds} payments />}
      </Container>
    </div>
  );
}

// Lines over their total. Every amount shows its paise when any has some, so they line up.
function Statement({ rows, total, paise }: { rows: Line[]; total: string; paise: number }) {
  const paisa = [...rows.map((l) => l.paise), paise].some((n) => n % 100 !== 0);
  return (
    <dl className={styles.statement}>
      {rows.map((l) => (
        <div key={l.what} className={l.side && styles.side}>
          <dt>
            {l.what} <span className="num">{l.n}</span>
          </dt>
          <dd className="num">{signed(l.paise, paisa)}</dd>
        </div>
      ))}
      <div className={styles.total}>
        <dt>{total}</dt>
        <dd className="num">{signed(paise, paisa)}</dd>
      </div>
    </dl>
  );
}
