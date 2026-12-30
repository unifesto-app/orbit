import { type PaymentStatus, REFUND_STATUS_WORDS, type RefundRow } from "@orbit/contract";
import type { ReactNode } from "react";
import { Badge, ListTable, PageHeader, ui } from "../../ui";
import { Act } from "../act";
import Link from "next/link";
import { retryRefund } from "./actions";
import { inr } from "./paid";

export { inr };

// Money's pages (Money flow; X2), each its own address and its own link in the side nav (nav.ts), with no tab strip
// of its own (owner, 3 Dec 2026, of People's: "add them in sidebar and remove here"). API: /galaxy/money/*, for holders
// of Money; anyone else gets Galaxy's not-found, as every gated page.
const PAGES = {
  payments: "Payments",
  bookings: "Bookings and tickets",
  refunds: "Refunds",
  payouts: "Payouts",
  accounts: "Payout accounts",
  fees: "Fees",
  failed: "Failed webhooks",
} as const;

export const MoneyHeader = ({ current, ...row }: { current: keyof typeof PAGES; count?: number; right?: ReactNode }) => <PageHeader title={PAGES[current]} {...row} />;

// A list the API sends the newest `max` of: its count, or at `max` none and a line saying so, as a count there would
// read as the total. `order`: what else decides which come first.
export const capped = (n: number, max: number, order = "") =>
  n < max
    ? { count: n, line: null }
    : {
        count: undefined,
        line: (
          <p className={ui.secondary}>
            The newest <span className="num">{max.toLocaleString("en-IN")}</span>
            {order}. Older ones aren’t here.
          </p>
        ),
      };

// A time as staff read it, in India's time.
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// A payment's status badge tone; its word is PAYMENT_STATUS_WORDS (@orbit/contract).
export const STATUS_TONES: Record<PaymentStatus, "success" | "info" | "warning" | "error" | "neutral"> = {
  created: "neutral",
  paid: "success",
  refundPending: "warning",
  refunded: "success",
  expired: "neutral",
  failed: "error",
};

const KINDS = { auto: "Automatic", staff: "Staff", request: "Asked for" } as const;
const TONES = { requested: "info", sent: "info", processed: "success", failed: "error" } as const;

// Refunds as a table named `label`, on Refunds and on one payment; `retry` adds Send again for failed ones. `payments`: the viewer holds
// Payments, so the payment links. A flag, not PageLink: client files import this one, and PageLink reads cookies.
export function RefundTable({ label, rows, retry, payments }: { label: string; rows: RefundRow[]; retry?: boolean; payments: boolean }) {
  return (
    <ListTable label={label}>
      <thead>
        <tr>
          <th className={ui.amount}>Amount</th>
          <th>Status</th>
          <th>Kind</th>
          <th>Reason</th>
          <th>Tries</th>
          <th>Payment</th>
          <th>Created</th>
          {retry && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map((f) => (
          <tr key={f.id}>
            <td className={`num ${ui.amount}`}>{inr(f.amountPaise)}</td>
            <td>
              <Badge tone={TONES[f.status]}>{REFUND_STATUS_WORDS[f.status]}</Badge>
            </td>
            <td>{KINDS[f.kind]}{f.byName ? `, ${f.byName}` : ""}</td>
            <td>{f.reason}</td>
            <td className="num">{f.attempts}</td>
            <td>
              {payments ? (
                <Link className={f.razorpayPaymentId ? "num" : undefined} href={`/money/payments/${f.paymentId}`} prefetch={false}>
                  {f.razorpayPaymentId ?? "Open"}
                </Link>
              ) : (
                (f.razorpayPaymentId ?? "–")
              )}
            </td>
            <td className="num">{when(f.createdAt)}</td>
            {retry && (
              <td>
                <Act label="Send again" title={`Send again ${inr(f.amountPaise)}${f.razorpayPaymentId ? ` on ${f.razorpayPaymentId}` : ""}`} action={retryRefund} hidden={{ id: f.id }} who="Everyone with Refunds sees this" />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </ListTable>
  );
}
