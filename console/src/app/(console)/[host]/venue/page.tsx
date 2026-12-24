import { type HostPage, VENUE_GONE, type VenueEventAsk, VenueSettings } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../api";
import { viewable } from "../../../../hostpage";
import { venueAdmin } from "../../../../nav";
import ui from "../../../ui.module.css";
import home from "../home.module.css";
import t from "../today.module.css";
import { SETUP_FIRST } from "../today";
import { Asks } from "./asks";
import { Kinds } from "./kinds";
import { Hours, Rules } from "./settings";
import styles from "./venue.module.css";

// A venue's setup (WEB25, docs/context/web25-console-venue.md; VenueSetup.dc.html): what it rents out, its hours, its
// rules and the events asking to be held there. A venue's Admins only; anyone else finds Page not found.
export default function VenuePage({ params }: PageProps<"/[host]/venue">) {
  return (
    <div className={ui.page}>
      <div className={styles.body}>
        <Suspense fallback={null}>
          <Gate params={params} />
        </Suspense>
      </div>
    </div>
  );
}

const Title = ({ link }: { link?: string | null }) => (
  <header className={styles.header}>
    <h1 tabIndex={-1} className={ui.h1}>
      Venue
    </h1>
    {link && (
      <a href={link} target="_blank" rel="noopener noreferrer" className={`${home.btn} ${t.go}`}>
        Venue page
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    )}
  </header>
);
const Failed = () => (
  <>
    <Title />
    <p role="alert" className={ui.secondary}>
      This didn&apos;t load. Reload to try again.
    </p>
  </>
);

// When /me didn't answer the page says so, never falls through.
async function Gate({ params }: Pick<PageProps<"/[host]/venue">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((x) => x.hostId === host) : undefined;
  if (r.ok && !(team && venueAdmin(team))) notFound();
  if (!team) return <Failed />;
  return (
    <Suspense fallback={<Title />}>
      <Body host={host} />
    </Suspense>
  );
}

// The reads at once. A venue not set up yet says so; any other 404 is Page not found. The asks or the host failing
// cost their own part alone.
async function Body({ host }: { host: string }) {
  const at = `/venues/${encodeURIComponent(host)}`;
  const [v, asks, page] = await Promise.all([
    call<VenueSettings>("GET", at),
    call<VenueEventAsk[]>("GET", `${at}/events`),
    call<HostPage>("GET", `/hosts/${encodeURIComponent(host)}`),
  ]);
  if (!v.ok && v.status === 404) {
    if (v.error.error !== VENUE_GONE.noVenue) notFound();
    return (
      <>
        <Title />
        <p className={ui.secondary}>{SETUP_FIRST}</p>
      </>
    );
  }
  const venue = v.ok ? VenueSettings.safeParse(v.data) : null;
  if (!venue?.success) return <Failed />;
  const s = venue.data;
  const link = page.ok && viewable(page.data) ? `https://heyorbit.in/h/${page.data.slug}` : null;

  return (
    <>
      <Title link={link} />
      <Kinds host={host} stations={s.stations} week={s.week} />
      <Hours host={host} week={s.week} />
      <Rules host={host} cutoffMinutes={s.cutoffMinutes} logsWalkIns={s.logsWalkIns} />
      {!asks.ok ? (
        <section className={styles.section}>
          <h2 className={home.h2}>At your venue</h2>
          <p role="alert" className={ui.secondary}>
            This didn&apos;t load. Reload to try again.
          </p>
        </section>
      ) : (
        <Asks host={host} asks={asks.data} />
      )}
    </>
  );
}
