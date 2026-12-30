// The Console's nav and host switcher: built pages only, as in Galaxy (owner, 19 Nov 2026: "remove all the page not
// founds from galaxy"). Team (WEB21) is any Admin's. An Event lead or Crew (WEB21 part B) gets one item per seat, titled.
import type { Team } from "@orbit/contract";

// `exact`: a host's Home or Today are current only at their own address, not on the pages under them.
export type NavItem = { label: string; href: string; exact?: true };

// One seat per host, the biggest: Admin (owner too), Desk at a venue, Event lead or Crew on some of its events.
export type Seat = "admin" | "desk" | "lead" | "crew";

export const seatOf = (t: Team): Seat =>
  t.owner || t.admin ? "admin" : t.desk ? "desk" : Object.values(t.eventRoles).includes("lead") ? "lead" : "crew";

const isVenue = (t: Team) => t.kind === "venue";

// The switcher's grey line under the host's name.
export const roleLine = (t: Team) => {
  const seat = seatOf(t);
  if (seat === "lead") return "Event lead";
  if (seat === "crew") return "Crew";
  return `${isVenue(t) ? "Venue" : "Event host"} · ${seat === "admin" ? "Admin" : "Desk"}`;
};

// The host the Console opens on: the first Admin seat, else the first Desk seat, else the first, in /me's order.
export const defaultHost = (teams: Team[]) =>
  teams.find((t) => seatOf(t) === "admin") ?? teams.find((t) => seatOf(t) === "desk") ?? teams[0] ?? null;

// A venue Admin's or a Desk's first page is Today; everyone else's is Home.
export const homeLabel = (t: Team) => {
  const seat = seatOf(t);
  return seat === "desk" || (isVenue(t) && seat === "admin") ? "Today" : "Home";
};

// Today's seats: a Desk, or a venue's Admin (WEB25).
export const venueSeat = (t: Team) => homeLabel(t) === "Today";
// A venue's Admin: Venue is theirs (WEB25).
export const venueAdmin = (t: Team) => seatOf(t) === "admin" && isVenue(t);

// An event host's Admin: Home, Events and Money are theirs (WEB15, WEB16, WEB20).
export const eventAdmin = (t: Team) => seatOf(t) === "admin" && !isVenue(t);

// Any host's Admin, event host or venue, edits its Host page (WEB22) and its Team (WEB21).
export const anyAdmin = (t: Team) => seatOf(t) === "admin";

// Someone's role on one event, as the API's eventSeatOf: the host's Admin (owner too), then their seat on it, then Desk,
// which reads as Crew on any event of its venue. null: none of these, or no team.
export type EventRole = "admin" | "lead" | "crew";
export const roleOn = (t: Team | undefined, eventId: string): EventRole | null =>
  !t ? null : t.owner || t.admin ? "admin" : Object.hasOwn(t.eventRoles, eventId) ? t.eventRoles[eventId] : t.desk ? "crew" : null;

// Their event seats on a host, in /me's order (soonest first).
export type EventSeat = { id: string; role: "lead" | "crew" };
export const eventSeats = (t: Team): EventSeat[] => Object.entries(t.eventRoles).map(([id, role]) => ({ id, role }));
// A lead of no other event on the host: a series' later dates would refuse them.
export const leadsOne = (t: Team) => eventSeats(t).filter((s) => s.role === "lead").length === 1;
// A lead opens the event; Crew its door.
export const seatHref = (hostId: string, s: EventSeat) => `/${hostId}/events/${s.id}${s.role === "crew" ? "/door" : ""}`;
// An Event lead or Crew: no Admin or Desk seat on the host.
export const seatOnly = (t: Team) => {
  const seat = seatOf(t);
  return seat === "lead" || seat === "crew";
};

const inbox: NavItem = { label: "Inbox", href: "/inbox" };

// `onShows`: the venues on someone else's event: their Admin gets Events for those shows alone (EVENT25), as a venue's own
// events aren't in the Console.
// `titles`: each event's title by id, read per seat ((console)/layout.tsx); "Event" or "Door" where that read failed.
export const navFor = (t: Team | null, titles: Readonly<Record<string, string>> = {}, onShows: readonly string[] = []): NavItem[] =>
  t && seatOnly(t)
    ? [...eventSeats(t).map((s) => ({ label: titles[s.id] || (s.role === "lead" ? "Event" : "Door"), href: seatHref(t.hostId, s) })), inbox]
    : [
        t ? { label: homeLabel(t), href: `/${t.hostId}`, exact: true } : { label: "Home", href: "/start" },
        ...(t && eventAdmin(t)
          ? [
              { label: "Events", href: `/${t.hostId}/events` },
              { label: "Money", href: `/${t.hostId}/money` },
            ]
          : []),
        ...(t && venueAdmin(t) ? [{ label: "Venue", href: `/${t.hostId}/venue` }] : []),
        ...(t && venueAdmin(t) && onShows.includes(t.hostId) ? [{ label: "Events", href: `/${t.hostId}/events` }] : []),
        ...(t && anyAdmin(t)
          ? [
              { label: "Team", href: `/${t.hostId}/team` },
              { label: "Host page", href: `/${t.hostId}/page-settings` },
            ]
          : []),
        inbox,
      ];

export const isActive = (item: NavItem, path: string) =>
  path === item.href || (!item.exact && path.startsWith(`${item.href}/`));

// "Sana Rao" → "SR", "Kabir" → "K": the first letters of the first and last words.
export const initials = (name: string | null | undefined) => {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const first = (w: string) => [...w][0].toUpperCase();
  return words.length === 1 ? first(words[0]) : first(words[0]) + first(words[words.length - 1]);
};
