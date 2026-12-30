import { redirect } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../../api";
import { anyAdmin, eventAdmin, eventSeats, homeLabel, seatHref, seatOf, seatOnly, venueSeat } from "../../../nav";
import { dayParam } from "../../../week";
import ui from "../../ui.module.css";
import { Home, HomeLoading } from "./home";
import { OwnerWaits } from "./owner-waits";
import { Today, TodayTitle } from "./today";
import { Week, WeekTitle } from "./week";

// A host's first page. An event host's Admin gets Home (WEB15); a venue's Admin and its Desk get Today (WEB25), or
// its Week with ?view=week&from=, or another day with ?day= (WEB47; a day that isn't one is left out); an Event
// lead or Crew (WEB21 part B) goes to their first seat, the soonest (no picker: each seat is in the nav). Home's skeleton
// is here, not in a loading.tsx, so the event pages under [host] don't take it. A change of the host's owner that waits on
// its reader comes first, for any Admin: the email about it links here (EVENT27).
export default function HostHome({ params, searchParams }: PageProps<"/[host]">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Waits params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <Page params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Waits({ params }: Pick<PageProps<"/[host]">, "params">) {
  const [{ host }, r] = await Promise.all([params, me()]);
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  return team && anyAdmin(team) ? <OwnerWaits host={host} /> : null;
}

async function Page({ params, searchParams }: PageProps<"/[host]">) {
  const [{ host }, sp, r] = await Promise.all([params, searchParams, me()]);
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  const first = team && seatOnly(team) ? eventSeats(team)[0] : undefined;
  if (first) redirect(seatHref(host, first));
  if (team && venueSeat(team)) {
    const admin = seatOf(team) === "admin";
    return sp.view === "week" ? (
      <Suspense key="week" fallback={<WeekTitle />}>
        <Week host={host} admin={admin} from={dayParam(sp.from)} />
      </Suspense>
    ) : (
      <Suspense key="day" fallback={<TodayTitle />}>
        <Today host={host} admin={admin} day={dayParam(sp.day)} />
      </Suspense>
    );
  }
  return (
    <>
      <header className={ui.pageHeader}>
        <h1 className={ui.h1}>{team ? homeLabel(team) : "Home"}</h1>
      </header>
      {team && eventAdmin(team) && (
        <Suspense fallback={<HomeLoading host={host} />}>
          <Home host={host} />
        </Suspense>
      )}
    </>
  );
}
