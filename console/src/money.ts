// Console Money's words and numbers (WEB20, plan F42 B43; docs/context/web20-console-money.md, boards Money.dc.html,
// MoneyNoBank, MoneyChecking, MoneySign, Agreement.dc.html, Takes 6, 12, 17 and 19): worked out here so they can be
// tested without a browser. The pages read; these only shape.
import {
  bankName, FEE_PLANS, type FeePlan, feeTerms, type HostAgreement, type HostEventMoney, type HostMoney, type HostPayout, type HostStats,
  HOST_AGREEMENT, indiaDay, type Paper, type PayoutAccount, SetPayoutAccount,
} from "@orbit/contract";
import { count, istDay, readyEvents, rupees, when } from "./home.ts";

// ---------- Small words ----------
export const accountLine = (a: PayoutAccount) => `${a.bankName} ••${a.last4}`;
const to = (a: PayoutAccount | null) => (a ? ` to ${accountLine(a)}` : "");
// "on its way to HDFC Bank ••4821" names the account only once it's verified: a replaced one may not be where it goes.
const onItsWay = (a: PayoutAccount | null) => `on its way${a?.state === "verified" ? to(a) : ""}`;
const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
// "Asked today" or "Asked Mon 7 Dec", India days.
const asked = (at: string, now: number) => `Asked ${istDay(Date.parse(at)) === istDay(now) ? "today" : indiaDay(at)}`;
const minus = (paise: number) => `−${rupees(paise)}`;
const signed = (paise: number) => (paise < 0 ? minus(-paise) : rupees(paise));
// "A", "A and B", "A, B and C".
const and = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

// ---------- What stops an ask (Take 12), bank first, then the agreement ----------
export type Block = { title: string; line: string; act: { label: string; bank: true } | { label: string; href: string } | null };
// The agreement read, or its 409 (cantFill, ownerLeaving, tryAgain): the API's words, and whether the reader is the owner
// (from /me). A 409 is a block, not a failed page.
export type AgreementRead = HostAgreement | { stuck: string; owner: boolean };

export function blocks(m: HostMoney, ag: AgreementRead, host: string): Block[] {
  const out: Block[] = [];
  const a = m.account;
  if (!a) out.push({ title: "Add where you get paid", line: "Orbit checks it within 72 hours, then you can ask.", act: { label: "Add bank account", bank: true } });
  else if (a.state === "checking")
    out.push({
      title: "Your bank account is being checked",
      line: `${accountLine(a)}. You can ask once it’s verified${a.until ? `, by ${indiaDay(a.until)}` : ""}.`,
      act: null,
    });
  else if (a.state === "rejected") out.push({ title: "Your bank account wasn’t accepted", line: a.reason ?? "", act: { label: "Replace", bank: true } });
  if ("stuck" in ag)
    out.push({ title: ag.owner ? "Sign Orbit’s host agreement" : "Orbit’s host agreement isn’t signed yet", line: ag.stuck, act: null });
  else if (!ag.current) {
    const href = `/${host}/money/agreement`;
    out.push(
      ag.owner
        ? { title: "Sign Orbit’s host agreement", line: "Payouts wait till you do.", act: { label: "Read and sign", href } }
        : { title: "Orbit’s host agreement isn’t signed yet", line: "Payouts wait till the owner signs it.", act: { label: "Read it", href } },
    );
  }
  return out;
}

// ---------- Cancel and date-change charges (B50, EVENT17; Take 20) ----------
// The API's numbers: an event's chargePaise is already off its earnings; heldPaise came off money ready now; owesPaise
// is what that didn't cover, off what opens next. APIs before B50 send none of them: 0.
const chargeOf = (e: HostEventMoney) => e.chargePaise ?? 0;
const rawOf = (e: HostEventMoney) => e.earningsPaise - e.paidOutPaise - e.requestedPaise;

// The API's hold is for good: a charged event stays below 0, and heldPaise stays on after the asks that covered it
// (what they left behind on their events). So the words say only what an ask now newly holds: the API's newHeldPaise
// (API29), for heldFor (`for`), as that ask's payout then records it. `per`: that, spread over the free due events
// newest first (the API's order), each at most what its shown availablePaise is below its own; `paise` is their sum, so
// never more than came off what's ready (a hold on an event with an ask open isn't).
// APIs before API29 send neither, and it's guessed as before: heldPaise less what's left on the free due events an
// earlier ask already saw (one with a payout, or open by the host's latest ask: an ask takes all of ready, so what's left
// on them is the hold the ask was already less), spread over the other free due events, for chargedFor's events.
// ponytail: the guess under-reports after a per-event ask (the apps) or one for less than ready, and (N3) chargedFor
// orders charges by endsAt, not by when the cancel came. Both go with this branch once API29 is deployed everywhere.
export function newHold(m: HostMoney, now: number) {
  const free = m.events.filter((e) => e.requestedPaise === 0 && !!e.opensAt && Date.parse(e.opensAt) <= now);
  const spreadOn = (es: HostEventMoney[], paise: number) => {
    const per = new Map<string, number>();
    let rest = paise;
    for (const e of es.sort((a, b) => Date.parse(b.opensAt!) - Date.parse(a.opensAt!))) {
      const take = Math.min(rest, Math.max(0, rawOf(e) - e.availablePaise));
      if (take > 0) per.set(e.eventId, take);
      rest -= take;
    }
    return per;
  };
  if (m.newHeldPaise !== undefined) {
    const per = spreadOn(free, m.newHeldPaise);
    const paise = sum([...per.values()], (x) => x);
    return { paise, per, for: paise > 0 ? m.events.filter((e) => m.heldFor?.includes(e.eventId)) : [] };
  }
  // An ask is a payout on money already open when it was asked: staff paying an event early isn't the host's ask.
  const opensOf = new Map(m.events.map((e) => [e.eventId, e.opensAt]));
  const asks = m.payouts.filter((p) => {
    if (p.status === "cancelled") return false;
    const o = p.eventId === null ? undefined : opensOf.get(p.eventId);
    return !o || Date.parse(o) <= Date.parse(p.askedAt);
  });
  const lastAsk = Math.max(-Infinity, ...asks.map((p) => Date.parse(p.askedAt)));
  // An event whose ask was cancelled at or after the last ask is free again: what's left on it isn't that ask's.
  const freed = new Set(m.payouts.filter((p) => p.status === "cancelled" && Date.parse(p.at) >= lastAsk).map((p) => p.eventId));
  const seen = (e: HostEventMoney) => e.paidOutPaise > 0 || (Date.parse(e.opensAt!) <= lastAsk && !freed.has(e.eventId));
  const paise = Math.max(0, (m.heldPaise ?? 0) - sum(free.filter(seen), (e) => Math.max(0, rawOf(e))));
  return { paise, per: spreadOn(free.filter((e) => !seen(e)), paise), for: chargedFor(m, paise) };
}
// The charged events a hold or debt of `target` is for: charged events still below 0 (an event's own refunds after a
// payout aren't owed, as booksOf has it), newest first, till what they owe reaches it. Older ones are settled. Since
// API29 only for what the API doesn't name: what's owed past the ready money (the owe ring) and the hold standing from
// earlier asks ("Held for …").
const chargedFor = (m: HostMoney, target: number) => {
  const out: HostEventMoney[] = [];
  let got = 0;
  for (const e of m.events.filter((e) => chargeOf(e) > 0 && rawOf(e) < 0).sort((a, b) => Date.parse(b.endsAt ?? "") - Date.parse(a.endsAt ?? ""))) {
    if (got >= target) break;
    out.push(e);
    got += Math.min(chargeOf(e), -rawOf(e));
  }
  return out;
};
// " for Sunday Jam", " for 2 events".
const forWhom = (o: HostEventMoney[]) => (o.length === 1 ? ` for ${o[0].eventTitle}` : o.length > 1 ? ` for ${count(o.length)} events` : "");
// The soonest event still to open with money in it.
const nextOpen = (m: HostMoney, now: number) =>
  m.events
    .filter((e) => e.availablePaise > 0 && e.opensAt && Date.parse(e.opensAt) > now)
    .sort((a, b) => Date.parse(a.opensAt!) - Date.parse(b.opensAt!))[0];

// ---------- The hero ----------
// `owe`: the amount is what the host owes Orbit, in the owe colour.
export type Hero = { amount: string; line: string; owe?: true; ask: { amountPaise: number; title: string; from: string } | null };

// `ask`: the confirm's words when Request payout can show (money ready, nothing blocking).
export function hero(m: HostMoney, blocked: boolean, now: number): Hero {
  const ready = m.readyPaise ?? 0;
  const owes = m.owesPaise ?? 0;
  if (owes > 0) {
    // Ready is 0 then: nothing to ask.
    const n = nextOpen(m, now);
    return { amount: minus(owes), line: `You owe Orbit · comes off what ${n ? `opens ${indiaDay(n.opensAt!)}` : "you earn next"}`, owe: true, ask: null };
  }
  if (ready > 0) {
    const ready1 = readyEvents(m, now);
    const hold = newHold(m, now);
    const less = hold.paise > 0 ? `less ${rupees(hold.paise)}${forWhom(hold.for)}` : "";
    // The events this ask is from: the ready ones, and any the new hold swallowed whole.
    const from = [...ready1, ...m.events.filter((e) => hold.per.has(e.eventId) && !ready1.includes(e))];
    const one = from.length === 1 ? `${from[0].eventTitle}${from[0].endsAt ? `, ${indiaDay(from[0].endsAt)}` : ""}` : "";
    const which = one
      ? less ? `${one}, ${less}.` : (m.heldPaise ?? 0) > 0 ? `${one}.` : `All of ${one}.`
      : from.length > 1 ? `From ${count(from.length)} events${less ? `, ${less}` : ""}.` : "";
    return {
      amount: rupees(ready),
      line: `Ready to ask${less ? `, ${less}` : ""}${m.account ? `,${to(m.account)}` : ""}`,
      ask:
        blocked || !m.account
          ? null
          : { amountPaise: ready, title: `Ask for ${rupees(ready)}${to(m.account)}?`, from: [which, "Orbit pays by bank transfer and sends you the UTR."].filter(Boolean).join(" ") },
    };
  }
  const open = m.payouts.filter((p) => p.status === "requested");
  if (open.length > 0) {
    const latest = open.reduce((a, b) => (Date.parse(b.askedAt) > Date.parse(a.askedAt) ? b : a));
    return { amount: rupees(sum(open, (p) => p.amountPaise)), line: `${asked(latest.askedAt, now)}, ${onItsWay(m.account)}`, ask: null };
  }
  const next = nextOpen(m, now)?.opensAt;
  return { amount: rupees(0), line: `Nothing to ask yet${next ? ` · next opens ${indiaDay(next)}` : ""}`, ask: null };
}

// ---------- Where your money is ----------
// From the API's clamped per-event numbers: an event's availablePaise is never below 0, so a refund after its payout
// isn't a debt here and the parts always add up to what's available. A charge the ready money didn't cover (B50) is:
// "You owe Orbit", a part with no bar (it's not money the host has), and the other parts add up to Available plus it.
// So Available = earnings − paid out whenever no event's own refunds came after its payout.
export type Swatch = "bank" | "asked" | "ready" | "later" | "owe";
export type Part = { key: Swatch; paise: number; amount: string; label: string };

export function split(m: HostMoney) {
  const earnings = sum(m.events, (e) => e.earningsPaise);
  const bank = sum(m.events, (e) => e.paidOutPaise);
  const askedP = sum(m.events, (e) => e.requestedPaise);
  const ready = m.readyPaise ?? 0;
  const later = Math.max(0, sum(m.events, (e) => e.availablePaise) - ready);
  const owes = m.owesPaise ?? 0;
  const parts: Part[] = (
    [
      ["bank", bank, "In your bank"],
      ["asked", askedP, "Asked, on its way"],
      ["ready", ready, "Ready to ask"],
      ["later", later, "Opens after each event"],
      ["owe", owes, "You owe Orbit"],
    ] as const
  )
    .filter(([, paise]) => paise > 0)
    .map(([key, paise, label]) => ({ key, paise, amount: key === "owe" ? minus(paise) : rupees(paise), label }));
  return { earnings: signed(earnings), available: askedP + ready + later - owes, owes, parts, label: parts.map((p) => `${p.amount} ${p.label[0].toLowerCase()}${p.label.slice(1)}`).join(", ") };
}

// ---------- By event ----------
export type EventLine = { id: string; title: string; when: string; earned: string; state: string; sw: Swatch | null };
export const EVENTS_SHOWN = 10;

const latestOf = (ps: HostPayout[], at: (p: HostPayout) => string) =>
  ps.reduce<HostPayout | null>((a, b) => (!a || Date.parse(at(b)) > Date.parse(at(a)) ? b : a), null);

export function byEvent(m: HostMoney, now: number): EventLine[] {
  const owes = m.owesPaise ?? 0;
  const next = owes > 0 ? nextOpen(m, now) : undefined;
  const hold = newHold(m, now);
  // The charged events whose fee is still taking something (owed, or newly held): the owe ring, pinned first. The newly
  // held ones are the API's (API29); which are owed past the ready money it doesn't say: chargedFor.
  const current = m.newHeldPaise === undefined ? chargedFor(m, owes + hold.paise) : [...new Set([...hold.for, ...chargedFor(m, owes)])];
  const held = chargedFor(m, owes + (m.heldPaise ?? 0));
  const rows = m.events
    .filter((e) => e.earningsPaise > 0 || e.paidOutPaise > 0 || e.requestedPaise > 0 || chargeOf(e) > 0)
    .map((e: HostEventMoney) => {
      const mine = m.payouts.filter((p) => p.eventId === e.eventId);
      const opens = e.opensAt ? Date.parse(e.opensAt) : null;
      let state = "Nothing to pay out";
      let sw: Swatch | null = null;
      let rank = 4;
      let key = -(e.endsAt ? Date.parse(e.endsAt) : 0);
      const due = opens !== null && opens <= now;
      if (e.requestedPaise > 0) {
        const p = latestOf(mine.filter((p) => p.status === "requested"), (p) => p.askedAt);
        [state, sw, rank] = [p ? asked(p.askedAt, now) : "Asked", "asked", 1];
      } else if (chargeOf(e) > 0 && e.earningsPaise <= 0 && e.paidOutPaise === 0)
        [state, rank] = [`${e.cancelledAs === "orbit" ? "Cancelled by Orbit" : e.cancelledAs === "host" ? "Cancelled" : "Refunds after a date or place change"} · Orbit’s fee`, 3];
      else if ((hold.per.get(e.eventId) ?? 0) > 0 && e.availablePaise > 0) [state, sw, rank] = [`Ready, less ${rupees(hold.per.get(e.eventId)!)}`, "ready", 0];
      // Swallowed whole by the hold, new or kept from before: nothing of it is ready.
      else if ((m.heldPaise ?? 0) > 0 && due && e.paidOutPaise === 0 && e.availablePaise === 0 && rawOf(e) > 0)
        [state, rank] = [`Held${forWhom(hold.per.has(e.eventId) ? current : held)}`, 0];
      else if (e.availablePaise > 0 && (opens === null || opens <= now)) [state, sw, rank] = ["Ready to ask", "ready", 0];
      // Paid with nothing left (early by staff too): in the bank, not "Opens".
      else if (e.paidOutPaise > 0 && e.availablePaise === 0) {
        const p = latestOf(mine.filter((p) => p.status === "paid"), (p) => p.at);
        [state, sw, rank, key] = [p ? `In your bank, ${indiaDay(p.at)}` : "In your bank", "bank", 3, p ? -Date.parse(p.at) : key];
      }
      else if (opens !== null && opens > now) {
        // What's owed comes off the next to open: as much of it as that event has.
        const less = e === next ? `, less ${rupees(Math.min(owes, e.availablePaise))}` : "";
        [state, sw, rank, key] = [`Opens ${indiaDay(e.opensAt!)}${less}`, "later", 2, opens];
      }
      if (current.includes(e)) [sw, rank] = ["owe", -1];
      const end = e.endsAt;
      const whenWord = end ? (istDay(Date.parse(end)) === istDay(now) ? "Tonight" : indiaDay(end)) : "";
      return { row: { id: e.eventId, title: e.eventTitle, when: whenWord, earned: signed(e.earningsPaise), state, sw }, rank, key };
    });
  return rows.sort((a, b) => a.rank - b.rank || a.key - b.key).map((r) => r.row);
}

// Show older's words for what's under the first `shown`: "Show 19 older, all paid" when every one is in the bank.
export function olderWords(rest: { sw: Swatch | null }[], allPaid = rest.every((r) => r.sw === "bank")) {
  return rest.length ? `Show ${count(rest.length)} older${allPaid ? ", all paid" : ""}` : "";
}

// ---------- Payouts ----------
export type PayoutLine = { id: string; amount: string; from: string; state: string; sub: string; sw: Swatch | null };
export const PAYOUTS_SHOWN = 4;

// Newest first; the payouts of one ask (B8: one per event it took from) as one row. A paid ask whose parts went in
// different transfers keeps a row per UTR, so no UTR is hidden.
export function payouts(m: HostMoney, now: number): PayoutLine[] {
  const groups = new Map<string, HostPayout[]>();
  for (const p of [...m.payouts].sort((a, b) => Date.parse(b.askedAt) - Date.parse(a.askedAt))) {
    const k = `${p.askedAt}|${p.status}|${p.status === "paid" ? p.utr : ""}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.values()].map((ps) => {
    const p = ps[0];
    const titles = [...new Set(ps.map((x) => x.eventTitle).filter((t): t is string => !!t))];
    const [state, sub, sw]: [string, string, Swatch | null] =
      p.status === "requested"
        ? [`${asked(p.askedAt, now)}, ${onItsWay(m.account)}`, "UTR once it’s sent", "asked"]
        : p.status === "paid"
          ? [`Sent ${indiaDay(p.at)}${to(m.account)}`, p.utr ? `UTR ${p.utr}` : "", "bank"]
          : [`Cancelled ${indiaDay(p.at)}`, p.reason ?? "", null];
    // What the ask newly held back for a charge (API29, on its first payout): "Late Night Laughs, less ₹179.10 for Sunday
    // Jam"; slot money's, with no title, "Less ₹60 for …". A cancelled one held nothing (the next ask says it again), and
    // an older API's payouts have no heldPaise: nothing said.
    const held = p.status === "cancelled" ? 0 : sum(ps, (x) => x.heldPaise);
    const less = held > 0 ? `less ${rupees(held)}${forWhom(m.events.filter((e) => ps.some((x) => x.heldFor.includes(e.eventId))))}` : "";
    const from = titles.length ? [and(titles), less].filter(Boolean).join(", ") : less.replace("less", "Less");
    return { id: p.id, amount: rupees(sum(ps, (x) => x.amountPaise)), from, state, sub, sw };
  });
}

// ---------- Earned a week ----------
// The last 8 of stats.weeks, oldest first, as bars in a 600 × 150 box (the board's); null when every week is 0.
export function weekly(stats: HostStats) {
  const weeks = stats.weeks.slice(-8);
  if (weeks.every((w) => w.earningsPaise <= 0)) return null;
  const hi = Math.max(...weeks.map((w) => w.earningsPaise));
  const bars = weeks
    .map((w, i) => {
      const h = (Math.max(0, w.earningsPaise) / hi) * 140;
      return `M${i * 75 + 14},${(150 - h).toFixed(1)}h47v${h.toFixed(1)}h-47Z`;
    })
    .join(" ");
  const dayMonth = (d: string) => indiaDay(`${d}T12:00:00Z`).split(" ").slice(1).join(" "); // "19 Oct"
  return {
    bars,
    first: `Week of ${dayMonth(weeks[0].from)}`,
    mid: dayMonth(weeks[Math.floor(weeks.length / 2)].from),
    label: `Earned a week over the last ${weeks.length} weeks, ${rupees(sum(weeks, (w) => w.earningsPaise))} in all`,
  };
}

// ---------- How it adds up ----------
export type Line = { label: string; value: string; note?: string; minus?: true; total?: true };

// "5% from buyers, 0% from you", from the plan's own numbers.
export const planLabel = (plan: FeePlan) => {
  const t = feeTerms(120_000, 1, plan, false);
  return `${t.buyerFeeBps / 100}% from buyers, ${t.commissionBps / 100}% from you`;
};

export function statement(m: HostMoney): Line[] {
  const e = m.events;
  const earnings = sum(e, (x) => x.earningsPaise);
  const paidOut = sum(e, (x) => x.paidOutPaise);
  const included = sum(e, (x) => x.includedPaise);
  const paid = m.payouts.filter((p) => p.status === "paid").length;
  const { parts, available, owes } = split(m);
  const part = (k: Swatch) => parts.find((p) => p.key === k)?.amount;
  const left = [
    part("asked") && `${part("asked")} asked`,
    part("ready") && `${part("ready")} ready`,
    part("later") && `${part("later")} opens after each event`,
    owes > 0 && `less ${rupees(owes)} you owe`,
  ].filter(Boolean);
  const charged = e.filter((x) => chargeOf(x) > 0);
  const lines: (Line | false)[] = [
    { label: "Ticket sales", value: rupees(sum(e, (x) => x.salesPaise)) },
    { label: "Commission", value: minus(sum(e, (x) => x.commissionPaise)), note: `You’re on ${planLabel(m.plan)}`, minus: true },
    (included > 0 || m.feeIncluded) && { label: "Buyer fee you included", value: minus(included), minus: true },
    { label: "Refunded", value: minus(sum(e, (x) => x.refundedPaise)), minus: true },
    // WEB19's event Overview row's label. Its note names the events, or counts 3 or more.
    charged.length > 0 && {
      label: "Fee on cancel or date-change refunds",
      value: minus(sum(charged, chargeOf)),
      note: charged.length > 2 ? `${count(charged.length)} events` : and(charged.map((x) => x.eventTitle)),
      minus: true,
    },
    { label: "Your earnings", value: signed(earnings), total: true },
    {
      label: "Paid out",
      value: minus(paidOut),
      minus: true,
      ...(paid > 0 ? { note: `${count(paid)} payout${paid === 1 ? "" : "s"}${to(m.account)}` } : {}),
    },
    { label: "Available", value: signed(available), total: true, ...(left.length > 0 ? { note: left.join(", ") } : {}) },
  ];
  return lines.filter((l): l is Line => !!l);
}

// ---------- Where you get paid ----------
export function accountRow(a: PayoutAccount | null) {
  if (!a) return { line: "Not added yet", state: "A bank account or UPI ID", act: "Add" };
  const state =
    a.state === "verified"
      ? `Verified · ${a.holder}`
      : a.state === "checking"
        ? `Checking${a.until ? `, by ${indiaDay(a.until)}` : ""} · ${a.holder}`
        : `Not accepted${a.reason ? ` · ${a.reason}` : ""}`;
  return { line: accountLine(a), state, act: "Replace" };
}

// ---------- Fee plan ----------
export function plans(mine: FeePlan) {
  return (Object.keys(FEE_PLANS) as FeePlan[]).map((id) => {
    const t = feeTerms(120_000, 1, id, false);
    return {
      id,
      label: planLabel(id),
      note: `On ${rupees(t.pricePaise)}: buyers pay ${rupees(t.amountPaise)}, you keep ${rupees(t.pricePaise - t.commissionPaise)}`,
      mine: id === mine,
    };
  });
}

// ---------- The bank form (Event Partner's Bank.dc.html) ----------
export type BankKind = "bank" | "upi";
export type BankFields = { holder: string; account: string; again: string; ifsc: string; upi: string };
const UPI = /^[\w.-]{2,}@[a-z0-9]{2,}$/i;
export const BANK_OK = "Orbit checks it within 72 hours, and payouts wait till then. Every Admin gets an email.";

// The first problem (an empty field isn't one yet), the Bank row, the submit pill's words, and SetPayoutAccount's shape.
export function bankForm(kind: BankKind, f: BankFields, replacing: boolean) {
  const account = f.account.replace(/\s/g, "");
  const again = f.again.replace(/\s/g, "");
  const ifsc = f.ifsc.replace(/\s/g, "").toUpperCase();
  const upi = f.upi.trim();
  const holder = f.holder.trim();
  const ifscOk = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc);
  // A holder is checked once typed (a UPI ID's is optional, but 1 character the API refuses too).
  const problem =
    holder && holder.length < 2
      ? "Add the name the bank has."
      : kind === "upi"
        ? upi && !UPI.test(upi)
          ? "A UPI ID reads like name@bank."
          : ""
        : account && !/^\d{9,18}$/.test(account)
          ? "An account number is 9 to 18 digits."
          : again && again !== account
            ? "The two account numbers don’t match."
            : ifsc && !ifscOk
              ? "An IFSC is 11 characters, like HDFC0001234."
              : "";
  const input = kind === "upi" ? { upi, ...(holder ? { holder } : {}) } : { holder, account, ifsc };
  // The contract's own check too, so the pill never turns on for what the action would refuse.
  const ok = !problem && (kind === "upi" ? !!upi : !!(holder.length >= 2 && account && again && ifscOk)) && SetPayoutAccount.safeParse(input).success;
  const target = kind === "upi" ? `UPI · ${upi.split("@")[1] ?? ""}` : `${bankName(ifsc).replace(" Bank", "")} ••${account.slice(-4)}`;
  return {
    ok,
    says: problem || BANK_OK,
    warn: !!problem,
    bank: ifscOk ? bankName(ifsc) : null,
    label: ok ? (replacing ? `Replace with ${target}` : `Add ${target}`) : replacing ? "Replace" : "Add",
    input,
  };
}

// ---------- The host agreement ----------
// sign: the owner, with a paper to sign. waiting: not current, someone else signs (or nothing to sign yet). signed: current.
export type AgreementView = "sign" | "waiting" | "signed";
export const agreementView = (ag: HostAgreement): AgreementView => (ag.current ? "signed" : ag.owner && ag.paper ? "sign" : "waiting");

// The aside's rows: "Signed by" (the owner only, with the signed paper's name) and "On"; "Signing as" while signing.
export function agreementRows(ag: HostAgreement, hostName: string, typedName: string | null): [string, string][] {
  const view = agreementView(ag);
  if (view === "sign") return [["Signing as", `Owner, ${hostName}`]];
  if (view === "signed" && ag.signed)
    return [...(ag.owner && typedName ? [["Signed by", `${typedName}, Owner`] as [string, string]] : []), ["On", when(ag.signed.signedAt)]];
  return [];
}

// The article with no paper to read: the signed version and its day, or nothing.
export const signedLine = (ag: HostAgreement) => (ag.signed ? `Signed version ${ag.signed.version} on ${indiaDay(ag.signed.signedAt)}.` : "");

// The sign pill: Get the code once the name has 2 characters; Sign once the code has 6 digits too.
export const signStep = (name: string, code: string, sent: boolean) => {
  const named = name.trim().length >= 2;
  return sent ? { label: "Sign", ready: named && /^\d{6}$/.test(code) } : { label: "Get the code", ready: named };
};

// The owner's signed host agreement for this host: the newest of /me/papers (newest first) for it, signed.
export const signedOf = (papers: readonly Paper[], host: string) =>
  papers.find((p) => p.slug === HOST_AGREEMENT && p.host?.id === host && p.signedAt) ?? null;

// The version the header names: the signed one in the signed view, else the latest.
export const shownVersion = (ag: HostAgreement) => (ag.current && ag.signed ? ag.signed.version : ag.version);
