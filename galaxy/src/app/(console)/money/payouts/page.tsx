import { type EventEarnings, type Payouts, PAYOUTS_MAX, type VenueEarnings } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { moneyOf, payoutTotals } from "../../../../payouts";
import { Alert, Badge, Container, ListTable, LoadingSections, ui } from "../../../ui";
import { Act } from "../../act";
import { cancelPayout, newPayout, payoutPaid } from "../actions";
import styles from "../money.module.css";
import { LoadingOpenNumbers, OpenNumbers } from "../open-numbers";
import { signed } from "../paid";
import { capped, inr, MoneyHeader, when } from "../tabs";

// Money › Payouts (API: GET /galaxy/money/payouts): what's to pay, what's left and what went out this week, then the
// payouts sent by hand from the bank, marked paid with the bank's UTR, and each event's and venue's earnings worked out
// by the API. What comes off a row's earnings reads below 0, so each row adds up as it's drawn (payouts.ts).
export const metadata: Metadata = { title: "Payouts" };

const TONES = { requested: "warning", paid: "success", cancelled: "neutral" } as const;
const NAMES = { requested: "To pay", paid: "Paid", cancelled: "Cancelled" } as const;
const ACCOUNT_TONES = { checking: "warning", verified: "success", rejected: "error" } as const;
const ACCOUNT_NAMES = { checking: "To check", verified: "Verified", rejected: "Rejected" } as const;

// The host's bank account state: the API refuses Mark paid unless it's verified.
function Account({ state }: { state: Payouts["accounts"][string] | undefined }) {
  return state ? <Badge tone={ACCOUNT_TONES[state]}>{ACCOUNT_NAMES[state]}</Badge> : <Badge tone="neutral">None</Badge>;
}

const Paise = ({ of }: { of: number }) => <td className={`num ${ui.amount}`}>{signed(of)}</td>;
const Count = ({ n, one }: { n: number; one: string }) => (
  <>
    <span className="num">{n.toLocaleString("en-IN")}</span> {n === 1 ? one : `${one}s`}
  </>
);

// An event's payout, or (no event) a Venue's slot money.
function NewPayout({ from: e, title }: { from: EventEarnings | VenueEarnings; title: string }) {
  if (e.availablePaise <= 0) return null;
  return (
    <Act label="New payout" title={title} action={newPayout} hidden={{ ...("eventId" in e && e.eventId ? { eventId: e.eventId } : { hostId: e.hostId }), left: String(e.availablePaise) }} who="Everyone with Payouts sees this" keyed="payout">
      <label>
        Amount in rupees, up to <span className="num">{inr(e.availablePaise)}</span>
        <input className={ui.input} name="rupees" type="number" min="0.01" step="0.01" max={e.availablePaise / 100} required />
      </label>
    </Act>
  );
}

export default function PayoutsPage() {
  return (
    <div className={ui.page}>
      <MoneyHeader current="payouts" />
      <Suspense
        fallback={
          <>
            <LoadingOpenNumbers n={3} />
            <LoadingSections sections={[9, 10, 12]} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<Payouts>("/galaxy/money/payouts");
  if (!r.ok)
    return (
      <div className={ui.listing}>
        <Alert>{r.error.message}</Alert>
      </div>
    );
  const { payouts, earnings, venues, accounts } = r.data;
  const t = payoutTotals(r.data, new Date().getTime());
  const list = capped(payouts.length, PAYOUTS_MAX);
  const charged = earnings.some((e) => e.chargePaise);
  return (
    <>
      <OpenNumbers
        items={[
          {
            value: inr(t.toPay.paise),
            label: "To pay",
            line: t.capped ? "Asked for, not sent yet" : <><Count n={t.toPay.payouts} one="payout" /> asked</>,
          },
          {
            value: inr(t.left.paise),
            label: "Left to pay out",
            line: (
              <>
                {t.left.events + t.left.venues === 0 ? "Nothing left" : "Across "}
                {t.left.events > 0 && <Count n={t.left.events} one="event" />}
                {t.left.events > 0 && t.left.venues > 0 && " and "}
                {t.left.venues > 0 && <Count n={t.left.venues} one="venue" />}
                {t.below.pots > 0 && (
                  <>
                    . <span className="num">{inr(t.below.paise)}</span> below zero on <span className="num">{t.below.pots}</span> not taken off
                  </>
                )}
              </>
            ),
          },
          {
            value: inr(t.paidWeek.paise),
            label: "Paid this week",
            line: t.capped ? <>Of the newest <span className="num">{PAYOUTS_MAX}</span> payouts</> : <Count n={t.paidWeek.payouts} one="payout" />,
          },
        ]}
      />
      <Container title="Payouts" count={list.count}>
        {list.line}
        {payouts.length === 0 ? (
          <p className={ui.secondary}>No payouts yet.</p>
        ) : (
          <div className={styles.wide}>
            <ListTable label="Payouts">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Host</th>
                  <th>Account</th>
                  <th className={ui.amount}>Amount</th>
                  <th>Status</th>
                  <th>UTR</th>
                  <th>Asked by</th>
                  <th>When</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td>{p.eventTitle ?? "Slots"}</td>
                    <td>{p.hostName}</td>
                    <td>
                      <Account state={accounts[p.hostId]} />
                    </td>
                    <td className={`num ${ui.amount}`}>{inr(p.amountPaise)}</td>
                    <td>
                      <Badge tone={TONES[p.status]}>{NAMES[p.status]}</Badge>
                    </td>
                    <td className={p.utr ? "num" : undefined}>{p.utr ?? "–"}</td>
                    <td>{p.fromHost ? `Host, ${p.askedByName ?? "–"}` : "Staff"}</td>
                    <td>
                      <span className="num">{when(p.at)}</span>
                      {p.byName && <div className={ui.secondary}>by {p.byName}</div>}
                    </td>
                    <td>
                      {p.status === "requested" && (
                        <div className={ui.row}>
                          <Act label="Mark paid" title={`Mark paid ${inr(p.amountPaise)} to ${p.hostName}`} action={payoutPaid} hidden={{ id: p.id }} who="The host's admins are told it's paid">
                            <label>
                              UTR from the bank
                              <input className={ui.input} name="utr" required pattern="[A-Za-z0-9]{6,40}" />
                            </label>
                          </Act>
                          <Act label="Cancel" title={`Cancel ${inr(p.amountPaise)} to ${p.hostName}`} action={cancelPayout} hidden={{ id: p.id }} who="The host's admins see this" />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </ListTable>
          </div>
        )}
      </Container>
      <Container title="Earnings by event" count={earnings.length}>
        {earnings.length === 0 ? (
          <p className={ui.secondary}>No paid sales yet.</p>
        ) : (
          <div className={styles.wide}>
            <ListTable label="Earnings by event">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Host</th>
                  <th className={ui.amount}>Sales</th>
                  <th className={ui.amount}>Commission</th>
                  <th className={ui.amount}>Refunded</th>
                  {charged && <th className={ui.amount}>Charge</th>}
                  <th className={ui.amount}>Earnings</th>
                  <th className={ui.amount}>Paid out</th>
                  <th className={ui.amount}>To pay</th>
                  <th className={ui.amount}>Left</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {earnings.map((e) => {
                  const m = moneyOf(e);
                  return (
                    <tr key={e.eventId ?? e.hostId}>
                      <td>{e.eventTitle ?? "Slots"}</td>
                      <td>{e.hostName}</td>
                      <td className={ui.amount}>
                        <span className="num">{inr(m.sales)}</span>
                        {!!e.couponPaise && (
                          <div className={ui.secondary}>
                            after <span className="num">{inr(e.couponPaise)}</span> in coupons
                          </div>
                        )}
                      </td>
                      <Paise of={m.commission} />
                      <Paise of={m.refunded} />
                      {charged && <Paise of={m.charge} />}
                      <Paise of={m.earnings} />
                      <Paise of={m.paidOut} />
                      <Paise of={m.toPay} />
                      <Paise of={m.left} />
                      <td>
                        <NewPayout from={e} title={`New payout to ${e.hostName} for ${e.eventTitle ?? "slots"}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ListTable>
          </div>
        )}
      </Container>
      <Container title="Slots by venue" count={venues.length}>
        {venues.length === 0 ? (
          <p className={ui.secondary}>No paid slots yet.</p>
        ) : (
          <div className={styles.wide}>
            <ListTable label="Slots by venue">
              <thead>
                <tr>
                  <th>Venue</th>
                  <th>Account</th>
                  <th className={ui.amount}>Slots</th>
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
                {venues.map((v) => {
                  const m = moneyOf(v);
                  return (
                    <tr key={v.hostId}>
                      <td>{v.hostName}</td>
                      <td>
                        <Account state={accounts[v.hostId]} />
                      </td>
                      <td className={`num ${ui.amount}`}>{v.bookings.toLocaleString("en-IN")}</td>
                      <Paise of={m.sales} />
                      <Paise of={m.commission} />
                      <Paise of={m.refunded} />
                      <Paise of={m.earnings} />
                      <Paise of={m.waiting} />
                      <Paise of={m.paidOut} />
                      <Paise of={m.toPay} />
                      <Paise of={m.left} />
                      <td>
                        <NewPayout from={v} title={`New payout to ${v.hostName} for slots`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </ListTable>
          </div>
        )}
      </Container>
    </>
  );
}
