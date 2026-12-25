import { VENUE_GONE, VenueWeek } from "@orbit/contract";
import { call } from "../../../api";
import ui from "../../ui.module.css";
import { NOT_SET_UP, SETUP_FIRST } from "./today";
import t from "./today.module.css";
import { Views } from "./views";
import { WeekGrid } from "./week-grid";

// A venue's Week (WEB47, UI pattern 27), for whoever sees Today: the read, then the grid. `from` (YYYY-MM-DD) starts it;
// without it the API sends the week it's in now. Their seat is already known here, so any 404 but "not set up" is an API
// from before the route: the week didn't load, and Day still works.
export const WeekTitle = () => (
  <header className={ui.pageHeader}>
    <h1 className={ui.h1}>Week</h1>
  </header>
);

async function load(host: string, from?: string) {
  return { r: await call<VenueWeek>("GET", `/venues/${encodeURIComponent(host)}/week${from ? `?from=${from}` : ""}`), now: Date.now() };
}

export async function Week({ host, admin, from }: { host: string; admin: boolean; from?: string }) {
  const { r, now } = await load(host, from);
  if (!r.ok && r.error.error === VENUE_GONE.noVenue)
    return (
      <>
        <WeekTitle />
        <p className={ui.secondary}>{admin ? SETUP_FIRST : NOT_SET_UP}</p>
      </>
    );
  const week = r.ok ? VenueWeek.safeParse(r.data) : null;
  if (!week?.success)
    return (
      <>
        <header className={t.header}>
          <h1 className={ui.h1}>Week</h1>
          <Views host={host} view="week" />
        </header>
        <p role="alert" className={ui.secondary}>
          The week didn&apos;t load. Reload to try again, or open Day.
        </p>
      </>
    );
  return <WeekGrid key={week.data.days[0].opening.day} host={host} admin={admin} week={week.data} now={now} />;
}
