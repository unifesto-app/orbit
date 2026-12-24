// An event's page in the Console (WEB17, plan F42 B40; docs/context/web17-console-event.md; boards Event.dc.html,
// EventTickets.dc.html, EventMessages.dc.html): its header, tabs, Overview, Tickets and Messages, worked out here so they
// can be tested without a browser. Rules ported from Event Partner (host/src/launch/cancel.ts, messages.ts, refund.ts,
// editor.ts): the Console can't import the app. Times are the API's ISO instants, said in India time; money is paise.
import {
  ANNOUNCEMENTS_A_DAY, type Announcement, type Audience, EditTicketType, type EventAnnouncements, type EventRow, type EventStats, type FeePlan,
  fromBox, type HostEventMoney, type HostMoney, indiaDay, NewTicketType, type RefundAsk, type TeamEvent, type TicketType, toBox,
} from "@orbit/contract";
import { payoutOf } from "./events.ts";
import { clock, count, istDay, rupees, type WaitingRow, when } from "./home.ts";
import { planLabel } from "./money.ts";
import { paiseFrom } from "./venue.ts";

const DAY = 86_400_000;

// ---------- The tabs ----------
// In board order. WEB18 adds Attendees and Door after Tickets, WEB21 Team at the end: one entry and one folder each.
export const TABS = [
  { slug: "", label: "Overview" },
  { slug: "tickets", label: "Tickets" },
  { slug: "messages", label: "Messages" },
] as const;
export type TabSlug = (typeof TABS)[number]["slug"];
// Overview is the event's bare address.
export const tabHref = (host: string, id: string, slug: TabSlug) => `/${host}/events/${id}${slug ? `/${slug}` : ""}`;

// ---------- The header ----------
const ended = (e: Pick<TeamEvent, "status" | "endsAt">, now: number) => e.status !== "draft" && !!e.endsAt && Date.parse(e.endsAt) <= now;

/** The word by the title: Draft, Cancelled, On now (from the start until the end), Ended, else the day ("Fri 11 Dec"). */
export function statusWord(e: Pick<TeamEvent, "status" | "startsAt" | "endsAt">, now: number): string {
  if (e.status === "draft") return "Draft";
  if (e.status === "cancelled") return "Cancelled";
  if (ended(e, now)) return "Ended";
  if (e.startsAt && Date.parse(e.startsAt) <= now && e.endsAt) return "On now";
  return e.startsAt ? indiaDay(e.startsAt) : "";
}

// ---------- Overview: the tiles ----------
type Types = EventStats["types"];
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);
/** Seats in all when every type has a limit; null otherwise (Event Partner's capacityOf). */
export const capacityOf = (types: Types) => (types.length && types.every((t) => t.quantity !== null) ? sum(types, (t) => t.quantity!) : null);

export type Tile = { v: string; l: string };
/** Sold, Sales and In, value first. A read that failed (null) leaves its tile out; a draft has no In. */
export function tiles(
  e: Pick<TeamEvent, "status">,
  types: Types | null,
  salesPaise: number | null,
  door: { booked: number; in: number } | null,
): Tile[] {
  const out: Tile[] = [];
  if (types) {
    const sold = sum(types, (t) => t.sold);
    const cap = capacityOf(types);
    out.push(cap === null ? { v: count(sold), l: "Sold" } : { v: `${count(sold)} of ${count(cap)}`, l: `Sold · ${count(Math.max(0, cap - sold))} left` });
  }
  if (salesPaise !== null) out.push({ v: rupees(salesPaise), l: "Sales" });
  if (door && e.status !== "draft") {
    const toCome = Math.max(0, door.booked - door.in);
    out.push({ v: count(door.in), l: toCome ? `In · ${count(toCome)} still to come` : "In" });
  }
  return out;
}

// ---------- Overview: Sold a day ----------
type Days = EventStats["days"];
const shortDay = (day: string) => indiaDay(`${day}T12:00:00Z`); // "Fri 27 Nov"
const BARS = 30;

/** The last 30 days as bars in a 600 × 140 box, with the axis's first, middle and last words; null with no sales. */
export function soldBars(days: Days, now: number) {
  if (!days.some((d) => d.tickets > 0)) return null;
  const shown = days.slice(-BARS);
  const hi = Math.max(...shown.map((d) => d.tickets));
  const slot = 600 / shown.length;
  const w = Math.max(2, slot * 0.6);
  const path = shown
    .map((d, i) => {
      const h = d.tickets ? Math.max((d.tickets / hi) * 128, 6) : 2;
      return `M${(i * slot + (slot - w) / 2).toFixed(1)},${(140 - h).toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h-${w.toFixed(1)}Z`;
    })
    .join(" ");
  const today = new Date(now + 19_800_000).toISOString().slice(0, 10);
  const last = shown.at(-1)!.day;
  return {
    path,
    first: shortDay(shown[0].day),
    mid: shown.length >= 3 ? shortDay(shown[Math.floor(shown.length / 2)].day) : "",
    last: shown.length < 2 ? "" : last === today ? "Today" : shortDay(last),
    label: barsLabel(days),
  };
}

/** "Tickets sold each day since Fri 27 Nov, 31 in all, most on Tue 8 Dec", over every day since sales opened. */
export function barsLabel(days: Days) {
  const top = days.reduce((a, b) => (b.tickets > a.tickets ? b : a), days[0]);
  return `Tickets sold each day since ${shortDay(days[0].day)}, ${count(sum(days, (d) => d.tickets))} in all, most on ${shortDay(top.day)}`;
}

// ---------- Overview: the aside ----------
const bare = (at: string) => clock(at).replace(/ [AP]M$/, "");
/** "Fri 11 Dec, 8 to 10 PM"; across days "Fri 11 Dec, 8 PM to Sat 12 Dec, 1 AM"; "No date yet". */
export function whenLine(e: Pick<TeamEvent, "startsAt" | "endsAt">) {
  const s = e.startsAt;
  const t = e.endsAt;
  if (!s) return "No date yet";
  if (!t) return when(s);
  if (istDay(Date.parse(s)) !== istDay(Date.parse(t))) return `${when(s)} to ${when(t)}`;
  const sameHalf = clock(s).slice(-2) === clock(t).slice(-2);
  return `${indiaDay(s)}, ${sameHalf ? bare(s) : clock(s)} to ${clock(t)}`;
}

/** Where, value first: the venue over "Where · <address or area>"; "Online"; null with neither. */
export function whereLines(e: Pick<TeamEvent, "place" | "online">): Tile | null {
  const p = e.place;
  if (p) return { v: p.venue, l: ["Where", p.address || p.area, e.online ? "Also online" : ""].filter(Boolean).join(" · ") };
  return e.online ? { v: "Online", l: "Where" } : null;
}

export const eventLink = (slug: string) => `heyorbit.in/event/${slug}`;

export type MoneyRow = { label: string; note: string; value: string; dim: boolean };
const minus = (p: number) => `−${rupees(p)}`;
/** "₹50", or "−₹50" below nothing (a cancel charge can take earnings there). */
const signed = (p: number) => (p < 0 ? minus(-p) : rupees(p));
/** This event's money: Ticket sales, Refunded, Orbit commission, Buyer fee you included and Cancel charge (each above ₹0
 * only), then Earned, which they add up to. The ticket count goes once anything was refunded: the sales still hold those. */
export function moneyRows(m: HostEventMoney | undefined, plan: FeePlan, tickets: number) {
  const x = m ?? { salesPaise: 0, refundedPaise: 0, commissionPaise: 0, includedPaise: 0, earningsPaise: 0, chargePaise: 0 };
  const charge = x.chargePaise ?? 0;
  const rows: MoneyRow[] = [
    { label: "Ticket sales", note: x.refundedPaise ? "" : `${count(tickets)} ticket${tickets === 1 ? "" : "s"}`, value: rupees(x.salesPaise), dim: false },
    { label: "Refunded", note: x.refundedPaise ? "" : "None yet", value: minus(x.refundedPaise), dim: !x.refundedPaise },
    { label: "Orbit commission", note: planLabel(plan), value: minus(x.commissionPaise), dim: !x.commissionPaise },
  ];
  if (x.includedPaise > 0) rows.push({ label: "Buyer fee you included", note: "", value: minus(x.includedPaise), dim: false });
  if (charge > 0) rows.push({ label: "Cancel charge", note: "", value: minus(charge), dim: false });
  return { rows, earned: signed(x.earningsPaise) };
}

/** The payout line under Earned: Events' Payout status for this event ("Payout opens Mon 14 Dec"). */
export const payoutLine = (e: Pick<TeamEvent, "id" | "status">, money: HostMoney, now: number) =>
  payoutOf({ id: e.id, status: e.status } as EventRow, money, now).status;

// ---------- Tickets ----------
/** Sales close: the set time, else when the event ends (booking runs till then, api/src/bookings.ts). */
export function closesLine(t: Pick<TicketType, "salesEndAt">, e: Pick<TeamEvent, "endsAt">) {
  if (t.salesEndAt) return when(t.salesEndAt);
  return e.endsAt ? `When it ends, ${clock(e.endsAt)}` : "When it ends";
}

export type TicketLine = { id: string; name: string; note: string; price: string; sold: string; pct: number | null; closes: string };
export function ticketRows(types: readonly TicketType[], stats: Types, e: Pick<TeamEvent, "endsAt">): TicketLine[] {
  const sold = new Map(stats.map((s) => [s.id, s.sold]));
  return types.map((t) => {
    const n = sold.get(t.id) ?? 0;
    return {
      id: t.id,
      name: t.name,
      note: t.note ?? "",
      price: t.pricePaise === 0 ? "Free" : rupees(t.pricePaise),
      sold: t.quantity === null ? count(n) : `${count(n)} of ${count(t.quantity)}`,
      pct: t.quantity ? Math.min(100, (n / t.quantity) * 100) : null,
      closes: closesLine(t, e),
    };
  });
}

/** Why Edit, Add and Remove are gone, in the API's words; null while they can be used. */
export function ticketsLocked(e: Pick<TeamEvent, "status" | "endsAt">, now: number) {
  if (e.status === "cancelled") return "A cancelled event can't be edited.";
  return ended(e, now) ? "This event has ended, so its tickets are locked." : null;
}

/** Typed rupees to paise: 0 is free; else ₹1 and up, at most ₹10,00,000; null when it isn't one (blank too). */
export function paiseOf(text: string): number | null {
  if (!text.trim()) return null;
  const p = paiseFrom(text);
  return p === undefined || (p > 0 && p < 100) || p > 100_000_000 ? null : p;
}

export type TicketDraft = { name: string; price: string; quantity: string; opens: string; closes: string; note: string; per: string };
/** The form as a ticket type is now (the boxes in India time), or blank for Add. */
export const ticketDraft = (t?: TicketType): TicketDraft => ({
  name: t?.name ?? "",
  price: t ? String(t.pricePaise / 100) : "",
  quantity: t?.quantity != null ? String(t.quantity) : "",
  opens: toBox(t?.salesStartAt ?? undefined),
  closes: toBox(t?.salesEndAt ?? undefined),
  note: t?.note ?? "",
  per: String(t?.perPersonLimit ?? 10),
});

const FIELDS: Record<string, string> = {
  name: "the name", pricePaise: "the price", quantity: "how many", salesStartAt: "when sales open", salesEndAt: "when sales close", note: "the note",
  perPersonLimit: "most per booking",
};
// A zod refusal as one line: a rule's own words, else which field to look at. Never zod's text.
function fieldWhy(e: { issues: readonly { code: string; path: readonly PropertyKey[]; message: string }[] }) {
  const i = e.issues[0];
  if (i?.code === "custom" && i.path.length) return i.message;
  const f = i && FIELDS[String(i.path[0])];
  return f ? `Check ${f}.` : "Check what you typed.";
}

/** The request from the form, or its line. A new type is NewTicketType; an edit sends only what changed. */
export function ticketBody(d: TicketDraft, old?: TicketType): { body: NewTicketType | EditTicketType } | { why: string } {
  const name = d.name.trim();
  if (!name) return { why: "Give it a name." };
  if (!d.price.trim()) return { why: "Say a price, or 0 for free." };
  const pricePaise = paiseOf(d.price);
  if (pricePaise === null) return { why: "A price is ₹0 for free, or ₹1 and up." };
  const q = d.quantity.trim().replace(/,/g, "");
  const quantity = q ? Number(q) : null;
  if (quantity !== null && !(/^\d+$/.test(q) && quantity >= 1 && quantity <= 100_000)) return { why: "How many is 1 to 1,00,000, or blank for no limit." };
  if (d.opens && d.closes && Date.parse(fromBox(d.closes)!) <= Date.parse(fromBox(d.opens)!)) return { why: "Sales close after they open." };
  const per = Number(d.per);
  const all = {
    name, pricePaise, quantity, salesStartAt: fromBox(d.opens) ?? null, salesEndAt: fromBox(d.closes) ?? null, note: d.note.trim() || null, perPersonLimit: per,
  };
  if (!old) {
    const r = NewTicketType.safeParse(all);
    return r.success ? { body: r.data } : { why: fieldWhy(r.error) };
  }
  const was = ticketDraft(old);
  const same: Record<keyof typeof all, boolean> = {
    name: name === old.name,
    pricePaise: pricePaise === old.pricePaise,
    quantity: quantity === old.quantity,
    salesStartAt: d.opens === was.opens,
    salesEndAt: d.closes === was.closes,
    note: all.note === old.note,
    perPersonLimit: per === old.perPersonLimit,
  };
  const changed = Object.fromEntries(Object.entries(all).filter(([k]) => !same[k as keyof typeof all]));
  if (!Object.keys(changed).length) return { why: "Nothing changed yet." };
  const r = EditTicketType.safeParse(changed);
  return r.success ? { body: r.data } : { why: fieldWhy(r.error) };
}

// ---------- Refunds ----------
export const REFUND_RULE = "You decide for 3 days, and never in the last 24 hours before the start. After that, Orbit does.";
export type RefundRow = { id: string; text: string; line: string; state: string; answer: WaitingRow | null };
const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || null;

/** Every ask on the event, newest first. One that's the host's to answer now carries Home's row (Approve, Decline). */
export function refundRows(asks: readonly RefundAsk[], now: number): RefundRow[] {
  return [...asks]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((a) => {
      const text = `${a.buyerName?.trim() || "A buyer"} asked for ${rupees(a.amountPaise)} back`;
      const asked = when(a.createdAt);
      const base = { id: a.id, text, line: asked, answer: null };
      if (a.status === "approved") return { ...base, state: "Refunded" };
      if (a.status === "declined") return { ...base, state: "Declined" };
      if (a.status === "closed") return { ...base, state: "Closed" };
      if (a.decides === "host" && Date.parse(a.hostUntil) > now && a.amountPaise <= 0) return { ...base, state: "Nothing left to refund" };
      if (a.decides === "host" && Date.parse(a.hostUntil) > now) {
        const detail = `${asked} · you decide until ${when(a.hostUntil)}`;
        const why = `Why? ${firstName(a.buyerName) || "The buyer"} reads this`;
        return { ...base, line: detail, state: `You decide until ${when(a.hostUntil)}`, answer: { kind: "refund", id: a.id, text, detail, why } };
      }
      const since = Date.parse(a.hostUntil) <= now ? ` · with Orbit since ${when(a.hostUntil)}` : "";
      return { ...base, line: `${asked}${since}`, state: "With Orbit" };
    });
}

// ---------- Messages ----------
type Counts = Pick<EventAnnouncements, "holders" | "notIn">;
/** Who a send reaches: every holder, or those with nobody on their tickets admitted. */
export const reachOf = (c: Counts, audience: Audience) => (audience === "everyone" ? c.holders : c.notIn);
export const AUDIENCE_LABELS: Record<Audience, string> = { everyone: "Every ticket holder", notCheckedIn: "Only those not checked in" };

/** Send goes with words, someone to reach and one of today's left. */
export const canSend = (text: string, left: number, reach: number) => text.trim().length > 0 && left > 0 && reach > 0;

/** Under Send: what's left of today's 3. */
export const leftLine = (left: number) =>
  left <= 0 ? `That’s all ${ANNOUNCEMENTS_A_DAY} for today. More tomorrow.` : `${left} of ${ANNOUNCEMENTS_A_DAY} left today. Each goes by push and inbox.`;

const AUDIENCE_WORDS: Record<Audience, string> = { everyone: "Everyone", notCheckedIn: "Not checked in" };
/** A sent row's line: "Today, 6:02 PM · Everyone · 31 reached · by Sana Rao". */
export function sentLine(a: Pick<Announcement, "createdAt" | "audience" | "reached" | "author">, now: number) {
  const day = istDay(Date.parse(a.createdAt)) === istDay(now) ? "Today" : indiaDay(a.createdAt);
  return [`${day}, ${clock(a.createdAt)}`, AUDIENCE_WORDS[a.audience], `${count(a.reached)} reached`, a.author ? `by ${a.author}` : ""].filter(Boolean).join(" · ");
}

/** In place of the Announce form: why it can't be used; null when it can. */
export function announceOff(e: Pick<TeamEvent, "status" | "endsAt">, now: number) {
  if (e.status === "draft") return "Messages open once the event is published.";
  if (e.status === "cancelled") return "This event is cancelled.";
  if (e.endsAt && now > Date.parse(e.endsAt) + 7 * DAY) return "This event ended more than a week ago, so announcements are closed.";
  return null;
}

/** Why a send didn't land. No answer, or a server error, may come after it went out (the API tells holders first). */
export const MAYBE_SENT = "It may have gone. Check Sent before sending again.";
export function sendError(status: number, message: string) {
  if (status === 0 || status >= 500) return MAYBE_SENT;
  if (status === 404) return "Only event admins can send messages.";
  return message;
}
