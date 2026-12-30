"use client";

import { BOOKING_STATUS_WORDS, type BookingStatus, PAYMENT_STATUS_WORDS } from "@orbit/contract";
import Link from "next/link";
import { startTransition, useActionState } from "react";
import { Icon } from "../../../icons";
import { Alert, Badge, Container, ListTable, Pages, ui } from "../../../ui";
import { LiveSearch, sendKeeping } from "../../../live-search";
import { Act } from "../../act";
import { cancelBooking, type FoundBookings, searchBookings } from "../actions";
import { boughtLine, ticketPrice } from "../paid";
import styles from "../money.module.css";
import { inr, MoneyHeader, when } from "../tabs";

const BOOKED: Record<BookingStatus, "success" | "neutral" | "error"> = { confirmed: "success", cancelled: "neutral", cancelledByHost: "error" };

// The title row with its search, then every booking, newest first, or those found by person (with People), event or
// booking id, each one cancellable, a page at a time through the same action. After a cancel the same page runs again so
// the row shows it. `first`: the newest page, read with this one.
export function BookingSearch({ people, payments, first }: { people: boolean; payments: boolean; first: FoundBookings }) {
  const [{ person, event, found, error }, search, pending] = useActionState(searchBookings, first);
  const run = (page: number) => {
    const f = new FormData();
    f.set("person", person);
    f.set("event", event);
    f.set("page", String(page));
    startTransition(() => search(f));
  };
  const title = person || event ? "Search results" : "All bookings";
  return (
    <>
      <MoneyHeader
        current="bookings"
        right={
          <form action={search} onSubmit={sendKeeping(search)} role="search" className={styles.searches}>
            {people && (
              <div className={ui.search}>
                <Icon name="search" />
                <LiveSearch className={ui.input} name="person" defaultValue={person} placeholder="Name, phone or email" aria-label="Person" minLength={3} />
              </div>
            )}
            <div className={ui.search}>
              <Icon name="search" />
              <LiveSearch className={ui.input} name="event" defaultValue={event} placeholder="Event or booking id" aria-label="Event or booking id" minLength={3} />
            </div>
          </form>
        }
      />
      <div className={ui.listing}>
        <Alert>{error}</Alert>
        {found && (
          <Container title={title} count={found.total}>
            {found.bookings.length === 0 ? (
              <p className={ui.secondary}>{found.total > 0 ? "Nothing on this page." : person || event ? "No bookings match." : "No bookings yet."}</p>
            ) : (
              <ListTable label={title}>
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
                            title={`Cancel ${b.quantity} × ${b.ticketTypeName} for ${b.userName ?? "this person"}, ${b.eventTitle}`}
                            action={cancelBooking}
                            hidden={{ id: b.id }}
                            who={b.payment ? "Refunded in full. Everyone with Bookings sees this" : "Everyone with Bookings sees this"}
                            onDone={() => run(found.page)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </ListTable>
            )}
            {/* Not while a new search is on its way: the turn would bring the old one back over it. */}
            <Pages onPage={(page) => pending || run(page)} {...found} />
          </Container>
        )}
      </div>
    </>
  );
}
