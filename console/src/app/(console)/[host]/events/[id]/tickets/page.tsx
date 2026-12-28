import type { EventStats, RefundAsk, TicketType } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../../api";
import { PAGE_ROLES, refundRows, teamOf, ticketRows, ticketsLocked } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import home from "../../../home.module.css";
import styles from "../event.module.css";
import { eventOf, gate, withNow } from "../load";
import { Refunds, TicketTypes } from "./form";

// Tickets (Event.dc.html, tab tickets): the ticket types with Edit and Add, then every refund ask on the event. The
// reads at once; the types need both the list and the stats (sold per type). Its lead: the types alone (refund asks are
// the Admins').
export default function Tickets({ params }: PageProps<"/[host]/events/[id]/tickets">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

const Failed = () => (
  <p role="alert" className={ui.secondary}>
    This didn&apos;t load. Reload to try again.
  </p>
);

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/tickets">, "params">) {
  const { host, id } = await params;
  const role = await gate(host, id, PAGE_ROLES.tickets);
  if (!role) return null; // the layout says so
  const r = await eventOf(host, id);
  if (!r) notFound();
  if (!r.ok) return null; // the layout says so
  const e = r.data;
  const {
    got: [types, stats, asks],
    now,
  } = await withNow(
    Promise.all([
    call<TicketType[]>("GET", `/events/${id}/tickets`),
    call<EventStats>("GET", `/events/${id}/stats`),
      role === "lead" ? null : call<RefundAsk[]>("GET", `/hosts/${host}/refund-requests?event=${id}`),
    ]),
  );
  const refunds = asks?.ok ? refundRows(asks.data, now) : [];

  return (
    <div className={styles.stack}>
      {types.ok && stats.ok ? (
        <TicketTypes host={host} id={id} types={types.data} rows={ticketRows(types.data, stats.data.types, e)} team={teamOf(e)} locked={ticketsLocked(e, now)} />
      ) : (
        <section className={styles.section}>
          <h2 className={home.h2}>Ticket types</h2>
          <Failed />
        </section>
      )}
      {asks && !asks.ok ? (
        <section className={styles.section}>
          <h2 className={home.h2}>Refunds</h2>
          <Failed />
        </section>
      ) : (
        refunds.length > 0 && <Refunds host={host} rows={refunds} cutoff={e.refundCutoffHours} />
      )}
    </div>
  );
}
