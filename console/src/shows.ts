// The shows a host is on, other hosts' events with it as an act (EVENT25; docs/context/event25-performers-plan.md, board
// ConsoleShows, approved 30 Dec 2026), from GET /hosts/:id/shows: Events' fourth tab, shaped on the server.
import type { HostShow, HostShows } from "@orbit/contract";
import type { EventsView, Tab } from "./events.ts";
import { isUuid, tonightWhen } from "./home.ts";
import type { Result } from "./session.ts";

// `href`: the event's page, null when it can't be opened. `status`: why there's no Leave, in the pill's place. `later`:
// how many later dates of its series can be left with it.
export type ShowRow = { id: string; title: string; sub: string; href: string | null; when: string; host: string; status: string; can: boolean; later: number };
// The upcoming ones, then the past; `upcoming`: how many are coming, the tab's count and what shows before Show older.
export type ShowsView = { rows: ShowRow[]; upcoming: number };

function statusOf(s: HostShow, now: number) {
  if (s.status === "cancelled") return "Cancelled";
  if (Date.parse(s.endsAt) <= now) return "Ended";
  return Date.parse(s.startsAt) <= now ? "On now" : "";
}

// An API without the route answers 404: no shows, never Page not found.
export const orNone = (r: Result<HostShows>): Result<HostShows> => (!r.ok && r.status === 404 ? { ok: true, data: { upcoming: [], past: [] } } : r);

// null: on none, so there's no tab.
export function showsView(s: HostShows, now: number): ShowsView | null {
  const all = [...s.upcoming, ...s.past];
  if (!all.length) return null;
  const rows = all.map((x) => {
    const status = statusOf(x, now);
    return {
      id: x.eventId, title: x.title, sub: x.venue ?? (x.online ? "Online" : (x.area ?? x.city ?? "")), href: x.slug && `https://heyorbit.in/event/${x.slug}`,
      when: tonightWhen(x.startsAt, now), host: x.host.name, status, can: x.canLeave && !status, later: x.later,
    };
  });
  return { rows, upcoming: s.upcoming.length };
}

// What the show's host hears, said before the buttons that leave.
export const toldLine = (host: string) => `${host} is told, and can’t add you again.`;
// The buttons: this date, and with later dates of its series, all of them.
export const leaveWords = (later: number) => (later > 0 ? { one: "Leave this date", rest: `Leave this and ${later} later` } : { one: "Leave", rest: null });

export type AnyTab = Tab | "shows";
export type MaybeShows = ShowsView | "failed" | null; // null: on none
// The tab that's open. Until one is picked: Upcoming, or the shows it's on for a host with nothing of its own. The shows'
// own tab goes with the last of them.
export function tabOf(picked: AnyTab | null, view: EventsView, shows: MaybeShows): AnyTab {
  const on = !!shows && shows !== "failed";
  if (picked && (picked !== "shows" || on)) return picked;
  const own = Object.values(view.rows).some((r) => r.length > 0);
  return !picked && on && !own ? "shows" : "upcoming";
}

// ---------- Leave's Server Action (a public endpoint) ----------
export const LEAVE_FAIL = "Couldn’t leave. Try again.";
// DELETE's path, `rest` only when it's true; null when an id isn't one.
export const leavePath = (host: unknown, id: unknown, rest: unknown) =>
  isUuid(host) && isUuid(id) ? `/hosts/${host}/shows/${id}${rest === true ? "?rest=1" : ""}` : null;
// 404: it's off already, which is left.
export const leaveSaid = (r: Result<unknown>): { ok: true } | { ok: false; message: string; error: string } =>
  r.ok || r.status === 404 ? { ok: true } : { ok: false, message: r.error.message, error: r.error.error };
