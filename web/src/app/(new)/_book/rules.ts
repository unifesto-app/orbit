import { couponPrice, type EventCard, type EventFees, type FeePlan, feeTerms, type MyTickets, oldEnough, type PayOrder, type PublicEvent, refundLine, refundWhy, untilWords } from "@orbit/contract";
import { timeUp } from "../../format.ts";
import { closedAt, dayOf, endWords, nextDate, ticketOf, where, whenLine, wordFor } from "../_event/rules.ts";
import { feesOf, review } from "./fee.ts";
import type { Asked } from "./names.ts";
import { bookOf, heldOf, type Tier } from "./tiers.ts";
import type { Says } from "./words.ts";

// How the Book page reads an event, and its sums, pure so booking.test.ts runs them on Node. Every day and hour is India's, and
// `now` is always passed in.

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** When it is, in one line: "Tomorrow, 8 to 10 PM", "Sat 16 Jan, 9 AM to 9 PM on Sunday", "On now, till 10 PM". */
export function whenOf(e: EventCard, now: number): string {
  const day = dayOf(e, now);
  if (day.moment === "onNow") return whenLine(day);
  const from = timeUp(e.startsAt), to = endWords(e, Date.parse(e.startsAt));
  const half = / [AP]M$/.exec(to)?.[0]; // said once when both have it: "8 to 10 PM"
  return `${cap(wordFor(e.startsAt, now).word)}, ${half && from.endsWith(half) ? from.slice(0, -half.length) : from} to ${to}`;
}

/** Why nothing can be booked, and the ways on. `dim`: it's off for good, and `when` says so in the day's place. */
export type Shut = Says & { see?: { slug: string; day: string }; explore?: true; dim?: true; when?: string };

/** The page with nothing to book: too young for it, cancelled, over, sold out, closed or not open yet; null when it can be
 * booked. `host`: what else its host has coming, for their next date. `none`: no type of it can be picked after all.
 * `young`: for an 18+ or 21+ event, "unknown" when their account has no date of birth. */
export function shutOf(e: PublicEvent, host: readonly EventCard[], { young, none }: { young: boolean | "unknown"; none: boolean }, now: number): Shut | null {
  const t = ticketOf(e, now);
  const next = nextDate(e, host, now);
  const then = next ? { line: `${next.lead} ${next.day.replaceAll(" ", "\u00a0")}.`, see: { slug: next.slug, day: next.day } } : { line: "" };
  if (!t) {
    const off = e.status === "cancelled";
    return { title: refundWhy(off ? "cancelled" : "ended").slice(0, -1), ...then, dim: true, when: off ? "Cancelled" : "Ended" };
  }
  if (young) return { title: `For people ${e.minAge} and over`, line: young === "unknown" ? "" : `Your account says you’re under ${e.minAge}.`, explore: true };
  const book = e.tiers.some((x) => x.pricePaise > 0) ? "Booking" : "Registration";
  switch (t.act.kind) {
    case "book":
      return none ? { title: "This event is sold out", ...then } : null;
    case "opens": {
      const first = Math.min(...e.tiers.flatMap((x) => (x.salesStartAt && Date.parse(x.salesStartAt) > now && (x.left === null || x.left > 0) ? [Date.parse(x.salesStartAt)] : [])));
      // Nobody is told once it has started (the API's savedEventOpens), so then it isn't promised
      return { title: `${book} isn’t open yet`, line: `It opens ${untilWords(new Date(first))}.${first < Date.parse(e.startsAt) ? " Save the event, and we’ll tell you." : ""}` };
    }
    case "waitlist": // joined on the event's own page
      return { title: "This event is sold out", ...then };
    default: {
      const at = t.big === "Sold out" ? null : closedAt(e.tiers, now);
      return { title: at === null ? "This event is sold out" : `${book} closed${at && ` ${at}`}`, ...then };
    }
  }
}

/** Everything the page shows of an event, as it stands for whoever is here. Read with the page, and again once an answer says
 * it has changed. */
export type Reading = {
  e: { id: string; slug: string; title: string; when: string; where: string; photo: string | null; poster: string | null; tone: string | null };
  tiers: Tier[];
  fees: EventFees | null;
  aged: 18 | 21 | null;
  askNames: boolean;
  questions: Asked[];
  coupons: boolean;
  host: string;
  refunds: string | null;
  shut: Shut | null;
};
/** Null when a paid ticket's fee isn't known: a total is never guessed. `mine`: their tickets, null when they can't be read.
 * `hosts`: what else its host has coming, asked for only when there's nothing to book. */
export async function readingOf(e: PublicEvent, dob: string | null, mine: MyTickets | null, hosts: () => Promise<readonly EventCard[]>, now: number): Promise<Reading | null> {
  const fees = feesOf(e);
  if (!fees && e.tiers.some((t) => t.pricePaise > 0)) return null;
  const { open, tiers } = bookOf(e, now, mine ? heldOf(mine, e.id) : {});
  const young = !!e.minAge && !oldEnough(dob, e.minAge, now) && (dob ? true : "unknown"); // as the API would refuse it
  const none = tiers.every((t) => t.off && !t.held);
  return {
    e: { id: e.id, slug: e.slug, title: e.title, when: whenOf(e, now), where: where(e.place), photo: e.wide, poster: e.poster, tone: e.tone },
    tiers, fees, aged: e.minAge, askNames: !!e.askNames, questions: e.questions ?? [], coupons: !!e.coupons, host: e.host.name,
    refunds: refundLine(e, e.host.name, now),
    shut: open && !young && !none ? null : shutOf(e, await hosts(), { young, none }, now),
  };
}

// ---------- The sum ----------

/** A code that's on. `offPaise`: what it takes off each ticket, when it isn't a percent. */
export type Off = { code: string; percent: number | null; offPaise: number };
export const offOf = (b: PayOrder["breakdown"], n: number): Off | null => (b.coupon ? { code: b.coupon.code, percent: b.coupon.percent, offPaise: b.coupon.offPaise / n } : null);

/** What `n` of a type come to, by the contract's own maths, as the API's order runs it: Pay only ever opens checkout when the
 * order comes to the same. */
export function sumsOf(unitPaise: number, n: number, fees: EventFees, off: Off | null): PayOrder["breakdown"] {
  const unit = off ? couponPrice(unitPaise, off) : unitPaise;
  const t = feeTerms(unit, n, fees.feePlan, fees.feeIncluded);
  const offPaise = (unitPaise - unit) * n;
  return {
    pricePaise: t.pricePaise, feePaise: t.feeIncluded ? 0 : t.buyerFeePaise, feeIncluded: t.feeIncluded, amountPaise: t.amountPaise,
    ...(off && { fullPaise: unitPaise * n, coupon: { code: off.code, offPaise, percent: off.percent } }),
  };
}

export type Sum = { full: number; unit: number; off: { code: string; note: string; paise: number } | null; fee: { note: string; paise: number | null }; total: number };
/** The sum's three rows and its total. The fee's note is its percent only where that is exactly the fee. */
export function sumOf(b: PayOrder["breakdown"], n: number, plan?: FeePlan): Sum {
  const r = review({ amountPaise: b.amountPaise, breakdown: b }, n, plan);
  const c = r.coupon;
  return {
    full: r.full, unit: r.unit, total: r.total,
    off: c && { code: c.code, note: r.total === 0 ? "All of it" : c.percent ? `${c.percent}% off` : (c.math ?? ""), paise: c.offPaise },
    fee: r.total === 0 ? { note: "", paise: null } : b.feeIncluded ? { note: "Nothing on top", paise: null } : { note: r.pct !== null ? `${r.pct}%` : "", paise: r.fee },
  };
}

/** "3%": the fee with nothing picked yet. */
export const feeRate = (fees: EventFees) => `${feeTerms(10_000, 1, fees.feePlan, false).buyerFeeBps / 100}%`;
