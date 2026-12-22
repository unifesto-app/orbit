import { Suspense } from "react";
import { me } from "../../../api";
import { homeLabel, seatOf } from "../../../nav";
import ui from "../../ui.module.css";
import { Home, HomeLoading } from "./home";

// A host's first page. An event host's Admin gets Home (WEB15); everyone else the header alone for now: a venue Admin's
// or a Desk's Today (B48), an Event lead's or Crew's pages later. Home's skeleton is here, not in a loading.tsx, so the
// event pages under [host] don't take it.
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
  return (
    <>
      <header className={ui.pageHeader}>
        <h1 className={ui.h1}>{team ? homeLabel(team) : "Home"}</h1>
      </header>
      {team && team.kind !== "venue" && seatOf(team) === "admin" && (
        <Suspense fallback={<HomeLoading />}>
          <Home host={host} />
        </Suspense>
      )}
    </>
  );
}
