import type { TeamEvent } from "@orbit/contract";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { call, me } from "../../../../api";
import { isUuid } from "../../../../home";

// The old address of an event (notifications PR 10), kept so links in the wild still land (WEB17): an Admin goes to
// the event's page under its host; an Event lead or Crew, whose /me seat names the event, to its Messages (Sent).
// Anyone else finds Page not found. Read at request time (cacheComponents), so it resolves inside Suspense.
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
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => id in t.eventRoles) : undefined;
  if (team) redirect(`/${team.hostId}/events/${id}/messages`);
  return notFound();
}
