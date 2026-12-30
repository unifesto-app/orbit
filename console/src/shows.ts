// The shows a host is on, other hosts' events with it as an act (EVENT25; docs/context/event25-performers-plan.md, board
// ConsoleShows, approved 30 Dec 2026), from GET /hosts/:id/shows: Events' fourth tab, shaped on the server.
import type { HostShow, HostShows } from "@orbit/contract";
import { tonightWhen } from "./home.ts";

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
