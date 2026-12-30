import type { EventTeam, HostEvents, Security } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../api";
import { anyAdmin, eventAdmin } from "../../../../nav";
import { askedRows } from "../../../../owner";
import { adminRows, deskRows, eventTeams, type HostTeam, teamEvents, who } from "../../../../team";
import ui from "../../../ui.module.css";
import { withNow } from "../events/[id]/load";
import { Figs } from "../figs";
import home from "../home.module.css";
import { hostPage } from "../host-page";
import t from "../today.module.css";
import { Notice, OwnerPart, type Owning } from "./owner";
import { Add, People, Says, SaysLine } from "./people";
import styles from "./team.module.css";

// A host's Team (WEB21 part A, docs/context/web21-console-team.md and its 25 Dec amendments; Team.dc.html,
// VenueTeam.dc.html): its Admins, a venue's Desk, an event host's Event teams, and Who does what. Any Admin; anyone else
// finds Page not found. Hand over and Ask to be the owner are on the owner's row, and what waits on the reader comes first
// (EVENT27, owner.tsx); an API without `ownership`, or a failed read of the host, leaves both out.
export default function TeamPage({ params }: PageProps<"/[host]/team">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Gate params={params} />
      </Suspense>
    </div>
  );
}

const Failed = () => (
  <p role="alert" className={ui.secondary}>
    This didn&apos;t load. Reload to try again.
  </p>
);

async function Gate({ params }: Pick<PageProps<"/[host]/team">, "params">) {
  const { host } = await params;
  const m = await me();
  const team = m.ok ? m.data.teams.find((x) => x.hostId === host) : undefined;
  if (m.ok && !(team && anyAdmin(team))) notFound();
  if (!m.ok || !team) {
    return (
      <>
        <h1 className={ui.h1}>Team</h1>
        <Failed />
      </>
    );
  }
  const venue = team.kind === "venue";
  const eventHost = eventAdmin(team);
  const {
    got: [list, evs, page, sec],
    now,
  } = await withNow(
    Promise.all([call<HostTeam>("GET", `/hosts/${host}/team`), eventHost ? call<HostEvents>("GET", `/hosts/${host}/events`) : null, hostPage(host), call<Security>("GET", "/me/security")]),
  );
  const shown = evs?.ok ? teamEvents(evs.data.upcoming) : [];
  const reads = await Promise.all(shown.map((e) => call<EventTeam>("GET", `/events/${encodeURIComponent(e.id)}/team`)));
  const events = eventTeams(shown, reads);
  const uid = m.data.id;
  const h = page.ok ? page.data : null;
  const owning: Owning | null = h?.ownership
    ? {
        host, name: h.name, o: h.ownership, owner: h.owner, now, turnstile: process.env.TURNSTILE_SITE_KEY,
        ways: sec.ok ? { phone: sec.data.phone, email: sec.data.email, fresh: sec.data.fresh, heldUntil: sec.data.heldUntil } : null,
      }
    : null;
  const admins = list.ok ? list.data.members.filter((x) => x.role === "admin") : [];
  const ownerSeat = admins.find((x) => x.owner);

  return (
    <Says>
      <Add host={host} h1="Team" pills={[venue ? { label: "Add someone", roles: ["admin", "desk"] } : { label: "Add an Admin", roles: ["admin"] }]} />
      <SaysLine />
      <div className={home.body}>
        <div className={home.main}>
          {owning && <Notice {...owning} venue={venue} />}
          {list.ok ? (
            <>
              <People
                host={host}
                list="admin"
                title="Admins"
                rows={askedRows(adminRows(list.data, uid, now), list.data, owning?.o)}
                under={owning && h && ownerSeat ? { row: ownerSeat.id, part: <OwnerPart {...owning} status={h.status} others={admins.length - 1} ownerName={ownerSeat.name} /> } : undefined}
              />
              {venue && <People host={host} list="desk" title="Desk" rows={deskRows(list.data, uid, now)} empty="Nobody on the Desk yet." />}
            </>
          ) : (
            <Failed />
          )}
          {eventHost && (evs?.ok === false || events.length > 0) && (
            <section aria-labelledby="team-events" className={styles.section}>
              <h2 id="team-events" className={home.h2}>
                Event teams
              </h2>
              {!evs?.ok && <Failed />}
              {events.map((e) => {
                const href = `/${host}/events/${e.id}/team`;
                return (
                  <div key={e.id} className={styles.event}>
                    <span className={styles.text}>
                      <Link href={href} className={styles.title}>
                        <Figs text={e.title} />
                      </Link>
                      {e.when && (
                        <span className={home.small}>
                          <Figs text={e.when} />
                        </span>
                      )}
                    </span>
                    <span className={e.line === "No team yet" ? home.dim : undefined}>{e.line && <Figs text={e.line} />}</span>
                    <Link href={href} aria-label={[e.act, e.title, e.when].filter(Boolean).join(", ")} className={`${home.btn} ${t.go}`}>
                      {e.act}
                    </Link>
                  </div>
                );
              })}
            </section>
          )}
        </div>
        <aside aria-labelledby="team-who" className={styles.aside}>
          <h2 id="team-who" className={home.h2}>
            Who does what
          </h2>
          {who(team.kind).map((w) => (
            <div key={w.role} className={styles.who}>
              <span className={styles.name}>{w.role}</span>
              <span className={home.small}>{w.can}</span>
            </div>
          ))}
        </aside>
      </div>
    </Says>
  );
}
