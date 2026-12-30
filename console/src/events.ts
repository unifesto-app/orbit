// Console Events' words and numbers (WEB16, plan F42 B39; boards Events.dc.html, Takes 2, 18 and 19): each tab's rows
// shaped on the server, searched and paged in the browser. The page reads; these only shape.
import { eventStatus, type EventRow, type HostEvents, type HostMoney, indiaDay, type PublishMissing, repeatLabel } from "@orbit/contract";
import { type Answer, count, istDay, rupees, soldPct, tonightWhen } from "./home.ts";

export type Tab = "upcoming" | "drafts" | "past";
export const TABS: [Tab, string][] = [["upcoming", "Upcoming"], ["drafts", "Drafts"], ["past", "Past"]];
// open: a filled Lilac dot. soon: a Lilac ring. closed: a grey dot.
export type Dot = "open" | "soon" | "closed";

// One row: the Event cell, When, then the tab's three columns. `pct`: the bar's fill, null for no bar. `ask`: what a
// Request pill asks for, in paise; null with no pill.
export type Row = {
  id: string; title: string; picture: string | null; sub: string; when: string;
  c3: string; pct: number | null; c4: string; status: string; dot: Dot | null; ask: number | null;
};
export type EventsView = { rows: Record<Tab, Row[]>; counts: Record<Tab, string> };

const PAST_SHOWN = 50; // the API's cap on past events
export const PAGE = 20; // past rows before Show older

const whenOf = (e: EventRow, now: number) => (e.startsAt ? tonightWhen(e.startsAt, now) : "No date yet");
const placeOf = (e: EventRow) => e.venue ?? (e.online ? "Online" : (e.area ?? e.city ?? ""));
// A series date's row says so after its place: "Blue Door Café · Every Friday" (WEB26).
const subOf = (e: EventRow, place: string) => (e.series && e.startsAt ? [place, repeatLabel(e.series.every, e.startsAt)].filter(Boolean).join(" · ") : place);

// Upcoming's Status: the contract's one status, "Booking opens Fri 18 Dec" without its time.
export function statusOf(e: EventRow, now: number): { status: string; dot: Dot | null } {
  if (e.status === "cancelled") return { status: "Cancelled", dot: "closed" };
  if (!e.startsAt) return { status: "", dot: null }; // a published event always has a date; only a guard
  const s = eventStatus(
    {
      startsAt: e.startsAt,
      endsAt: e.endsAt ?? undefined,
      announced: e.publishedAt ?? e.startsAt,
      pricePaise: e.pricePaise ?? 0,
      ...(e.capacity !== null && { capacity: e.capacity, left: e.capacity - e.sold }),
      salesOpen: e.salesStartAt ?? undefined,
      salesClose: e.salesEndAt ?? undefined,
    },
    now,
  );
  return { status: s.kind === "opensSoon" ? s.label.split(" · ")[0] : s.label, dot: s.tone };
}

// Drafts' Still needs: "A date, a place and tickets".
const NEEDS: Record<PublishMissing, string> = { poster: "a poster", when: "a date", where: "a place", category: "a category", tickets: "tickets", venue: "the venue’s yes" };
export function stillNeeds(missing: readonly PublishMissing[]) {
  if (!missing.length) return "Ready to publish";
  const w = missing.map((m) => NEEDS[m]);
  const line = w.length === 1 ? w[0] : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`;
  return line[0].toUpperCase() + line.slice(1);
}

// Drafts' Edited: "Just now", "5 minutes ago", "3 hours ago" (the same India day), "Yesterday", else "Mon 7 Dec".
export function edited(at: string, now: number) {
  const t = Date.parse(at);
  const mins = Math.floor((now - t) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const days = istDay(now) - istDay(t);
  if (days === 0) {
    const h = Math.floor(mins / 60);
    return `${h} hour${h === 1 ? "" : "s"} ago`;
  }
  return days === 1 ? "Yesterday" : indiaDay(at);
}

// Past's Payout, from the event's line in /money; the first that holds.
// `held`: an Admin's ask to be the owner is open (EVENT27), so nobody asks.
export function payoutOf(e: EventRow, money: HostMoney, now: number, held = false): { status: string; dot: Dot; ask: number | null } {
  const m = money.events.find((x) => x.eventId === e.id);
  if (e.status === "cancelled") return { status: "Cancelled", dot: "closed", ask: null };
  if (!m || (m.earningsPaise <= 0 && m.paidOutPaise <= 0 && m.requestedPaise <= 0)) return { status: "Nothing to pay out", dot: "closed", ask: null };
  if (m.requestedPaise > 0) return { status: "Payout requested", dot: "soon", ask: null };
  if (m.availablePaise > 0 && m.opensAt && Date.parse(m.opensAt) > now) return { status: `Payout opens ${indiaDay(m.opensAt)}`, dot: "soon", ask: null };
  if (m.availablePaise > 0 && held) return { status: "Payouts on hold", dot: "soon", ask: null };
  if (m.availablePaise > 0) return { status: "Payout ready", dot: "open", ask: money.account?.state === "verified" ? m.availablePaise : null };
  if (m.paidOutPaise > 0) {
    const last = money.payouts.filter((p) => p.eventId === e.id && p.status === "paid").sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
    return { status: last ? `Paid out ${indiaDay(last.at)}` : "Paid out", dot: "closed", ask: null };
  }
  return { status: "Nothing to pay out", dot: "closed", ask: null };
}

// Every tab's rows and counts from one read of each.
export function eventsView(events: HostEvents, money: HostMoney, now: number, held = false): EventsView {
  const earned = new Map(money.events.map((m) => [m.eventId, m.earningsPaise]));
  const sales = (e: EventRow) => rupees(earned.get(e.id) ?? 0);
  const base = (e: EventRow) => ({ id: e.id, title: e.title, picture: e.picture, when: whenOf(e, now) });
  return {
    rows: {
      upcoming: events.upcoming.map((e) => ({
        ...base(e), sub: subOf(e, placeOf(e)),
        c3: e.capacity === null ? `${count(e.sold)} sold` : `${count(e.sold)} of ${count(e.capacity)}`,
        pct: soldPct(e), c4: sales(e), ...statusOf(e, now), ask: null,
      })),
      drafts: events.drafts.map((e) => ({
        ...base(e), sub: subOf(e, e.venue ?? (e.online ? "Online" : "No place yet")),
        c3: stillNeeds(e.missing), pct: null, c4: edited(e.updatedAt, now), status: "", dot: null, ask: null,
      })),
      past: events.past.map((e) => ({
        ...base(e), sub: subOf(e, placeOf(e)),
        c3: e.sold ? `${count(e.checkedIn)} of ${count(e.sold)} came` : "None sold",
        pct: e.sold ? Math.min(100, (e.checkedIn / e.sold) * 100) : null, c4: sales(e), ...payoutOf(e, money, now, held),
      })),
    },
    counts: {
      upcoming: count(events.upcoming.length),
      drafts: count(events.drafts.length),
      past: events.past.length >= PAST_SHOWN ? `${PAST_SHOWN}+` : count(events.past.length),
    },
  };
}

// What a tab shows: searched by title (the counts stay), else Past's first PAGE with `older` behind Show older. `line`:
// the grey line when nothing shows. The shows it's on (shows.ts) are cut after those coming up (`first`).
const EMPTY: Record<Tab | "shows", string> = { shows: "Nothing coming up yet", upcoming: "Nothing coming up yet", drafts: "No drafts", past: "Nothing past yet" };
export function shown<R extends { title: string }>(rows: readonly R[], tab: Tab | "shows", q: string, open: boolean, first = PAGE) {
  const k = q.trim().toLowerCase();
  const found = k ? rows.filter((r) => r.title.toLowerCase().includes(k)) : rows;
  const cut = !k && (tab === "past" || tab === "shows") && !open ? first : Infinity;
  return {
    rows: found.slice(0, cut),
    older: Math.max(0, found.length - cut),
    line: found.length && cut ? null : k ? `No events match “${q.trim()}”.` : EMPTY[tab],
  };
}

// A done ask stays done: a second ask from a row remounted mid-request (a tab switch, a search) is refused by the API, and
// that refusal mustn't turn the row back to Payout ready. undefined clears the row's line before a retry.
export function settle(x: Record<string, Answer>, id: string, a: Answer | undefined): Record<string, Answer> {
  if (x[id]?.state === "done") return x;
  const next = { ...x };
  if (a) next[id] = a;
  else delete next[id];
  return next;
}
