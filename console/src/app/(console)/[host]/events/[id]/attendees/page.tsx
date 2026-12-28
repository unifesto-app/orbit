import type { EventAnswers } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../../api";
import { hasAnswers, PAGE_ROLES } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import styles from "../event.module.css";
import { eventOf, gate, guestsOf, withNow } from "../load";
import { People } from "./people";

// Attendees (EventAttendees.dc.html): search, the counts, Export CSV and the table, from the door's guest read (one
// read, at most 500 by name). Its host's Admins and its lead, as the answers' read (EVENT18): with answers to show, or
// that read failing on an event that asks, People / Answers.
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
  const {
    got: [got, a],
    now,
  } = await withNow(Promise.all([guestsOf(host, id), call<EventAnswers>("GET", `/events/${id}/answers`)]));
  if (!got.ok)
    return (
      <p role="alert" className={`${ui.secondary} ${styles.under}`}>
        This didn&apos;t load. Reload to try again.
      </p>
    );
  return <People host={host} id={id} data={got.data} now={now} answers={a.ok ? (hasAnswers(a.data) ? a.data : null) : r.data.questions?.length ? "failed" : null} />;
}
