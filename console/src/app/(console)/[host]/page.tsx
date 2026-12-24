import { redirect } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../../api";
import { eventAdmin, eventSeats, homeLabel, seatHref, seatOf, seatOnly, venueSeat } from "../../../nav";
import ui from "../../ui.module.css";
import { Home, HomeLoading } from "./home";
import { Today, TodayTitle } from "./today";

// A host's first page. An event host's Admin gets Home (WEB15); a venue's Admin and its Desk get Today (WEB25); an Event
// lead or Crew (WEB21 part B) goes to their first seat, the soonest (no picker: each seat is in the nav). Home's skeleton
// is here, not in a loading.tsx, so the event pages under [host] don't take it.
export default function HostHome({ params }: PageProps<"/[host]">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Page params={params} />
      </Suspense>
    </div>
  );
}

async function Page({ params }: Pick<PageProps<"/[host]">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  const first = team && seatOnly(team) ? eventSeats(team)[0] : undefined;
  if (first) redirect(seatHref(host, first));
  if (team && venueSeat(team))
    return (
      <Suspense fallback={<TodayTitle />}>
        <Today host={host} admin={seatOf(team) === "admin"} />
      </Suspense>
    );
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
