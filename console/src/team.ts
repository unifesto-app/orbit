// Console Team (WEB21 part A, plan F42 B44; docs/context/web21-console-team.md and its 25 Dec amendments; boards
// Team.dc.html, VenueTeam.dc.html, EventTeam.dc.html): the host's Admins and Desk, its events' teams and Who does what,
// worked out here so they can be tested without a browser. The page reads; these only shape. inviteLine and teamLine are
// Event Partner's (host/src/launch/team.ts), copied: the Console doesn't import the app.
import type { EventRow, EventTeam } from "@orbit/contract";
import { showPhone } from "./account.ts";
import { istDay, when } from "./home.ts";
import { initials } from "./nav.ts";
import type { Result } from "./session";

const DAY = 86_400_000;
export const INVITE_DAYS = 14; // a waiting seat lapses 14 days after it was sent, accepted or not (rules.ts expired)

// GET /hosts/:id/team, as api/src/roles/routes.ts sends it. Desk is `crew` (a crew seat with no event).
export type HostTeam = {
  members: { id: string; userId: string | null; name: string | null; role: "admin" | "crew"; owner: boolean }[];
  invites: { id: string; contact: string; role: "admin" | "crew"; sentAt: string; accepted: boolean; acceptedBy: string | null; addedBy: string }[];
};

// "Invited 2 days ago · 12 days left", "Invited today · 14 days left". Days are India calendar days; what's left counts
// from the moment it was sent. The API never sends a lapsed one.
export function inviteLine(sentAt: string, now: number) {
  const sent = Date.parse(sentAt);
  if (Number.isNaN(sent)) return "Invited";
  const left = Math.max(1, Math.min(INVITE_DAYS, Math.ceil((sent + INVITE_DAYS * DAY - now) / DAY))); // a clock a little behind never shows 15
  const ago = Math.max(0, istDay(now) - istDay(sent));
  const said = ago === 0 ? "Invited today" : ago === 1 ? "Invited yesterday" : `Invited ${ago} days ago`;
  return `${said} · ${left === 1 ? "1 day" : `${left} days`} left`;
}

// "Rahul Verma leads · 1 Crew · 1 invited", or "No team yet".
export function teamLine(team: { lead?: string; crew: number } | undefined, invited: number) {
  const parts = [team?.lead ? `${team.lead} leads` : "", team?.crew ? `${team.crew} Crew` : "", invited ? `${invited} invited` : ""];
  return parts.filter(Boolean).join(" · ") || "No team yet";
}

// ---------- The rows ----------
// What a row's pill does: DELETE …/team/:seat (remove a seat, withdraw an invite: ?withdraw=1) or POST …/team/:seat/confirm.
export type Act = "confirm" | "remove" | "withdraw";
// `name`: the person, or the contact an invite went to; `who`: how the done line names them.
export type Row = { id: string; name: string; who: string; initials: string; invite: boolean; line: string; acts: Act[] };

type Member = { id: string; userId: string | null; name: string | null; owner?: boolean };
type Invite = { id: string; contact: string; sentAt: string; accepted: boolean; acceptedBy: string | null; addedBy: string };
const NO_NAME = "No name yet";

// An invite's row. Confirm is its adder's alone (confirmSeatRule): anyone else reads who confirms; any Admin withdraws.
function inviteRow(i: Invite, me: string, now: number, names: ReadonlyMap<string, string | null>, word = ""): Row {
  const by = i.acceptedBy?.trim() || "someone";
  const mine = i.addedBy === me;
  const adder = names.get(i.addedBy) || "the Admin who invited them";
  const line = i.accepted ? `Accepted by ${by} · ${mine ? "confirm it’s them" : `${adder} confirms`}` : inviteLine(i.sentAt, now);
  const name = showPhone(i.contact);
  return {
    id: i.id, name, who: i.acceptedBy?.trim() || name, initials: "", invite: true,
    line: word ? `${word} · ${line}` : line,
    acts: i.accepted && mine ? ["confirm", "withdraw"] : ["withdraw"],
  };
}

// You first, then the owner, then the rest; no Remove on yours (403 self) or the owner's (403 owner).
function memberRows<M extends Member>(ms: readonly M[], me: string, line: (m: M) => string): Row[] {
  const rank = (m: M) => (m.userId === me ? 0 : m.owner ? 1 : 2);
  return [...ms]
    .sort((a, b) => rank(a) - rank(b))
    .map((m) => {
      const name = m.name?.trim() || NO_NAME;
      const you = m.userId === me;
      return { id: m.id, name: you ? `${name} (you)` : name, who: name, initials: initials(m.name), invite: false, line: line(m), acts: you || m.owner ? [] : ["remove"] };
    });
}

// Each member's name by account, for who confirms an invite.
export const hostNames = (t: HostTeam) => new Map(t.members.map((m) => [m.userId ?? "", m.name?.trim() || null]));

// Admins: the members, then the invites, the API's newest first.
export const adminRows = (t: HostTeam, me: string, now: number): Row[] => [
  ...memberRows(t.members.filter((m) => m.role === "admin"), me, (m) => (m.owner ? "Owner" : "Admin")),
  ...t.invites.filter((i) => i.role === "admin").map((i) => inviteRow(i, me, now, hostNames(t))),
];

// Desk (a venue's): crew seats with no event. Desk starts on Accept, so no invite of theirs waits for a confirm.
export const deskRows = (t: HostTeam, me: string, now: number): Row[] => [
  ...memberRows(t.members.filter((m) => m.role === "crew"), me, () => "Desk"),
  ...t.invites.filter((i) => i.role === "crew").map((i) => inviteRow(i, me, now, hostNames(t))),
];

const EVENT_WORD = { lead: "Event lead", crew: "Crew" } as const;

// On this event: the lead, then Crew, then invites (a lead's first). `names`: the host's members, for who confirms another
// Admin's lead. An Admin manages every seat; Add Event lead only with no lead started or waiting (409 hasLead). Its lead
// (part B) manages Crew's alone (managesSeat): no pills on their own row, never Confirm or Add Event lead. A cancelled
// event keeps its seats till its door closes, so its rows stay, to Remove or Withdraw; the API refuses Confirm on it.
export function eventRows(
  t: EventTeam,
  viewer: { id: string; role: "admin" | "lead" },
  now: number,
  names: ReadonlyMap<string, string | null>,
  cancelled = false,
) {
  const lead = (r: { role: "lead" | "crew" }) => (r.role === "lead" ? 0 : 1);
  const rows: Row[] = [
    ...memberRows([...t.members].sort((a, b) => lead(a) - lead(b)), viewer.id, (m) => EVENT_WORD[m.role]),
    ...[...t.invites].sort((a, b) => lead(a) - lead(b)).map((i) => inviteRow(i, viewer.id, now, names, EVENT_WORD[i.role])),
  ];
  const admin = viewer.role === "admin";
  const roleOf = new Map([...t.members, ...t.invites].map((x) => [x.id, x.role]));
  for (const r of rows) r.acts = r.acts.filter((a) => (admin || roleOf.get(r.id) === "crew") && (a !== "confirm" || (admin && !cancelled)));
  const addLead = admin && !t.members.some((m) => m.role === "lead") && !t.invites.some((i) => i.role === "lead");
  return { rows, addLead };
}

// Admins of the host, on an event's Team tab: "Owner · you", "Owner", "Admin · you", "Admin".
export const eventAdmins = (t: HostTeam, me: string) =>
  memberRows(t.members.filter((m) => m.role === "admin"), me, (m) => `${m.owner ? "Owner" : "Admin"}${m.userId === me ? " · you" : ""}`).map((r) => ({ ...r, name: r.who, acts: [] }));

// ---------- Event teams (Team, event host) ----------
export const EVENTS_SHOWN = 20; // ponytail: one read per event; a host-level route when hosts pass 20 upcoming
// The upcoming events a team can still be added to: not cancelled, soonest first (the API's order), 20 at most.
export const teamEvents = (upcoming: readonly EventRow[]) => upcoming.filter((e) => e.status !== "cancelled").slice(0, EVENTS_SHOWN);

// One row per event: its title, its day and time, the team line (null when its read failed) and the pill.
export function eventTeams(events: readonly EventRow[], reads: readonly Result<EventTeam>[]) {
  return events.map((e, i) => {
    const r = reads[i];
    const line = r?.ok
      ? teamLine(
          { lead: r.data.members.find((m) => m.role === "lead")?.name?.trim() || undefined, crew: r.data.members.filter((m) => m.role === "crew").length },
          r.data.invites.length,
        )
      : null;
    return { id: e.id, title: e.title, when: e.startsAt ? when(e.startsAt) : "", line, act: line === "No team yet" ? "Add people" : "Open" };
  });
}

// ---------- Who does what ----------
// The event host's lines are held to what the API lets in since API1 (amendment 1), not the board's.
export const who = (kind: string): { role: string; can: string }[] => [
  { role: "Admin", can: "Everything here, the bank account too" },
  ...(kind === "venue"
    ? [{ role: "Desk", can: "The counter: check in, walk-ins, blocks and no-shows. No money, prices or settings." }]
    : [
        { role: "Event lead", can: "One event: edit it, its tickets, messages and door. Reads its money." },
        { role: "Crew", can: "One event’s door: scan and check in. No money." },
      ]),
];

// ---------- The writes' input (team/actions.ts) ----------
// A phone or email as typed, trimmed: 1 to 254 long (InviteAdmin), else null. The API checks what it is.
export const toOf = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s.length >= 1 && s.length <= 254 ? s : null;
};

// What a row's ask and done lines say, by list.
export type List = "admin" | "desk" | "event";
export const ASK: Record<List, string> = { admin: "They stop being an Admin.", desk: "They stop being on the Desk.", event: "They come off this event." };
export const WITHDRAW_ASK = "Withdraw this invite?";
export const doneLine = (list: List, act: Act, who: string) =>
  act === "withdraw"
    ? "Invite withdrawn."
    : act === "confirm"
      ? list === "event"
        ? `${who} leads this event now.`
        : `${who} is an Admin now.`
      : list === "desk"
        ? `${who} is off the Desk.`
        : `${who} is off ${list === "event" ? "this event" : "the team"}. They’ve been told.`;

// The add form's choices and notes.
export type Role = "admin" | "desk" | "lead" | "crew";
export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", desk: "Desk", lead: "Event lead", crew: "Crew" };
export const ROLE_NOTE: Record<Role, string> = {
  admin: "Once they accept, you confirm it’s them, and then they’re an Admin. The invite lasts 14 days.",
  desk: "Desk starts as soon as they accept. The invite lasts 14 days.",
  lead: "Once they accept, you confirm it’s them, and then they lead this event. The invite lasts 14 days.",
  crew: "Crew starts as soon as they accept. The invite lasts 14 days.",
};

// An event's team is closed three hours after its end (doorClosed), and a cancelled one takes no team.
export const DOOR_HOURS = 3;
export function eventShut(e: { status: string; endsAt: string | null }, now: number) {
  if (e.status === "cancelled") return "This event is cancelled.";
  if (e.endsAt && now > Date.parse(e.endsAt) + DOOR_HOURS * 3_600_000) return "Check-in for this event has closed, and its team with it.";
  return null;
}
