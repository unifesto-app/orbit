import { notFound } from "next/navigation";
import { Suspense } from "react";
import { doorState, PAGE_ROLES } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import styles from "../event.module.css";
import { eventOf, gate, guestsOf, withNow } from "../load";
import { Door } from "./door";

// Door (EventDoor.dc.html; PhoneDoor and PhoneDoorOffline at 390): its host's Admins, its lead and its Crew (Desk too, as
// the API). The guest read on open; outside check-in's hours, the lists without Let in or Undo, and why. Crew
// (CrewDoor.dc.html) can't read the event: its title from the guest read, no tabs, and no "why": a Let in too early
// shows the API's refusal on its row.
export default function DoorPage({ params }: PageProps<"/[host]/events/[id]/door">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

const Failed = () => (
  <p role="alert" className={`${ui.secondary} ${styles.under}`}>
    This didn&apos;t load. Reload to try again.
  </p>
);

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/door">, "params">) {
  const { host, id } = await params;
  const role = await gate(host, id, PAGE_ROLES.door);
  if (!role) return null; // the layout says so
  if (role === "crew") {
    const { got, now } = await withNow(guestsOf(host, id));
    if (!got.ok && got.status === 404) notFound();
    return (
      <>
        <h1 className={ui.h1}>{(got.ok && got.data.title) || "Door"}</h1>
        {got.ok ? <Door host={host} id={id} data={got.data} shut={null} now={now} /> : <Failed />}
      </>
    );
  }
  const r = await eventOf(host, id);
  if (!r) notFound();
  if (!r.ok) return null; // the layout says so
  const { got, now } = await withNow(guestsOf(host, id));
  if (!got.ok) return <Failed />;
  return <Door host={host} id={id} data={got.data} shut={doorState(r.data, now)} now={now} />;
}
