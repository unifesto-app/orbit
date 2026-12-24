import type { EventTeam } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../../../api";
import { eventAdmin } from "../../../../../../nav";
import { eventAdmins, eventRows, eventShut, type HostTeam, hostNames } from "../../../../../../team";
import { PAGE_ROLES } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import home from "../../../home.module.css";
import { Add, People, Says, SaysLine } from "../../../team/people";
import teamStyles from "../../../team/team.module.css";
import styles from "../event.module.css";
import { eventOf, gate, withNow } from "../load";

// An event's Team tab (WEB21; EventTeam.dc.html): who's on this event, Add Crew and Add Event lead, and the host's
// Admins, for an event host's Admins. Its lead (part B) reads the event's team alone (the host's is a 404 to them):
// Remove and Withdraw on Crew, Add Crew, and one line for the Admins. Anyone else finds Page not found.
export default function EventTeamTab({ params }: PageProps<"/[host]/events/[id]/team">) {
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

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/team">, "params">) {
  const { host, id } = await params;
  const role = await gate(host, id, PAGE_ROLES.team);
  if (!role) return null; // the layout says so
  const [r, m] = await Promise.all([eventOf(host, id), me()]);
  const team = m.ok ? m.data.teams.find((x) => x.hostId === host) : undefined;
  const lead = role === "lead";
  if (!r || !team || !(lead || eventAdmin(team))) notFound();
  if (!r.ok) return null; // the layout says so
  if (!m.ok) return <Failed />;
  const uid = m.data.id;
  const {
    got: [on, admins],
    now,
  } = await withNow(Promise.all([call<EventTeam>("GET", `/events/${id}/team`), lead ? null : call<HostTeam>("GET", `/hosts/${host}/team`)]));
  if (!on.ok && on.status === 404) notFound();
  const shut = eventShut(r.data, now);
  const cancelled = r.data.status === "cancelled";
  const names = admins?.ok ? hostNames(admins.data) : new Map<string, string | null>();
  // A closed door: the API answers an empty team. Cancelled: its seats stand till then, so the rows stay, with no Add.
  const here = on.ok && (!shut || cancelled) ? eventRows(on.data, { id: uid, role: lead ? "lead" : "admin" }, now, names, cancelled) : null;

  return (
    <Says>
      <SaysLine />
      <div className={styles.cols}>
        <div className={styles.half}>
          {shut && !(here && here.rows.length) ? (
            <section className={teamStyles.section}>
              <h2 className={home.h2}>On this event</h2>
              <p className={home.dim}>{shut}</p>
            </section>
          ) : here ? (
            <div>
              <People host={host} event={id} list="event" title="On this event" rows={here.rows} empty="No team yet." />
              {shut ? (
                <p className={home.dim}>{shut}</p>
              ) : (
                <Add
                  host={host}
                  event={id}
                  pills={[{ label: "Add Crew", roles: ["crew"] }, ...(here.addLead ? [{ label: "Add Event lead", roles: ["lead" as const] }] : [])]}
                />
              )}
            </div>
          ) : (
            <section className={teamStyles.section}>
              <h2 className={home.h2}>On this event</h2>
              <Failed />
            </section>
          )}
        </div>
        <div className={styles.half}>
          {!admins ? (
            <p className={`${home.small} ${teamStyles.note}`}>Admins of {team.name} can do everything on every event.</p>
          ) : admins.ok ? (
            <div>
              <People host={host} list="admin" title={`Admins of ${team.name}`} rows={eventAdmins(admins.data, uid)} />
              <p className={`${home.small} ${teamStyles.note}`}>
                Admins can do everything on every event. Change them on <Link href={`/${host}/team`}>Team</Link>.
              </p>
            </div>
          ) : (
            <section className={teamStyles.section}>
              <h2 className={home.h2}>Admins of {team.name}</h2>
              <Failed />
            </section>
          )}
        </div>
      </div>
    </Says>
  );
}
