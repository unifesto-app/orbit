import Link from "next/link";
import { Suspense } from "react";
import { me } from "../../../../../api";
import { statusWord, TABS, tabHref } from "../../../../../event";
import { eventAdmin } from "../../../../../nav";
import ui from "../../../../ui.module.css";
import home from "../../home.module.css";
import t from "../../today.module.css";
import styles from "./event.module.css";
import { Figs } from "../../figs";
import { NotOnEdit } from "./chrome";
import { eventOf, withNow } from "./load";
import { Tabs } from "./tabs";

// An event's page (WEB17, docs/context/web17-console-event.md; Event.dc.html): Back, the title, its status word and
// Event page and Edit event (WEB19), then the tabs; each tab is its own route under this. Without an Admin seat (a
// host-level seat reading Sent), the tab's page alone. Edit (WEB19) draws its own header, with no tabs.
export default function EventLayout({ children, params }: LayoutProps<"/[host]/events/[id]">) {
  return (
    <div className={ui.page}>
      <div className={styles.frame}>
        <NotOnEdit>
          <Suspense fallback={null}>
            <Head params={params} />
          </Suspense>
        </NotOnEdit>
        {children}
      </div>
    </div>
  );
}

async function Head({ params }: Pick<LayoutProps<"/[host]/events/[id]">, "params">) {
  const { host, id } = await params;
  const [{ got: r, now }, m] = await Promise.all([withNow(eventOf(host, id)), me()]);
  if (!r) return null;
  const back = (
    <Link href={`/${host}/events`} aria-label="Back to Events" className={`${home.btn} ${t.round}`}>
      <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
  if (!r.ok)
    return (
      <>
        <header className={styles.header}>{back}</header>
        <p role="alert" className={ui.secondary}>
          This didn&apos;t load. Reload to try again.
        </p>
      </>
    );
  const e = r.data;
  // Edit is its host's Admins' (an Event lead reads the event too since API1, but doesn't edit it here).
  const team = m.ok ? m.data.teams.find((x) => x.hostId === host) : undefined;
  const admin = !!team && eventAdmin(team);
  const word = statusWord(e, now);
  return (
    <>
      <header className={styles.header}>
        {back}
        <h1 className={`${ui.h1} ${styles.title}`}>{e.title}</h1>
        {word && (
          <span className={styles.status}>
            {word === "On now" && <span aria-hidden="true" className={styles.dot} />}
            <span>
              <Figs text={word} />
            </span>
          </span>
        )}
        {e.status === "published" && (
          <a href={`https://heyorbit.in/event/${e.slug}`} target="_blank" rel="noopener noreferrer" className={`${home.btn} ${t.go}`}>
            Event page
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        )}
        {e.status !== "cancelled" && admin && (
          <Link href={`/${host}/events/${id}/edit`} className={`${home.btn} ${home.glass} ${t.go}`}>
            Edit event
          </Link>
        )}
      </header>
      <Tabs tabs={TABS.filter((x) => admin || x.slug !== "team").map((x) => ({ label: x.label, href: tabHref(host, id, x.slug) }))} />
    </>
  );
}
