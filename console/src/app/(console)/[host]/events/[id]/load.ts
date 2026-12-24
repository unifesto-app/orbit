import type { DoorGuests, TeamEvent } from "@orbit/contract";
import { notFound } from "next/navigation";
import { cache } from "react";
import { call, me } from "../../../../../api";
import { isUuid } from "../../../../../home";
import { type EventRole, roleOn } from "../../../../../nav";

// Who the signed-in person is on this event, once a request (WEB21 part B): admin, lead or crew (Desk reads as Crew, as
// the API's eventSeatOf); null when none of these (Page not found); undefined when /me didn't answer. Every page under
// events/[id] asks it before any read; nothing trusts the nav. The API still refuses whatever a role may not do.
export const roleOf = cache(async (host: string, id: string): Promise<EventRole | null | undefined> => {
  if (!isUuid(host) || !isUuid(id)) notFound();
  const r = await me();
  if (!r.ok) return undefined;
  return roleOn(r.data.teams.find((t) => t.hostId === host), id);
});

// The page's gate: Page not found for no seat, or a role not in `ok`; undefined when /me didn't answer.
export async function gate(host: string, id: string, ok: readonly EventRole[]) {
  const role = await roleOf(host, id);
  if (role === null || (role !== undefined && !ok.includes(role))) notFound();
  return role;
}

// The event, once a request: the layout and the tab's page share the call (WEB17). GET /events/:id answers its host's
// Admins and its lead (never Crew: their pages skip it). A 404 is null; an event under another host's id is Page not
// found. Any other failure comes back as is, for "This didn't load".
export const eventOf = cache(async (host: string, id: string) => {
  if (!isUuid(host) || !isUuid(id)) notFound();
  const r = await call<TeamEvent>("GET", `/events/${id}`);
  if (!r.ok && r.status === 404) return null;
  if (r.ok && r.data.hostId !== host) notFound();
  return r;
});

// The door's guest read, once a request: Overview's In, Attendees, the Door, and a Crew seat's title in the nav.
export const guestsOf = cache((host: string, id: string) => call<DoorGuests>("GET", `/hosts/${host}/events/${id}/guests`));

// Reads, and the moment they came back (as Home's load): what's shown goes by it.
export async function withNow<T>(reads: Promise<T>) {
  const got = await reads;
  return { got, now: Date.now() };
}
