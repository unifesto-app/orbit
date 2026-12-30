// Help and support in the Console (WEB23b; docs/context/web23-console-inbox-account.md, boards Help.dc.html, HelpFirst,
// HelpCrew): Event Partner's and Play Partner's Help on the web, on the same GET and POST /me/support, so a thread begun in
// the app goes on here. The page reads; these only shape.
import { NewSupportMessage, type SupportApp, type SupportMessage, type Team } from "@orbit/contract";
import { tonightWhen } from "./home.ts";
import { appsOf, runsEvents } from "./inbox.ts";

export const LEAD = "Write to us about anything. Orbit replies here, and tells you when it does.";
export const CREW = "Ask the event’s lead, or write to Orbit from the Orbit app’s Help.";

// The apps they can write from: their Inbox's, but Crew have no Help, so a Crew seat alone doesn't open Event Partner's:
// an Admin or lead seat does, or no seat at all. None: Crew only.
export const helpApps = (teams: readonly Team[]) => {
  const launch = !teams.length || runsEvents(teams);
  return appsOf(teams).filter((a) => a !== "launch" || launch);
};

// The thread Help opens: ?app= when it's one of theirs (a reply in the Inbox links to its own), else Play Partner when
// every seat is at a venue, else Event Partner. null: Crew only.
export function helpApp(raw: unknown, teams: readonly Team[]): SupportApp | null {
  const apps = helpApps(teams);
  if (apps.includes(raw as (typeof apps)[number])) return raw as SupportApp;
  if (apps.includes("station") && teams.every((t) => t.kind === "venue")) return "station";
  return apps[0] ?? null;
}

// "You · Tue 8 Dec, 7:12 PM", "Priya from Orbit · Today, 4:20 PM".
export const metaOf = (m: Pick<SupportMessage, "from" | "name" | "at">, now: number) =>
  `${m.from === "person" ? "You" : m.name && m.name !== "Orbit" ? `${m.name} from Orbit` : "Orbit"} · ${tonightWhen(m.at, now)}`;

// An Inbox row's way here: a reply from support (contract Target "help"), to the thread it's in. null: not one, or their
// seat there has ended (a lead who is only Crew now), so Help would open without it.
export const helpHref = (opens: unknown, app: string, teams: readonly Team[]) =>
  (opens as { to?: unknown } | null)?.to === "help" && (helpApps(teams) as string[]).includes(app) ? `/help?app=${app}` : null;

// The Server Action's input check (a public endpoint): one of their own apps, and the contract's body.
export function supportBody(teams: readonly Team[], app: unknown, body: unknown) {
  if (!helpApps(teams).includes(app as "launch")) return null;
  const b = NewSupportMessage.safeParse({ app, body });
  return b.success ? b.data : null;
}
