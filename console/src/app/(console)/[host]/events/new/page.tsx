import type { HostEvents } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../../api";
import { copyWhen } from "../../../../../edit";
import { eventAdmin } from "../../../../../nav";
import ui from "../../../../ui.module.css";
import home from "../../home.module.css";
import t from "../../today.module.css";
import ev from "../[id]/event.module.css";
import styles from "../[id]/edit/edit.module.css";
import { withNow } from "../[id]/load";
import { CopyRows, NewForm } from "./form";

// New event (WEB19; NewEvent.dc.html): one field makes a draft, then its Edit. Or copy one of the host's latest three,
// which comes without a date (plan call 4). An event host's Admins only.
export default function NewEvent({ params }: PageProps<"/[host]/events/new">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Body params={params} />
      </Suspense>
    </div>
  );
}

async function Body({ params }: Pick<PageProps<"/[host]/events/new">, "params">) {
  const { host } = await params;
  const m = await me();
  const team = m.ok ? m.data.teams.find((x) => x.hostId === host) : undefined;
  if (m.ok && !(team && eventAdmin(team))) notFound();
  // The copy list is extra: when it doesn't load, it's left out.
  const { got: r, now } = await withNow(m.ok ? call<HostEvents>("GET", `/hosts/${host}/events`) : Promise.resolve(null));
  const at = (s: string | null) => (s ? Date.parse(s) : 0);
  const latest = r?.ok
    ? [...r.data.upcoming, ...r.data.past]
        .sort((a, b) => at(b.startsAt) - at(a.startsAt))
        .slice(0, 3)
        .map((e) => ({ id: e.id, title: e.title, when: copyWhen(e.startsAt, now) }))
    : [];
  return (
    <div className={`${styles.top} ${styles.narrow}`}>
      <header className={ev.header}>
        <Link href={`/${host}/events`} aria-label="Back to Events" className={`${home.btn} ${t.round}`}>
          <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <h1 className={ui.h1}>New event</h1>
      </header>
      <NewForm host={host} />
      {latest.length > 0 && <CopyRows host={host} rows={latest} />}
    </div>
  );
}
