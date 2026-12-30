import type { Team } from "@orbit/contract";
import { me, showsOf } from "../../api";
import { eventSeats, seatOnly, venueAdmin } from "../../nav";
import { within } from "../../session";
import { type Account, Shell } from "../shell";
import { eventOf, guestsOf } from "./[host]/events/[id]/load";

// Every page behind sign-in (proxy.ts sends anyone else to /login), inside the Console's chrome. /me is read once and
// not awaited here, so the frame stays static: the host switcher, the nav and the account row wait for it. A failed
// read is null: no switcher, and each page shows the API's own error.
export default function ConsoleLayout({ children }: LayoutProps<"/">) {
  const account: Promise<Account> = me().then(
    async (r) => {
      if (!r.ok) return null;
      const { name, teams } = r.data;
      const [titles, onShows] = await Promise.all([titlesOf(teams), onShowsOf(teams)]);
      return { name, teams, titles, onShows };
    },
    () => null,
  );
  return <Shell account={account}>{children}</Shell>;
}

// The venues they run that are on someone else's event, for Events in the nav; a failed read leaves it out, and so does a
// slow one: the switcher and the nav wait for this.
// ponytail: one read per venue, the first 5; a count in /me drops these.
async function onShowsOf(teams: Team[]) {
  const got = await Promise.all(
    teams.filter(venueAdmin).slice(0, TITLED).map((t) =>
      within(SHOWS_WAIT, showsOf(t.hostId).then((r) => (r.ok && r.data.upcoming.length + r.data.past.length > 0 ? [t.hostId] : [])), []),
    ),
  );
  return got.flat();
}

// An Event lead's or Crew's nav items are their events, titled (WEB21 part B): /me has ids only, so a lead's title comes
// from the event, Crew's from the door's guest read (both cached for the page to share). A failed read leaves it out.
// ponytail: one read per seat, the first 5; a title in /me drops these.
const TITLED = 5;
const SHOWS_WAIT = 3000; // ms
async function titlesOf(teams: Team[]) {
  const seats = teams.filter(seatOnly).flatMap((t) => eventSeats(t).map((s) => ({ host: t.hostId, ...s }))).slice(0, TITLED);
  const got = await Promise.all(
    seats.map(async (s) => {
      try {
        if (s.role === "lead") {
          const r = await eventOf(s.host, s.id);
          return r?.ok ? r.data.title : null;
        }
        const r = await guestsOf(s.host, s.id);
        return r.ok ? (r.data.title ?? null) : null;
      } catch {
        return null; // eventOf's Page not found on an id that isn't one
      }
    }),
  );
  return Object.fromEntries(seats.flatMap((s, i) => (got[i] ? [[s.id, got[i]]] : []))) as Record<string, string>;
}
