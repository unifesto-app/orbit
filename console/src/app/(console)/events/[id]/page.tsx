import type { TeamEvent } from "@orbit/contract";
import { notFound, redirect } from "next/navigation";
import ui from "../../../ui.module.css";
import { Suspense } from "react";
import { call, me } from "../../../../api";
import { isUuid } from "../../../../home";

// The old address of an event (notifications PR 10), kept so links in the wild still land (WEB17): an Admin or its lead
// goes to the event's page under its host; its Crew to its Door (WEB21 part B); a Desk to Messages under their first
// Desk host, where the announcements read decides (the host can't be learnt without an Admin seat). Anyone else finds
// Page not found; a read that failed says so. Read at request time (cacheComponents), so it resolves inside Suspense.
export default function OldEventPage({ params }: PageProps<"/events/[id]">) {
  return (
    <Suspense fallback={null}>
      <Go params={params} />
    </Suspense>
  );
}

async function Go({ params }: Pick<PageProps<"/events/[id]">, "params">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const e = await call<TeamEvent>("GET", `/events/${id}`);
  if (e.ok) redirect(`/${e.data.hostId}/events/${id}`);
  if (e.status !== 404)
    return (
      <div className={ui.page}>
        <p role="alert" className={ui.secondary}>
          This didn&apos;t load. Reload to try again.
        </p>
      </div>
    );
  const r = await me();
  const crew = r.ok ? r.data.teams.find((t) => t.eventRoles[id] === "crew") : undefined;
  if (crew) redirect(`/${crew.hostId}/events/${id}/door`);
  const team = r.ok ? r.data.teams.find((t) => t.desk && !t.owner && !t.admin) : undefined;
  if (team) redirect(`/${team.hostId}/events/${id}/messages`);
  return notFound();
}
