import { VENUE_GONE, type VenueDay as Day, VenueDay } from "@orbit/contract";
import { notFound } from "next/navigation";
import { call } from "../../../api";
import ui from "../../ui.module.css";
import { Counter } from "./counter";

// A venue's Today (WEB25; VenueToday.dc.html, DeskToday.dc.html): the day's read, then the counter. `now` is the
// server's clock at the read; the browser keeps none of its own. A venue not set up yet says so (both seats); any other
// 404 is Page not found.
export const SETUP_FIRST = "Set up this venue in Orbit Play Partner first: its place, desk phone and hours.";
export const NOT_SET_UP = "This venue isn't set up yet.";

export const TodayTitle = () => (
  <header className={ui.pageHeader}>
    <h1 className={ui.h1}>Today</h1>
  </header>
);

async function load(host: string) {
  return { r: await call<Day>("GET", `/venues/${encodeURIComponent(host)}/day`), now: Date.now() };
}

export async function Today({ host, admin }: { host: string; admin: boolean }) {
  const { r, now } = await load(host);
  if (!r.ok && r.status === 404) {
    if (r.error.error !== VENUE_GONE.noVenue) notFound();
    return (
      <>
        <TodayTitle />
        <p className={ui.secondary}>{admin ? SETUP_FIRST : NOT_SET_UP}</p>
      </>
    );
  }
  const day = r.ok ? VenueDay.safeParse(r.data) : null;
  if (!day?.success)
    return (
      <>
        <TodayTitle />
        <p role="alert" className={ui.secondary}>
          This didn&apos;t load. Reload to try again.
        </p>
      </>
    );
  return <Counter host={host} admin={admin} day={day.data} now={now} />;
}
