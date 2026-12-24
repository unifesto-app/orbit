import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PAGE_ROLES } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import styles from "../event.module.css";
import { eventOf, gate, guestsOf, withNow } from "../load";
import { People } from "./people";

// Attendees (EventAttendees.dc.html): search, the counts, Export CSV and the table, from the door's guest read (one
// read, at most 500 by name). Its host's Admins and its lead.
export default function Attendees({ params }: PageProps<"/[host]/events/[id]/attendees">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/attendees">, "params">) {
  const { host, id } = await params;
  if (!(await gate(host, id, PAGE_ROLES.attendees))) return null; // the layout says so
  const r = await eventOf(host, id);
  if (!r) notFound();
  if (!r.ok) return null; // the layout says so
  const { got, now } = await withNow(guestsOf(host, id));
  if (!got.ok)
    return (
      <p role="alert" className={`${ui.secondary} ${styles.under}`}>
        This didn&apos;t load. Reload to try again.
      </p>
    );
  return <People host={host} id={id} data={got.data} now={now} />;
}
