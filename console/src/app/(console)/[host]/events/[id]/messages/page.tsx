import type { EventAnnouncements } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../../api";
import { announceOff, sentLine } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import { Figs } from "../../../figs";
import home from "../../../home.module.css";
import styles from "../event.module.css";
import { eventOf, withNow } from "../load";
import { Announce, AutoSwitches } from "./forms";

// Messages (Event.dc.html, tab messages): Announce, the messages sent on their own, and Sent. With no Admin seat, the
// announcements read decides: a host-level seat (Desk, Crew on the host) reads Sent alone; a 404 is Page not found.
// Event seats (Event lead, Crew on one event) get that 404 until API1. ponytail: the event's host isn't checked for a
// non-Admin (public reads go by slug, not id); the API's read is the gate.
export default function Messages({ params }: PageProps<"/[host]/events/[id]/messages">) {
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

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/messages">, "params">) {
  const { host, id } = await params;
  const r = await eventOf(host, id);
  if (r && !r.ok) return null; // the layout says so
  const { got, now } = await withNow(call<EventAnnouncements>("GET", `/events/${id}/announcements`));
  if (!got.ok && got.status === 404) notFound();
  const sent = got.ok ? <Sent items={got.data.items} now={now} /> : <SentFailed />;
  if (!r) {
    return (
      <>
        <h1 className={ui.h1}>Messages</h1>
        <div className={styles.cols}>{sent}</div>
      </>
    );
  }
  const e = r.data;
  const off = announceOff(e, now);
  return (
    <div className={styles.cols}>
      <div className={styles.half}>
        <section className={styles.section}>
          <h2 className={home.h2}>Announce</h2>
          {!got.ok ? (
            <Failed />
          ) : off ? (
            <p className={home.dim}>{off}</p>
          ) : (
            <Announce host={host} id={id} left={got.data.left} holders={got.data.holders} notIn={got.data.notIn} />
          )}
        </section>
        {got.ok && <AutoSwitches host={host} id={id} now={got.data.autoMessages} />}
      </div>
      {sent}
    </div>
  );
}

function SentFailed() {
  return (
    <section className={`${styles.section} ${styles.half}`}>
      <h2 className={home.h2}>Sent</h2>
      <Failed />
    </section>
  );
}

function Sent({ items, now }: { items: EventAnnouncements["items"]; now: number }) {
  return (
    <section className={`${styles.section} ${styles.half}`}>
      <h2 id="event-sent" tabIndex={-1} className={home.h2}>
        Sent <span className={`num ${home.count}`}>{items.length}</span>
      </h2>
      {items.length === 0 && <p className={home.dim}>Nothing sent yet.</p>}
      {items.map((a) => (
        <div key={a.id} className={styles.sent}>
          <span className={styles.sentText}>{a.text}</span>
          <span className={home.small}>
            <Figs text={sentLine(a, now)} />
          </span>
        </div>
      ))}
    </section>
  );
}
