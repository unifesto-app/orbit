"use client";

import { BOOKING_STATUS_WORDS, type BookingStatus, PAYMENT_STATUS_WORDS } from "@orbit/contract";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import { Alert, Badge, Container, ui } from "../../../ui";
import { LiveSearch, sendKeeping } from "../../../live-search";
import { Act } from "../../act";
import { cancelBooking, type FoundBookings, searchBookings } from "../actions";
import { boughtLine, ticketPrice } from "../paid";
import { inr, when } from "../tabs";

const BOOKED: Record<BookingStatus, "success" | "neutral" | "warning"> = { confirmed: "success", cancelled: "neutral", cancelledByHost: "warning" };

// The newest bookings, or found by person (with People) or event, then cancel one. After a cancel the same search runs
// again so the row shows it. `first`: the newest, read with the page.
export function BookingSearch({ people, payments, first }: { people: boolean; payments: boolean; first: FoundBookings }) {
  const [found, search] = useActionState(searchBookings, first);
  const again = () => {
    const f = new FormData();
    f.set("person", found.person);
    f.set("event", found.event);
    startTransition(() => search(f));
  };
  return (
    <>
      <form action={search} onSubmit={sendKeeping(search)} className={ui.row}>
        {people && <LiveSearch className={ui.input} name="person" defaultValue={found.person} placeholder="Name, phone or email" aria-label="Person" minLength={3} />}
        <LiveSearch className={ui.input} name="event" defaultValue={found.event} placeholder="Event title or id" aria-label="Event" minLength={3} />
      </form>
      <Alert>{found.error}</Alert>
      {found.bookings && (
        <Container title={found.person || found.event ? "Bookings" : "Newest bookings"} count={found.bookings.length}>
          {found.bookings.length === 0 ? (
            <p className={ui.secondary}>{found.person || found.event ? "No bookings match." : "No bookings yet."}</p>
          ) : (
            <table className={ui.table}>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Status</th>
                  <th>Person</th>
                  <th>Event</th>
                  <th>Payment</th>
                  <th>Booked</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {found.bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <span className="num">{b.quantity}</span> × {b.ticketTypeName}
                      <div className={`${ui.secondary} num`}>{ticketPrice(b)}</div>
                    </td>
                    <td>
                      <Badge tone={BOOKED[b.status]}>{BOOKING_STATUS_WORDS[b.status]}</Badge>
                    </td>
                    <td>{b.userName ?? "No name yet"}</td>
                    <td>
                      {b.eventTitle}
                      <div className={ui.secondary}>{b.hostName}</div>
                    </td>
                    <td>
                      {b.payment && payments ? (
                        <Link href={`/money/payments/${b.payment.id}`} prefetch={false}>
                          <span className="num">{inr(b.payment.amountPaise)}</span>, {PAYMENT_STATUS_WORDS[b.payment.status]}
                        </Link>
                      ) : b.payment ? (
                        <>
                          <span className="num">{inr(b.payment.amountPaise)}</span>, {PAYMENT_STATUS_WORDS[b.payment.status]}
                        </>
                      ) : (
                        "–"
                      )}
                      {boughtLine(b) && <div className={`${ui.secondary} num`}>{boughtLine(b)}</div>}
                    </td>
                    <td className="num">{when(b.createdAt)}</td>
                    <td>
                      {b.status === "confirmed" && (
                        <Act
                          label="Cancel"
                          action={cancelBooking}
                          hidden={{ id: b.id }}
                          who={b.payment ? "Refunded in full. Everyone with Bookings sees this" : "Everyone with Bookings sees this"}
                          onDone={again}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Container>
      )}
    </>
  );
}
