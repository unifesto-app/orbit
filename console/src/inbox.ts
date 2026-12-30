// The Console's Inbox (WEB23, plan F42 B46; docs/context/web23-console-inbox-account.md, boards Inbox.dc.html, CrewInbox,
// DeskInbox): the host apps' inboxes on the web, on the same GET /me/inbox and POST /me/inbox/read, so a message read here
// is read in the app too. Worked out here so it can be tested without a browser. The page reads; these only shape.
import { type InboxApp, type InboxRow, InboxRead, indiaDay, NotificationSettingsBody, type Team } from "@orbit/contract";
import { istDay } from "./home.ts";

// ---------- The apps by seat (contract inboxApp) ----------
// Event Partner for an Admin of any host (a venue's events are run there), an Event lead and Crew; Play Partner for an
// Admin or Desk at a venue. No seat: Event Partner.
export type HostApp = Extract<InboxApp, "launch" | "station">;
const ORDER: readonly HostApp[] = ["launch", "station"];
export const APP_LABEL: Record<HostApp, string> = { launch: "Event Partner", station: "Play Partner" };

export function appsOf(teams: readonly Team[]): HostApp[] {
  const has = new Set<HostApp>();
  for (const t of teams) {
    const venue = t.kind === "venue";
    if (t.owner || t.admin || Object.keys(t.eventRoles).length) has.add("launch");
    if (venue && (t.owner || t.admin || t.desk)) has.add("station");
  }
  const apps = ORDER.filter((a) => has.has(a));
  return apps.length ? apps : ["launch"];
}

// An Admin of any host or an Event lead: Event Partner is more to them than their Crew role.
export const runsEvents = (teams: readonly Team[]) => teams.some((t) => t.owner || t.admin || Object.values(t.eventRoles).includes("lead"));

// ?app=, when it's one of theirs; else their first.
export const appOf = (raw: unknown, apps: readonly HostApp[]) => (apps.includes(raw as HostApp) ? (raw as HostApp) : apps[0]);

// ---------- Rows ----------
// "teamInvite" → "Team invite": the catalog's kind as the row's grey word; the boards' words for a venue's slots, a declined verify ask and the shows a host is on.
const KIND_WORDS: Partial<Record<string, string>> = { slotBooked: "New booking", slotCancelled: "Booking cancelled", hostVerifyDeclined: "Not verified", showUpdate: "Show", actLeft: "Left", hostOwnerOffered: "Hand over", hostOwnerAsked: "Owner change", hostOwnerClosed: "Owner change" };
export const kindLabel = (k: string) => {
  if (KIND_WORDS[k]) return KIND_WORDS[k];
  const words = k.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// A change of a host's owner opens that host's Team, where it's answered (EVENT27). null: another kind, or not its Admin now.
const OWNER_KINDS = new Set(["hostOwnerOffered", "hostOwnerAsked", "hostOwnerClosed", "ownerChange"]);
export function ownerHref(r: Pick<InboxRow, "kind" | "opens">, teams: readonly Team[]) {
  const host = OWNER_KINDS.has(r.kind) ? (r.opens as { host?: unknown } | null)?.host : null;
  return teams.some((t) => t.hostId === host && (t.owner || t.admin)) ? `/${host}/team` : null;
}

// The count beside Inbox: nothing when there's nothing new, and never wider than two characters.
export const badge = (n: number) => (n <= 0 ? null : n > 9 ? "9+" : String(n));

export type Day = "Today" | "Yesterday" | "Earlier";
// India days, wherever the browser or server is.
export function dayOf(at: string, now: number): Day {
  const d = istDay(now) - istDay(Date.parse(at));
  return d <= 0 ? "Today" : d === 1 ? "Yesterday" : "Earlier";
}

const IST = 19_800_000;
// "4:08 PM", India time.
const clock = (at: string) => {
  const d = new Date(Date.parse(at) + IST);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
// Today "4:08 PM"; Yesterday "Thu 10 Dec, 9:00 PM"; Earlier "Sat 5 Dec".
export function timeLabel(at: string, now: number) {
  if (Number.isNaN(Date.parse(at))) return "";
  const day = dayOf(at, now);
  return day === "Today" ? clock(at) : day === "Yesterday" ? `${indiaDay(at)}, ${clock(at)}` : indiaDay(at);
}

// The grey line under a row: time · kind · from (from left out when it's Orbit).
export const metaOf = (r: Pick<InboxRow, "at" | "kind" | "from">, now: number) =>
  [timeLabel(r.at, now), kindLabel(r.kind), r.from === "Orbit" ? "" : r.from].filter(Boolean).join(" · ");

// Newest first, as the API sends them, under Today, Yesterday and Earlier.
export function groupsOf<R extends Pick<InboxRow, "at">>(rows: readonly R[], now: number) {
  const out: { day: Day; rows: R[] }[] = [];
  for (const r of rows) {
    const day = dayOf(r.at, now);
    const last = out.at(-1);
    if (last?.day === day) last.rows.push(r);
    else out.push({ day, rows: [r] });
  }
  return out;
}

const letter = (s: string) => [...s.trim()][0]?.toUpperCase() ?? "";
// What a row shows on its left: an event's 3:4 poster, a host's logo or its first letter, else the first letter of who
// it's from, else (from Orbit) the orb.
export type Pic = { kind: "poster"; src: string } | { kind: "logo"; src: string } | { kind: "letter"; letter: string } | { kind: "orb" };
export function pictureOf(r: Pick<InboxRow, "picture" | "from">): Pic {
  const p = r.picture;
  if (p && "event" in p) return { kind: "poster", src: p.event.poster };
  if (p && "host" in p) return p.host.logo ? { kind: "logo", src: p.host.logo } : { kind: "letter", letter: letter(p.host.name) };
  const from = r.from.trim();
  return from && from !== "Orbit" ? { kind: "letter", letter: letter(from) } : { kind: "orb" };
}

// ---------- Invites (GET /me/invites?events=1) ----------
export type Invite = { id: string; hostId: string; hostName: string; role: "admin" | "crew" | "lead"; accepted: boolean; eventId: string | null; eventTitle: string | null };
export function inviteLine(i: Invite) {
  if (i.role === "admin") return "Admin";
  if (!i.eventId) return "Desk";
  return `${i.role === "lead" ? "Event lead" : "Crew"} on ${i.eventTitle ?? "an event"}`;
}
// Desk and Crew start on Accept; an Admin or Event lead waits for the one who invited them.
export const STARTED = "You're in.";
export const ACCEPTED = "Accepted. The Admin who invited you confirms it's you, then you're in.";

// ---------- The aside ----------
const APP_NAME: Record<HostApp, string> = { launch: "Orbit Event Partner", station: "Orbit Play Partner" };
const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export const pushNote = (apps: readonly HostApp[], pushOn: boolean) =>
  pushOn ? `To ${and(apps.map((a) => APP_NAME[a]))}` : "Push is off for this account. Turn it on in the Orbit app.";
export const emailNote = (email: string | null) => (email ? `To ${email}` : "No email on this account");
export const QUIET = "10 PM to 7 AM. Holds pushes that can wait, in every Orbit app.";

// What always reaches this app's Inbox.
export function hereLine(app: HostApp, teams: readonly Team[]) {
  if (app === "launch")
    return teams.length && !runsEvents(teams)
      ? "Messages about your role always reach this Inbox."
      : "Messages about your hosts, their events and their team always reach this Inbox.";
  const venues = teams.filter((t) => t.kind === "venue" && (t.owner || t.admin || t.desk));
  return `Bookings and cancellations at ${venues.length === 1 ? venues[0].name : "your venues"} always reach this Inbox.`;
}

export const alwaysSent = (teams: readonly Team[]) =>
  teams.some((t) => t.owner || t.admin)
    ? ["Sign-in codes and account changes", "Invites to a team", "Your host’s status, tick and owner", "Payouts, the bank account and fees", "Answers to your requests", "Replies from support"]
    : ["Sign-in codes and account changes", "Invites to a team", "Replies from support"];

// ---------- The Server Actions' input checks (they're public endpoints) ----------
// POST /me/inbox/read's body: one of their own apps, and those ids or every message with none.
export function readBody(apps: readonly HostApp[], app: unknown, ids?: unknown) {
  if (!apps.includes(app as HostApp)) return null;
  const b = InboxRead.safeParse(ids === undefined ? { app } : { app, ids });
  return b.success ? b.data : null;
}

// The three switches on this page, each sent alone.
export const SWITCHES = ["push.yourHosts", "email.yourHosts", "quiet"] as const;
export type SwitchKey = (typeof SWITCHES)[number];
export function switchBody(key: unknown, on: unknown) {
  if (!SWITCHES.includes(key as SwitchKey) || typeof on !== "boolean") return null;
  const b = NotificationSettingsBody.safeParse(key === "quiet" ? { quiet: on } : { switches: { [key as string]: on } });
  return b.success ? b.data : null;
}
