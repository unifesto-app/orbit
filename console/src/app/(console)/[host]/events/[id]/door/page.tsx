import type { DoorGuests } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../../api";
import { doorState } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import styles from "../event.module.css";
import { eventOf, withNow } from "../load";
import { Door } from "./door";

// Door (EventDoor.dc.html; PhoneDoor and PhoneDoorOffline at 390): Admins only until API1 (WEB18 plan, call 6). The
// guest read on open; outside check-in's hours, the lists without Let in or Undo, and why.
export default function DoorPage({ params }: PageProps<"/[host]/events/[id]/door">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/door">, "params">) {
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
  return <Door host={host} id={id} data={got.data} shut={doorState(r.data, now)} now={now} />;
}
