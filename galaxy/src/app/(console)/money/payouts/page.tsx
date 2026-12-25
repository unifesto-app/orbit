import type { Payouts } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, Badge, Container, ui } from "../../../ui";
import { Act } from "../../act";
import { cancelPayout, newPayout, payoutPaid } from "../actions";
import { inr, MoneyHeader, when } from "../tabs";

// Money › Payouts (API: GET /galaxy/money/payouts): each event's earnings worked out by the API, and the payouts sent
// by hand from the bank, marked paid with the bank's UTR.
export const metadata: Metadata = { title: "Payouts" };

const TONES = { requested: "warning", paid: "success", cancelled: "neutral" } as const;
const NAMES = { requested: "To pay", paid: "Paid", cancelled: "Cancelled" } as const;
const ACCOUNT_TONES = { checking: "warning", verified: "success", rejected: "error" } as const;
const ACCOUNT_NAMES = { checking: "To check", verified: "Verified", rejected: "Rejected" } as const;

// The host's bank account state: the API refuses Mark paid unless it's verified.
function Account({ state }: { state: Payouts["accounts"][string] | undefined }) {
  return state ? <Badge tone={ACCOUNT_TONES[state]}>{ACCOUNT_NAMES[state]}</Badge> : <Badge tone="neutral">None</Badge>;
}

export default function PayoutsPage() {
  return (
    <div className={ui.page}>
      <MoneyHeader current="payouts" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<Payouts>("/galaxy/money/payouts");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  return (
    <>
      <Container title="Payouts" count={r.data.payouts.length}>
        {r.data.payouts.length === 0 ? (
          <p className={ui.secondary}>No payouts yet.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Event</th>
                <th>Host</th>
                <th>Account</th>
                <th className={ui.amount}>Amount</th>
                <th>Status</th>
                <th>UTR</th>
                <th>Asked by</th>
                <th>By</th>
                <th>When</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.payouts.map((p) => (
                <tr key={p.id}>
                  <td>{p.eventTitle ?? "Slots"}</td>
                  <td>{p.hostName}</td>
                  <td>
                    <Account state={r.data.accounts[p.hostId]} />
                  </td>
                  <td className={`num ${ui.amount}`}>{inr(p.amountPaise)}</td>
                  <td>
                    <Badge tone={TONES[p.status]}>{NAMES[p.status]}</Badge>
                  </td>
                  <td>{p.utr ?? "–"}</td>
                  <td>{p.fromHost ? `Host, ${p.askedByName ?? "–"}` : "Staff"}</td>
                  <td>{p.byName ?? "–"}</td>
                  <td className="num">{when(p.at)}</td>
                  <td>
                    {p.status === "requested" && (
                      <div className={ui.row}>
                        <Act label="Mark paid" action={payoutPaid} hidden={{ id: p.id }} who="The host's admins are told it's paid">
                          <label>
                            UTR from the bank
                            <input className={ui.input} name="utr" required pattern="[A-Za-z0-9]{6,40}" />
                          </label>
                        </Act>
                        <Act label="Cancel" action={cancelPayout} hidden={{ id: p.id }} who="The host's admins see this" />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>
      <Container title="Earnings by event" count={r.data.earnings.length}>
        {r.data.earnings.length === 0 ? (
          <p className={ui.secondary}>No paid sales yet.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Event</th>
                <th>Host</th>
                <th className={ui.amount}>Sales</th>
                <th className={ui.amount}>Commission</th>
                <th className={ui.amount}>Refunded</th>
                <th className={ui.amount}>Earnings</th>
                <th className={ui.amount}>Paid out</th>
                <th className={ui.amount}>To pay</th>
                <th className={ui.amount}>Left</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.earnings.map((e) => (
                <tr key={e.eventId ?? e.hostId}>
                  <td>{e.eventTitle ?? "Slots"}</td>
                  <td>{e.hostName}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.salesPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.commissionPaise + e.includedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.refundedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.earningsPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.paidOutPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.requestedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(e.availablePaise)}</td>
                  <td>
                    {e.availablePaise > 0 && (
                      <Act label="New payout" action={newPayout} hidden={{ ...(e.eventId ? { eventId: e.eventId } : { hostId: e.hostId }), left: String(e.availablePaise) }} who="Everyone with Payouts sees this" keyed="payout">
                        <label>
                          Amount in rupees, up to <span className="num">{inr(e.availablePaise)}</span>
                          <input className={ui.input} name="rupees" type="number" min="0.01" step="0.01" max={e.availablePaise / 100} required />
                        </label>
                      </Act>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>
      <Container title="Slots by venue" count={r.data.venues.length}>
        {r.data.venues.length === 0 ? (
          <p className={ui.secondary}>No paid slots yet.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Venue</th>
                <th>Account</th>
                <th>Slots</th>
                <th className={ui.amount}>Sales</th>
                <th className={ui.amount}>Commission</th>
                <th className={ui.amount}>Refunded</th>
                <th className={ui.amount}>Earnings</th>
                <th className={ui.amount}>Waiting</th>
                <th className={ui.amount}>Paid out</th>
                <th className={ui.amount}>To pay</th>
                <th className={ui.amount}>Left</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.venues.map((v) => (
                <tr key={v.hostId}>
                  <td>{v.hostName}</td>
                  <td>
                    <Account state={r.data.accounts[v.hostId]} />
                  </td>
                  <td className="num">{v.bookings}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.salesPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.commissionPaise + v.includedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.refundedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.earningsPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.waitingPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.paidOutPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.requestedPaise)}</td>
                  <td className={`num ${ui.amount}`}>{inr(v.availablePaise)}</td>
                  <td>
                    {v.availablePaise > 0 && (
                      <Act label="New payout" action={newPayout} hidden={{ hostId: v.hostId, left: String(v.availablePaise) }} who="Everyone with Payouts sees this" keyed="payout">
                        <label>
                          Amount in rupees, up to <span className="num">{inr(v.availablePaise)}</span>
                          <input className={ui.input} name="rupees" type="number" min="0.01" step="0.01" max={v.availablePaise / 100} required />
                        </label>
                      </Act>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>
    </>
  );
}
