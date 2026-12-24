import type { DoorGuests } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../../api";
import ui from "../../../../../ui.module.css";
import styles from "../event.module.css";
import { eventOf, withNow } from "../load";
import { People } from "./people";

// Attendees (EventAttendees.dc.html): search, the counts, Export CSV and the table, from the door's guest read (one
// read, at most 500 by name). Admins only.
export default function Attendees({ params }: PageProps<"/[host]/events/[id]/attendees">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/attendees">, "params">) {
  const { host, id } = await params;
  const r = await eventOf(host, id);
  if (!r) notFound();
  if (!r.ok) return null; // the layout says so
  const { got, now } = await withNow(call<DoorGuests>("GET", `/hosts/${host}/events/${id}/guests`));
  if (!got.ok)
    return (
      <p role="alert" className={`${ui.secondary} ${styles.under}`}>
        This didn&apos;t load. Reload to try again.
      </p>
    );
  return <People host={host} id={id} data={got.data} now={now} />;
}
