import type { EventStats, HostEvents, HostMoney, PlaceCard, TeamAct, TeamCoupon, TicketType } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../../../api";
import { eventAdmin, eventSeats } from "../../../../../../nav";
import { PAGE_ROLES } from "../../../../../../event";
import ui from "../../../../../ui.module.css";
import home from "../../../home.module.css";
import t from "../../../today.module.css";
import ev from "../event.module.css";
import { eventOf, gate, withNow } from "../load";
import styles from "./edit.module.css";
import { EditForm } from "./form";

// Edit (WEB19, docs/context/web19-console-edit.md; EditEvent.dc.html): an event host's Admins, the event under its own
// host, and (WEB21 part B) its lead, limited (EditForm `lead`): no venue ask, fee plan, Cancel or Publish. The event
// first (the gate), then the rest at once; an Admin's draft also reads its `missing` and the Orbit venues, and an Admin's
// series date (WEB26) its series' other dates. A lead reads no money, host events or places. A read that fails costs its
// own part.
export default function Edit({ params }: PageProps<"/[host]/events/[id]/edit">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

const WORD = { draft: "Draft", published: "Published", cancelled: "Cancelled" } as const;

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]/edit">, "params">) {
  const { host, id } = await params;
  const role = await gate(host, id, PAGE_ROLES.edit);
  const m = await me();
  const team = m.ok ? m.data.teams.find((x) => x.hostId === host) : undefined;
  const lead = role === "lead";
  if (m.ok && !(lead || (team && eventAdmin(team)))) notFound();
  const r = await eventOf(host, id);
  if (!r) notFound();
  const back = (
    <Link
      href={lead ? `/${host}/events/${id}` : `/${host}/events`}
      aria-label={lead ? "Back to the event" : "Back to Events"}
      className={`${home.btn} ${t.round}`}
    >
      <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
  if (!r.ok || !m.ok)
    return (
      <div className={styles.top}>
        <header className={ev.header}>
          {back}
          <h1 className={ui.h1}>Edit event</h1>
        </header>
        <p role="alert" className={ui.secondary}>
          This didn&apos;t load. Reload to try again.
        </p>
      </div>
    );
  const e = r.data;
  const draft = e.status === "draft";
  const {
    got: [tickets, acts, stats, money, events, places, coupons],
    now,
  } = await withNow(
    Promise.all([
      call<TicketType[]>("GET", `/events/${id}/tickets`),
      call<TeamAct[]>("GET", `/events/${id}/acts`),
      call<EventStats>("GET", `/events/${id}/stats`),
      lead ? null : call<HostMoney>("GET", `/hosts/${host}/money`),
      (draft || e.series) && !lead ? call<HostEvents>("GET", `/hosts/${host}/events`) : null,
      draft && !lead ? call<{ places: PlaceCard[] }>("GET", "/public/places") : null,
      e.coupons ? call<TeamCoupon[]>("GET", `/events/${id}/coupons`) : null,
    ]),
  );

  return (
    <div className={styles.top}>
      <header className={ev.header}>
        {back}
        <h1 className={`${ui.h1} ${ev.title}`}>{e.title}</h1>
        <span className={ev.status}>
          <span aria-hidden="true" className={styles.dot} data-s={e.status} />
          <span>{WORD[e.status]}</span>
        </span>
      </header>
      <EditForm
        host={host}
        hostName={team!.name}
        e={e}
        tickets={tickets.ok ? tickets.data : null}
        acts={acts.ok ? acts.data : null}
        coupons={coupons?.ok ? coupons.data : null}
        stats={stats.ok ? stats.data : null}
        lead={lead}
        oneSeat={lead && eventSeats(team!).filter((s) => s.role === "lead").length < 2}
        fees={money?.ok ? { plan: money.data.plan, feeIncluded: money.data.feeIncluded } : null}
        money={money?.ok ? money.data.events.find((x) => x.eventId === id) : undefined}
        missing={events?.ok ? (events.data.drafts.find((x) => x.id === id)?.missing ?? null) : null}
        seriesRows={e.series && events?.ok ? [...events.data.upcoming, ...events.data.past].filter((x) => x.series?.id === e.series!.id) : null}
        places={places?.ok ? places.data.places : []}
        now={now}
      />
    </div>
  );
}
