import type { TeamEvent } from "@orbit/contract";
import { notFound } from "next/navigation";
import { cache } from "react";
import { call } from "../../../../../api";
import { isUuid } from "../../../../../home";

// The event, once a request: the layout and the tab's page share the call (WEB17). GET /events/:id answers its host's
// Admins and, since API1, the event's lead, so it is the gate: a 404 is neither (null); an event under another host's id
// is Page not found. Who may edit it is the caller's (eventAdmin on me()).
// Any other failure comes back as is, for "This didn't load".
export const eventOf = cache(async (host: string, id: string) => {
  if (!isUuid(host) || !isUuid(id)) notFound();
  const r = await call<TeamEvent>("GET", `/events/${id}`);
  if (!r.ok && r.status === 404) return null;
  if (r.ok && r.data.hostId !== host) notFound();
  return r;
});

// Reads, and the moment they came back (as Home's load): what's shown goes by it.
export async function withNow<T>(reads: Promise<T>) {
  const got = await reads;
  return { got, now: Date.now() };
}
