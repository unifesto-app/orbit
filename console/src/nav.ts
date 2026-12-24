// The Console's nav and host switcher: built pages only, as in Galaxy (owner, 19 Nov 2026: "remove all the page not
// founds from galaxy"). Team (WEB21) is any Admin's.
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

const inbox: NavItem = { label: "Inbox", href: "/inbox" };

export const navFor = (t: Team | null): NavItem[] => [
  t ? { label: homeLabel(t), href: `/${t.hostId}`, exact: true } : { label: "Home", href: "/start" },
  ...(t && eventAdmin(t)
    ? [
        { label: "Events", href: `/${t.hostId}/events` },
        { label: "Money", href: `/${t.hostId}/money` },
      ]
    : []),
  ...(t && venueAdmin(t) ? [{ label: "Venue", href: `/${t.hostId}/venue` }] : []),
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
