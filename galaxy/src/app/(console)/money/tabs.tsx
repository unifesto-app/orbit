import type { PaymentStatus, RefundRow } from "@orbit/contract";
import { Badge, PageHeader, ui } from "../../ui";
import { Act } from "../act";
import Link from "next/link";
import { retryRefund } from "./actions";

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

export const MoneyHeader = ({ current }: { current: keyof typeof PAGES }) => <PageHeader title={PAGES[current]} />;

// Paise as staff read them: "₹1,236", "₹0" (never "Free": these are amounts, not prices).
export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100);

// A time as staff read it, in India's time.
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// A payment's status as staff read it, with its badge tone.
export const STATUS: Record<PaymentStatus, [string, "success" | "info" | "warning" | "error" | "neutral"]> = {
  created: ["Not paid yet", "neutral"],
  paid: ["Paid", "success"],
  refundPending: ["Refund pending", "warning"],
  refunded: ["Refunded", "info"],
  expired: ["Expired", "neutral"],
  failed: ["Failed", "error"],
};

const KINDS = { auto: "Automatic", staff: "Staff", request: "Asked for" } as const;
const TONES = { requested: "neutral", sent: "info", processed: "success", failed: "error" } as const;

// Refunds as a table, on Refunds and on one payment; `retry` adds Send again for failed ones. `payments`: the viewer holds
// Payments, so the payment links. A flag, not PageLink: client files import this one, and PageLink reads cookies.
export function RefundTable({ rows, retry, payments }: { rows: RefundRow[]; retry?: boolean; payments: boolean }) {
  return (
    <table className={ui.table}>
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
              <Badge tone={TONES[f.status]}>{f.status[0]!.toUpperCase() + f.status.slice(1)}</Badge>
            </td>
            <td>{KINDS[f.kind]}{f.byName ? `, ${f.byName}` : ""}</td>
            <td>{f.reason}</td>
            <td className="num">{f.attempts}</td>
            <td>
              {payments ? (
                <Link href={`/money/payments/${f.paymentId}`} prefetch={false}>
                  {f.razorpayPaymentId ?? "Open"}
                </Link>
              ) : (
                (f.razorpayPaymentId ?? "—")
              )}
            </td>
            <td className="num">{when(f.createdAt)}</td>
            {retry && (
              <td>
                <Act label="Send again" action={retryRefund} hidden={{ id: f.id }} who="Everyone with Refunds sees this" />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
