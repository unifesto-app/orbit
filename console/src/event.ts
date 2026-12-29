// An event's page in the Console (WEB17, plan F42 B40; docs/context/web17-console-event.md; boards Event.dc.html,
// EventTickets.dc.html, EventMessages.dc.html): its header, tabs, Overview, Tickets and Messages, worked out here so they
// can be tested without a browser. Rules ported from Event Partner (host/src/launch/cancel.ts, messages.ts, refund.ts,
// editor.ts): the Console can't import the app. Times are the API's ISO instants, said in India time; money is paise.
import {
  ANNOUNCEMENTS_A_DAY, type Announcement, type Audience, type DoorGuest, type DoorGuests, EditTicketType, type EventAnnouncements, type EventAnswers, type EventDetails, type EventMoney, type EventRow, type EventStats, type FeePlan,
  fromBox, type HostEventMoney, type HostMoney, indiaDay, NewTicketType, REFUND_CUTOFF_DEFAULT, REFUND_CUTOFF_WORDS, type RefundAsk, type RefundCutoff, repeatLabel, type SalesMoment, type TeamEvent, type TeamSize, type TicketType, toBox,
} from "@orbit/contract";
import { payoutOf } from "./events.ts";
import type { EventRole } from "./nav.ts";
import { clearOf, clock, count, istDay, type Lit, rupees, type WaitingRow, when } from "./home.ts";
import { planLabel } from "./money.ts";
import { paiseFrom } from "./venue.ts";

const DAY = 86_400_000;

// ---------- The tabs ----------
// In board order. Team (WEB21) is the host's Admins' and the event's lead's (the layout leaves it out for anyone else).
export const TABS = [
  { slug: "", label: "Overview" },
  { slug: "tickets", label: "Tickets" },
  { slug: "attendees", label: "Attendees" },
  { slug: "door", label: "Door" },
  { slug: "messages", label: "Messages" },
  { slug: "team", label: "Team" },
] as const;
// The tabs someone sees: Team only for those who manage its team.
export const tabsFor = (team: boolean) => TABS.filter((x) => team || x.slug !== "team");
export type TabSlug = (typeof TABS)[number]["slug"];
// Who reaches each page under an event (WEB21 part B, the plan's table), by role on it (nav.ts roleOn): Crew (Desk too)
// the door and Sent alone; its lead all but the Admins' parts inside them. Anyone else is Page not found (load.ts gate).
export const PAGE_ROLES = {
  overview: ["admin", "lead"],
  tickets: ["admin", "lead"],
  attendees: ["admin", "lead"],
  door: ["admin", "lead", "crew"],
  messages: ["admin", "lead", "crew"],
  team: ["admin", "lead"],
  edit: ["admin", "lead"],
} as const satisfies Record<string, readonly EventRole[]>;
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
const dayKey = (t: number) => new Date(t + 19_800_000).toISOString().slice(0, 10);
const shortDay = (day: string) => indiaDay(`${day}T12:00:00Z`); // "Fri 27 Nov"
const BARS = 30;

/** The last 30 days as bars in a 600 × 140 box, with the axis's first, middle and last words; null with no sales. Today's
 * bar is `lit`; an ended event's days stop before today, so none is. */
export function soldBars(days: Days, now: number) {
  if (!days.some((d) => d.tickets > 0)) return null;
  const shown = days.slice(-BARS);
  const hi = Math.max(...shown.map((d) => d.tickets));
  const slot = 600 / shown.length;
  const w = Math.min(40, Math.max(2, slot * 0.6)); // 40: a new event's few days stay bars, not blocks
  const heights = shown.map((d) => (d.tickets ? Math.max((d.tickets / hi) * 128, 6) : 2));
  const bars = heights.map((h, i) => `M${(i * slot + (slot - w) / 2).toFixed(1)},${(140 - h).toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h-${w.toFixed(1)}Z`);
  const { day: last, tickets } = shown.at(-1)!;
  const lit: Lit | null = last === dayKey(now) ? { d: bars.pop()!, tag: count(tickets), up: clearOf(heights) } : null;
  return {
    path: bars.join(" "),
    lit,
    at: 50 / shown.length, // the last bar's middle, in percent from the right
    first: shortDay(shown[0].day),
    mid: shown.length >= 3 ? shortDay(shown[Math.floor(shown.length / 2)].day) : "",
    last: shown.length < 2 ? "" : lit ? "Today" : shortDay(last),
    label: `${barsLabel(days)}${lit ? `, ${lit.tag} today` : ""}`,
  };
}

/** "Tickets sold each day since Fri 27 Nov, 31 in all, most on Tue 8 Dec", over every day since sales opened. */
export function barsLabel(days: Days) {
  const top = days.reduce((a, b) => (b.tickets > a.tickets ? b : a), days[0]);
  return `Tickets sold each day since ${shortDay(days[0].day)}, ${count(sum(days, (d) => d.tickets))} in all, most on ${shortDay(top.day)}`;
}

// ---------- Overview: the running total and its moments (pattern 24) ----------
const MARKS = 6; // the latest days with a moment; earlier ones go unmarked
// The chart's width in px from which a label is drawn: a small phone, a phone, a narrow and a full desktop column. A label drawn at one is
// drawn at every wider one.
const WIDTHS = [240, 300, 500, 620] as const;
export type Mark = { x: number; y: number; label: string; half: number; from: (typeof WIDTHS)[number] | null };
const short = (name: string) => (name.length > 14 ? `${name.slice(0, 13).trimEnd()}…` : name);

/** Every ticket sold since sales opened, day on day, as a line in a 600 × 160 box, marked where the host sent an update or
 * a ticket type's sales ended. A day's moments are one mark; a label that would touch a later one is left off (`from`
 * null), its words staying in `label`. null when the API sends no moments, on a first day, or with no sales. */
export function soldTotal(days: Days, moments: readonly SalesMoment[] | undefined, now: number) {
  if (!moments || days.length < 2 || !days.some((d) => d.tickets > 0)) return null;
  const all = sum(days, (d) => d.tickets);
  let n = 0;
  const ys = days.map((d) => 152 - ((n += d.tickets) / all) * 140);
  const at = (i: number) => i / (days.length - 1);
  const path = "M" + ys.map((y, i) => `${(at(i) * 600).toFixed(1)},${y.toFixed(1)}`).join(" L");

  const byDay = new Map<number, SalesMoment[]>();
  for (const m of moments) {
    const i = days.findIndex((d) => d.day === dayKey(Date.parse(m.at)));
    if (i >= 0) byDay.set(i, [...(byDay.get(i) ?? []), m]);
  }
  const marked = [...byDay].sort(([a], [b]) => a - b).slice(-MARKS).map(([i, ms]) => {
    const updates = ms.filter((m) => m.kind === "update").length;
    const names = ms.flatMap((m) => (m.kind === "ended" ? [m.name] : []));
    const sent = updates ? [updates === 1 ? "Update sent" : `${updates} updates sent`] : [];
    const words = [...sent, ...names.map((x) => `${short(x)} ended`)];
    const label = words.length > 1 ? `${words[0]} +${words.length - 1}` : words[0];
    // Half its width, guessed a little wide (12 px DM Sans) with the gap to the next one in it.
    return { i, label, half: label.length * 3.1 + 4, said: `${[...sent, ...names.map((x) => `${x} ended`)].join(" and ")} ${shortDay(days[i].day)}` };
  });
  const from = new Map<number, (typeof WIDTHS)[number]>();
  for (const width of WIDTHS) {
    const mid = (m: (typeof marked)[number]) => Math.min(width - m.half, Math.max(m.half, at(m.i) * width));
    for (const m of [...marked].reverse())
      if (!from.has(m.i) && marked.every((o) => o === m || !from.has(o.i) || Math.abs(mid(o) - mid(m)) >= o.half + m.half)) from.set(m.i, width);
  }
  const last = days.at(-1)!.day;
  const end = last === dayKey(now) ? "Today" : shortDay(last);
  return {
    path,
    marks: marked.map((m): Mark => ({ x: at(m.i) * 100, y: ys[m.i], label: m.label, half: m.half, from: from.get(m.i) ?? null })),
    first: shortDay(days[0].day),
    last: end,
    label: `${count(all)} tickets sold in all from ${shortDay(days[0].day)} to ${end === "Today" ? "today" : end}.${marked.map((m) => ` ${m.said}.`).join("")}`,
  };
}

// ---------- Overview: the aside ----------
const bare = (at: string) => clock(at).replace(/ [AP]M$/, "");
/** The hours alone: "6 to 9 PM", "11 AM to 2 PM", "10 PM to 1 AM"; null without both ends. */
export function hoursLine(e: Pick<TeamEvent, "startsAt" | "endsAt">) {
  const s = e.startsAt;
  const t = e.endsAt;
  if (!s || !t) return null;
  const sameHalf = clock(s).slice(-2) === clock(t).slice(-2);
  return `${sameHalf ? bare(s) : clock(s)} to ${clock(t)}`;
}
/** "Fri 11 Dec, 8 to 10 PM"; across days "Fri 11 Dec, 8 PM to Sat 12 Dec, 1 AM"; "No date yet". */
export function whenLine(e: Pick<TeamEvent, "startsAt" | "endsAt">) {
  const s = e.startsAt;
  const t = e.endsAt;
  if (!s) return "No date yet";
  if (!t) return when(s);
  if (istDay(Date.parse(s)) !== istDay(Date.parse(t))) return `${when(s)} to ${when(t)}`;
  return `${indiaDay(s)}, ${hoursLine(e)}`;
}
/** A series date's "Every Sunday", "Every month on the 5th" (WEB26); null on a lone event. */
export const repeatsOf = (e: Pick<TeamEvent, "series" | "startsAt">) => (e.series && e.startsAt ? repeatLabel(e.series.every, e.startsAt) : null);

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
/** This event's money: Ticket sales, Refunded, Orbit commission, Buyer fee you included and the fee on cancel or
 * date-change refunds (EVENT17: a moved date or place charges it on a live event too) (each above ₹0
 * only), then Earned, which they add up to. The ticket count goes once anything was refunded: the sales still hold those.
 * `m`: the host's row for it, or a lead's GET /events/:id/money; `plan` null (a lead's: no plan) leaves commission's note blank. */
type Earned = Pick<HostEventMoney, "salesPaise" | "refundedPaise" | "commissionPaise" | "includedPaise" | "earningsPaise" | "chargePaise">;
export function moneyRows(m: Earned | undefined, plan: FeePlan | null, tickets: number) {
  const x = m ?? { salesPaise: 0, refundedPaise: 0, commissionPaise: 0, includedPaise: 0, earningsPaise: 0, chargePaise: 0 };
  const charge = x.chargePaise ?? 0;
  const rows: MoneyRow[] = [
    { label: "Ticket sales", note: x.refundedPaise ? "" : `${count(tickets)} ticket${tickets === 1 ? "" : "s"}`, value: rupees(x.salesPaise), dim: false },
    { label: "Refunded", note: x.refundedPaise ? "" : "None yet", value: minus(x.refundedPaise), dim: !x.refundedPaise },
    { label: "Orbit commission", note: plan ? planLabel(plan) : "", value: minus(x.commissionPaise), dim: !x.commissionPaise },
  ];
  if (x.includedPaise > 0) rows.push({ label: "Buyer fee you included", note: "", value: minus(x.includedPaise), dim: false });
  if (charge > 0) rows.push({ label: "Fee on cancel or date-change refunds", note: "", value: minus(charge), dim: false });
  return { rows, earned: signed(x.earningsPaise) };
}

/** The payout line under Earned: Events' Payout status for this event ("Payout opens Mon 14 Dec"). */
export const payoutLine = (e: Pick<TeamEvent, "id" | "status">, money: HostMoney, now: number) =>
  payoutOf({ id: e.id, status: e.status } as EventRow, money, now).status;

/** A lead's line under Earned (GET /events/:id/money has no payouts): when it opens, and that an Admin asks for it. */
export function leadPayout(m: Pick<EventMoney, "earningsPaise" | "opensAt"> | undefined, status: TeamEvent["status"], now: number) {
  if (status === "cancelled") return "Cancelled";
  if (!m || m.earningsPaise <= 0) return "Nothing to pay out";
  if (m.opensAt && Date.parse(m.opensAt) > now) return `Payout opens ${indiaDay(m.opensAt)} · an Admin requests it`;
  return "Payout ready · an Admin requests it";
}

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

/** A hackathon's team size from its details, 1 to 10 where the host gave no number (`set`: they gave one); null on any
 * other event, which has no team tickets (APP23). */
export type EventTeam = TeamSize & { set: boolean };
export const teamOf = (e: { category: string | null; details?: EventDetails | null }): EventTeam | null =>
  e.category === "hackathons" ? { min: e.details?.teamMin ?? 1, max: e.details?.teamMax ?? 10, set: (e.details?.teamMin ?? e.details?.teamMax) !== undefined } : null;
const sizeWord = (s: TeamSize) => (s.min === s.max ? `${s.min}` : `${s.min} to ${s.max}`);
/** Under the Team ticket switch. */
export const teamTicketLine = (s: EventTeam) => `One booking is one team of ${sizeWord(s)}. The price is per person.${s.set ? "" : " Set your team size in Details."}`;
/** "Team of 2 to 4": a team ticket's row. */
export const teamLine = (s: TeamSize) => `Team of ${sizeWord(s)}`;

export type TicketDraft = { name: string; price: string; quantity: string; opens: string; closes: string; note: string; per: string; team: boolean };
/** The form as a ticket type is now (the boxes in India time), or blank for Add. */
export const ticketDraft = (t?: TicketType): TicketDraft => ({
  name: t?.name ?? "",
  price: t ? String(t.pricePaise / 100) : "",
  quantity: t?.quantity != null ? String(t.quantity) : "",
  opens: toBox(t?.salesStartAt ?? undefined),
  closes: toBox(t?.salesEndAt ?? undefined),
  note: t?.note ?? "",
  per: String(t?.perPersonLimit ?? 10),
  team: !!t?.team,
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
    name, pricePaise, quantity, salesStartAt: fromBox(d.opens) ?? null, salesEndAt: fromBox(d.closes) ?? null, note: d.note.trim() || null, perPersonLimit: per, team: d.team,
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
    team: d.team === was.team,
  };
  const changed = Object.fromEntries(Object.entries(all).filter(([k]) => !same[k as keyof typeof all]));
  if (!Object.keys(changed).length) return { why: "Nothing changed yet." };
  const r = EditTicketType.safeParse(changed);
  return r.success ? { body: r.data } : { why: fieldWhy(r.error) };
}

// ---------- Refunds ----------
/** Under the asks: who decides and till when, by the event's cut-off (EVENT21; none from an older API is 24 hours). */
export const refundRule = (hours: RefundCutoff = REFUND_CUTOFF_DEFAULT) =>
  `You decide for 3 days, and never in the last ${hours === 24 ? "24 hours" : hours === 168 ? "week" : REFUND_CUTOFF_WORDS[hours]} before the start. After that, Orbit does.`;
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

// ---------- Attendees and Door (WEB18, docs/context/web18-console-attendees-door.md) ----------
// The guest read (GET /hosts/:host/events/:id/guests, api/src/checkin.ts) as rows, and the door's rules from Event
// Partner (host/src/launch/door.ts), copied. A guest carries no ticket type, code or door point: B12's read will.
const HOUR = 3_600_000;
export const GUESTS_CAP = 500; // the API's one read, by name, no paging
export const SHOWN = 50; // rows before Show all
export type Mine = { id: string; before: number }; // let in on this visit, and the count Undo goes back to
export type Failure = { status: number; code?: string; message: string; guest?: DoorGuest };

/** "Meera", or "Guest" when the account has no name. */
export const nameOf = (g: Pick<DoorGuest, "name">) => g.name?.trim() || "Guest";
const ticketsWord = (n: number) => (n === 1 ? "1 ticket" : `${count(n)} tickets`);
/** "Not in yet", "1 of 2 in", "In". */
export const inWord = (g: Pick<DoorGuest, "quantity" | "admitted">) =>
  g.admitted === 0 ? "Not in yet" : g.admitted < g.quantity ? `${g.admitted} of ${g.quantity} in` : "In";
/** The first arrival's time ("8:35 PM"), with the day when it wasn't today ("Thu 10 Dec, 8:35 PM"); "" with nobody in. */
export function checkedInLine(g: Pick<DoorGuest, "admitted" | "checkedInAt">, now: number) {
  if (!g.admitted || !g.checkedInAt) return "";
  return istDay(Date.parse(g.checkedInAt)) === istDay(now) ? clock(g.checkedInAt) : when(g.checkedInAt);
}

/** "33 people · 24 in", counted in seats. */
export const peopleLine = (n: Pick<DoorGuests, "booked" | "in">) => `${count(n.booked)} ${n.booked === 1 ? "person" : "people"} · ${count(n.in)} in`;

export type PersonRow = { id: string; name: string; tickets: string; in: string; out: boolean; at: string; line: string; team: string };
/** Attendees' rows: Name (and their hackathon team), Tickets, In, Checked in; `line` is the phone's second line ("2 tickets · In · 8:35 PM"). */
export const peopleRows = (guests: readonly DoorGuest[], now: number): PersonRow[] =>
  guests.map((g) => {
    const at = checkedInLine(g, now);
    return { id: g.id, name: nameOf(g), tickets: count(g.quantity), in: inWord(g), out: g.admitted === 0, at, line: [ticketsWord(g.quantity), inWord(g), at].filter(Boolean).join(" · "), team: g.team?.name ?? "" };
  });

/** The read stopped at 500 bookings: more may be past it. */
export const capped = (guests: readonly unknown[]) => guests.length >= GUESTS_CAP;

/** Under the Door's figure: "In, of 33 · 9 still to come", with " · No connection" after a request that got no answer. */
export function countLine(n: Pick<DoorGuests, "booked" | "in">, offline: boolean) {
  const toCome = Math.max(0, n.booked - n.in);
  return `In, of ${count(n.booked)}${toCome ? ` · ${count(toCome)} still to come` : ""}${offline ? " · No connection" : ""}`;
}

/** Still to come: anyone with a seat still out, in the read's order (by name). */
export const stillToCome = (guests: readonly DoorGuest[]) => guests.filter((g) => g.admitted < g.quantity);
/** A Still to come row's line: "2 tickets", "2 tickets · 1 of 2 in"; a Find match with everyone in, "In at 8:35 PM".
 * Then who a fest's booker is bringing (APP18), as Find matches their names too. Never in the CSV: names aren't exported.
 * A hackathon team's (APP23): the team, and on its lead's the seats nobody has claimed, as those let nobody in. */
export const comingLine = (g: DoorGuest, now: number) => [inOrOut(g, now), g.team?.name, g.team?.lead && g.team.open > 0 && `${g.team.open} ${g.team.open === 1 ? "seat" : "seats"} not claimed: each teammate needs their own ticket`, g.names?.length && `with ${g.names.join(", ")}`].filter(Boolean).join(" · ");
function inOrOut(g: DoorGuest, now: number) {
  if (g.admitted >= g.quantity) {
    const at = checkedInLine(g, now);
    return at ? `In at ${at}` : "In";
  }
  return g.admitted ? `${ticketsWord(g.quantity)} · ${inWord(g)}` : ticketsWord(g.quantity);
}

export type LastRow = { id: string; name: string; what: string; undo: Mine | null };
/** Last in: this visit's, latest first, then the rest by when they came; five at most. A group says "× 2". */
export function lastIn(guests: readonly DoorGuest[], mine: readonly Mine[], now: number): LastRow[] {
  const byId = new Map(guests.map((g) => [g.id, g]));
  const here = mine.filter((m) => (byId.get(m.id)?.admitted ?? 0) > 0);
  const ids = new Set(here.map((m) => m.id));
  const rest = guests
    .filter((g) => g.admitted > 0 && g.checkedInAt && !ids.has(g.id))
    .sort((a, b) => Date.parse(b.checkedInAt!) - Date.parse(a.checkedInAt!));
  const row = (g: DoorGuest, m: Mine | null): LastRow => ({
    id: g.id,
    name: `${nameOf(g)}${g.admitted > 1 ? ` × ${g.admitted}` : ""}`,
    what: m ? "Just now · by you" : checkedInLine(g, now),
    undo: m,
  });
  return [...here.map((m) => row(byId.get(m.id)!, m)), ...rest.map((g) => row(g, null))].slice(0, 5);
}

/** Let in admits everyone still out on the ticket, from the count shown: a retry sends the same. */
export const admitBody = (g: DoorGuest) => ({ from: g.admitted, total: g.quantity });
/** Undo goes back to the count before this visit's Let in. */
export const undoBody = (g: DoorGuest, m: Mine) => ({ from: g.admitted, total: Math.min(m.before, g.admitted) });

/** The list and counts after a ticket came back fresh (a Let in, an Undo, another door's change): the row swapped, the
 * count moved by its seats. */
export function afterAdmit(d: DoorGuests, g: DoorGuest): DoorGuests {
  const old = d.guests.find((x) => x.id === g.id);
  return {
    guests: old ? d.guests.map((x) => (x.id === g.id ? g : x)) : [...d.guests, g],
    booked: d.booked,
    in: Math.max(0, d.in + g.admitted - (old?.admitted ?? 0)),
  };
}
export const afterUndo = afterAdmit;
/** A Find's rows into the list, with its counts. The rows and `in` come from the same read of the API, so the count is the
 * API's at that moment, whatever other doors did to rows the Find didn't return (moving `in` by the found rows alone
 * would miss those). A listed row another door changed stays stale until a full re-read; acting on it answers `changed`
 * or `already`, which re-reads. */
export const merged = (d: DoorGuests, found: DoorGuests): DoorGuests => {
  const fresh = new Map(found.guests.map((g) => [g.id, g]));
  const known = new Set(d.guests.map((g) => g.id));
  return { guests: [...d.guests.map((g) => fresh.get(g.id) ?? g), ...found.guests.filter((g) => !known.has(g.id))], booked: found.booked, in: found.in };
};

/** This visit's Let ins still standing after a fresh read: the guest is there and has more in than before it. */
export const pruneMine = (mine: readonly Mine[], guests: readonly DoorGuest[]) => {
  const byId = new Map(guests.map((g) => [g.id, g]));
  return mine.filter((m) => (byId.get(m.id)?.admitted ?? 0) > m.before);
};

/**
 * A Let in the API answered 200 without doing anything: the ticket was already all in (api/src/checkin.ts `stale`: a
 * count already at `total` is a retry's no-op, and keeps the first `checkedInAt`). From 0, not a retry of one that got no
 * answer, and checked in more than 5 seconds before it was sent: another door let them in, not this click.
 * ponytail: a group part-in (from > 0) finished at another door can't be told apart; it reads as ours.
 */
export const alreadyIn = (g: DoorGuest, from: number, retry: boolean, sentAt: number) =>
  from === 0 && !retry && !!g.checkedInAt && Date.parse(g.checkedInAt) < sentAt - 5_000;

/**
 * A Let in or Undo that failed, as the row shows it. Already in at another door (alreadyIn): "In at 8:10 PM", no pill.
 * Another door moved the count: the fresh guest. Cancelled or the door
 * shut: the API's line, no pill. A closed host: its line, the pill kept. Gone: reload. Anything else (no answer, a
 * server error) keeps the row as it was for a safe retry; no answer at all is " · No connection".
 */
export function afterFail(f: Failure, action: "admit" | "undo", now: number): { line: string; pill: boolean; guest?: DoorGuest; offline: boolean } {
  if (f.code === "already" && f.guest) return { line: comingLine(f.guest, now), pill: false, guest: f.guest, offline: false };
  if (f.code === "changed" && f.guest) return { line: "Changed at another door.", pill: true, guest: f.guest, offline: false };
  if (f.code === "cancelled" || f.code === "early" || f.code === "ended") return { line: f.message, pill: false, offline: false };
  if (f.code === "hostClosed") return { line: f.message, pill: true, offline: false };
  if (f.status === 404) return { line: "This ticket is gone. Reload.", pill: false, offline: false };
  return { line: action === "admit" ? "Couldn't let them in. Try again." : "Couldn't undo. Try again.", pill: true, offline: f.status === 0 };
}

/** Why the door is shut now, or null while check-in runs: 24 hours before the start to 3 hours after the end. */
export function doorState(e: Pick<TeamEvent, "status" | "startsAt" | "endsAt">, now: number) {
  if (e.status === "cancelled") return "This event is cancelled.";
  if (e.status === "draft" || !e.startsAt || !e.endsAt || now < Date.parse(e.startsAt) - DAY) return "Check-in opens 24 hours before the start.";
  return now > Date.parse(e.endsAt) + 3 * HOUR ? "Check-in for this event has closed." : null;
}

// ---------- Answers (EVENT18; ConsoleAnswers.dc.html) ----------
export const SAID = 5; // typed answers before Show all
/** What there is to show: every question asked now, and a stopped one while answers to it are kept. */
export const shownQuestions = (a: EventAnswers) => a.questions.filter((q) => !q.off || q.answered > 0);
export const hasAnswers = (a: EventAnswers) => a.questions.some((q) => q.answered > 0);
const answerWord = (kind: EventAnswers["questions"][number]["kind"], answer: string) => (kind !== "yesno" ? answer : answer === "yes" ? "Yes" : "No");

export type AnswerRow = {
  id: string;
  ask: string;
  line: string; // "54 of 58 bookings"
  counts: { label: string; n: string; pct: number }[] | null; // Pick one and Yes or no
  said: { id: string; text: string; name: string }[] | null; // Short answer, newest booking first
};
/** A stopped question counts only who answered, so it says "12 bookings · No longer asked". */
export const answerRows = (a: EventAnswers): AnswerRow[] =>
  shownQuestions(a).map((q) => ({
    id: q.id,
    ask: q.ask,
    line: `${q.off ? "" : `${count(q.answered)} of `}${count(q.asked)} ${q.asked === 1 ? "booking" : "bookings"}${q.off ? " · No longer asked" : ""}`,
    counts: q.kind === "text" ? null : q.counts.map((c) => ({ label: answerWord(q.kind, c.answer), n: count(c.n), pct: q.answered ? Math.round((c.n / q.answered) * 100) : 0 })),
    said: q.kind === "text" ? q.answers.map((x) => ({ id: x.bookingId, text: x.answer, name: nameOf(x) })) : null,
  }));

// ---------- Export CSV ----------
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "11 Dec 2026, 8:35 PM", India time. */
const csvTime = (at: string) => {
  const d = new Date(Date.parse(at) + 19_800_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${clock(at)}`;
};
/** One quoted cell. Names are typed by buyers: one starting = + - @, a tab or a return gets a ' so a spreadsheet never runs it. */
export const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
/** The answers the CSV goes out with; null: they didn't load and the event has questions, stopped ones too, so there's no file.
 * An API with QUESTIONS off sends no `questions`, which counts as none. */
export const csvAnswers = (e: Pick<TeamEvent, "questions">, read: EventAnswers | null): EventAnswers | null => read ?? (e.questions?.length ? null : { questions: [] });
/** The attendee list as CSV, with a BOM for Excel: Name, Tickets, In, Checked in, then a column a question (EVENT18),
 * joined on the booking and blank where it has no answer. */
export function csvOf(guests: readonly DoorGuest[], answers: EventAnswers) {
  const asked = shownQuestions(answers).map((q) => ({ ask: `${q.ask}${q.off ? " (no longer asked)" : ""}`, by: new Map(q.answers.map((a) => [a.bookingId, answerWord(q.kind, a.answer)])) }));
  const rows = [
    ["Name", "Tickets", "In", "Checked in", ...asked.map((q) => q.ask)],
    ...guests.map((g) => [nameOf(g), String(g.quantity), inWord(g), g.admitted && g.checkedInAt ? csvTime(g.checkedInAt) : "", ...asked.map((q) => q.by.get(g.id) ?? "")]),
  ];
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
