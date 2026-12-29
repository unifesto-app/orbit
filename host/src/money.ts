// The money rules both host apps share (Money flow; fees per the owner, 25 Nov 2026): rupees as they're written, the
// fee plans, the two-part price, the bank account and amount forms, and the payout and agreement sheets' rules. Station
// builds a venue's numbers on these per booking (src/station/money.ts), Launch a host's per event (src/launch/money.ts).
// Pure, so money.test.ts runs on Node.
// - Each host picks one of two fee plans, from day one with no intro months: 3% from the buyer + 2% commission from the
//   host, or 5% from the buyer + 0% from the host. With the fee on top Orbit keeps ₹60 on ₹1,200 either way; with it
//   included a little less (₹58.25 on 3+2, ₹57.14 on 5+0).
// - Two parts on every paid sale, worked by @orbit/contract's feeTerms, as the API charges them: the plan's buyer fee
//   with no cap, on top of the price, or carved out of it (price × b ÷ (1 + b)) where staff set the host to include it;
//   and the plan's commission out of the host's sales, on what's left after an included fee (decision 19). A refund
//   hands the commission back; an included fee stays the host's cost and the buyer gets the whole price (decision 13).
//   Amounts round half up to the paisa, in whole paise.
// - A bank account (holder, 9 to 18 digits and an IFSC, or a UPI ID) starts Checking for 72 hours; staff check it by
//   hand, with no penny drop.
// The server works all of this out again, with the plan frozen per sale (GET /hosts/:id/money); these draw forms and
// check them before they go.
import { bankName, type FeePlan, feeTerms, type HostAgreement, type HostMoney, type HostPayout, type PayoutAccount, REPEAT } from '@orbit/contract';

import { dayLabel, HOUR, shortDay } from './station/day.ts';

export type Plan = FeePlan;
/** A plan's two rates in percent, as the contract's fee terms have them: '3+2' → { buyer: 3, host: 2 }. */
export function rates(plan: Plan) {
  const t = feeTerms(0, 1, plan, false);
  return { buyer: t.buyerFeeBps / 100, host: t.commissionBps / 100 };
}
/** "3% + 2%". */
export const planName = (plan: Plan) => `${rates(plan).buyer}% + ${rates(plan).host}%`;

// "₹0", "₹11,063" or "₹49.50": paise only when there are some, and nothing is ever "Free" here.
// ponytail: @orbit/contract's formatPrice says "Free" for 0; use it once the host apps read the API's shapes.
const inr = (fraction: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: fraction, minimumFractionDigits: fraction });
const whole = inr(0);
const withPaise = inr(2);
export const rupees = (paise: number) => (paise % 100 ? withPaise : whole).format(paise / 100);

/**
 * One sale's two parts on fee `plan`: what the buyer pays, the buyer fee, the part of it the host included (else 0), the
 * commission (on what's left after an included fee), what went back on a refund, and the host's earnings.
 */
export function twoPart(price: number, plan: Plan, feeIncluded: boolean, refunded = false) {
  const t = feeTerms(price, 1, plan, feeIncluded);
  const fee = t.buyerFeePaise;
  const commission = refunded ? 0 : t.commissionPaise;
  const included = feeIncluded ? fee : 0; // the host's cost even when the price goes back
  const back = refunded ? price : 0;
  return { buyerPays: t.amountPaise, fee, included, commission, refunded: back, earnings: price - commission - included - back };
}

/**
 * A price on fee `plan`, as the Fee plan sheet shows it: what players pay and what the host gets, each with its sum in
 * words ("₹162 + ₹4.86 buyer fee, 3%"; "₹162 − ₹3.24 commission, 2%"), from twoPart.
 */
export function onPrice(price: number, plan: Plan, feeIncluded: boolean) {
  const t = twoPart(price, plan, feeIncluded);
  const { buyer, host } = rates(plan);
  const fee = `${rupees(t.fee)} buyer fee`;
  const cut = `${rupees(t.commission)} commission`;
  return {
    pays: t.buyerPays,
    paysSum: feeIncluded ? `${fee} inside it, ${buyer}%` : `${rupees(price)} + ${fee}, ${buyer}%`,
    gets: t.earnings,
    getsSum: feeIncluded ? `${rupees(price)} − ${fee}${t.commission ? ` − ${cut}` : ''}` : t.commission ? `${rupees(price)} − ${cut}, ${host}%` : 'No commission',
  };
}

// The mock venues' account (station/fixtures.ts, tests only).
export type Bank = { bank: string; last4: string; holder: string; state: 'checking' | 'verified' | 'rejected'; until?: number } | null;
export type BankForm = { holder?: string; account?: string; again?: string; ifsc?: string; upi?: string };
const UPI = /^[\w.-]{2,}@[a-z0-9]{2,}$/i; // as the contract's SetPayoutAccount
/**
 * The bank sheet's form (NewBank), a bank account or a UPI ID, judged as it's typed: `why` it can't go yet, in the
 * sheet's words, only once there's something to judge (null: nothing wrong yet); `ok` once it can; `bank`, the bank's
 * name once the IFSC reads right; `to`, what it reads as on the button ("ICICI ••5678", "UPI · okicici"); and `body`,
 * PUT /hosts/:id/payout-account's, from the picked kind's fields only. The number is typed twice, and must match.
 */
export function bankCheck(f: BankForm, kind: 'bank' | 'upi') {
  const holder = (f.holder ?? '').trim();
  const named = holder.length > 1;
  if (kind === 'upi') {
    const upi = (f.upi ?? '').trim();
    const good = UPI.test(upi);
    const why = upi.includes('@') && !good ? 'A UPI ID reads like name@bank.' : holder && !named ? 'Add the name the bank has.' : null;
    return { why, ok: good && (!holder || named), bank: null, to: `UPI · ${upi.split('@')[1] ?? ''}`, body: bankBody({ holder, upi }) };
  }
  const account = (f.account ?? '').replace(/\s/g, '');
  const again = (f.again ?? '').replace(/\s/g, '');
  const ifsc = (f.ifsc ?? '').toUpperCase().replace(/\s/g, '');
  const digits = /^\d{9,18}$/.test(account);
  const ifscOk = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc);
  const why =
    !named && (account || again || ifsc)
      ? 'Add the name the bank has.'
      : account && (/\D/.test(account) || account.length > 18 || (!digits && (again || ifsc)))
        ? 'An account number is 9 to 18 digits.'
        : again && (again.length >= account.length ? again !== account : !account.startsWith(again)) // not while it's on its way
          ? 'The two account numbers don’t match.'
          : ifsc.length >= 11 && !ifscOk
            ? 'An IFSC is 11 characters, like HDFC0001234.'
            : null;
  return {
    why,
    ok: named && digits && again === account && ifscOk,
    bank: ifscOk ? bankName(ifsc) : null,
    to: `${bankName(ifsc).replace(/ Bank$/, '')} ••${account.slice(-4)}`,
    body: bankBody({ holder, account, ifsc }),
  };
}

/** PUT /hosts/:id/payout-account's body: the holder, account and IFSC, or the UPI ID, with a holder only if typed. */
export function bankBody(f: BankForm) {
  const holder = (f.holder ?? '').trim();
  const upi = (f.upi ?? '').trim();
  if (upi) return holder ? { holder, upi } : { upi };
  return { holder, account: (f.account ?? '').replace(/\s/g, ''), ifsc: (f.ifsc ?? '').toUpperCase().replace(/\s/g, '') };
}

/** Rupees typed for a payout ("1,000.50") in paise, or undefined: digits with at most 2 after the point. */
export function paiseFrom(text: string): number | undefined {
  if (/,\d{1,2}$/.test(text.trim())) return undefined; // a decimal comma ("1000,50"): Indian grouping never ends so
  const t = text.replace(/[\s,]/g, '');
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : undefined;
}

/**
 * A payout ask (NewPayout): all that's ready, or with Change a part typed in rupees (`typed`). `amount`: the paise asked,
 * exactly as shown and as the API pays it (0 while the text isn't an amount); `ok`: more than nothing and no more than
 * what's ready; `left`: what stays ready after it.
 */
export function payoutAsk(available: number, typed: string | null) {
  const amount = typed === null ? available : (paiseFrom(typed) ?? 0);
  return { amount, ok: amount > 0 && amount <= available, left: Math.max(0, available - amount) };
}

/** Change's first text: all that's ready in plain rupees, as paiseFrom reads it back ("18240", "18240.5"). */
export const prefill = (paise: number) => String(paise / 100);

const WEEK = 7 * 24 * HOUR; // a venue's next ask: from the start of the day a week after this one (the API's)
export type Says = { text: string; amber: boolean };
/** A row: its label, and its value at the right with any note under it; `words` keeps a title out of the figures' font. */
export type PayoutLine = { label: string; value: string | null; note?: string; words?: boolean; sign?: 'Sign' | 'Read' };
export const UNSURE: Says = { text: 'Close this and check Payouts before asking again.', amber: true };

/**
 * The payout sheet (NewPayout, NewPayoutWait, NewPayoutFailed; PLAY9b), from GET /hosts/:id/money as the API sent it:
 * `eventId`'s money (none, for an event the API didn't list); with no event the venue's slot money, or on an event host
 * (`readyPaise` sent, no venue: EVENT7) one ask across its ready events, the API's readyPaise. `ask`: what goes,
 * the amount the button shows. Request is off while the agreement (`deal`, or `unsigned`: the API said so) or the
 * account waits (`wait`: its rows say which), and on the Money tab's limits (`limit`, the line saying why): a venue asks
 * once a week, an event not while an ask for it is open. `stuck`: an ask that may have landed unseen (askEnd): Request
 * stays off and the sheet says check Payouts. `said`: the sheet's last answer, over the rest; `sent`: the
 * paise the API asked for; `from`: how many events it took from (an ask across events). `change`: Change is offered.
 */
export function payoutView(o: {
  m: HostMoney;
  account: PayoutAccount;
  eventId?: string;
  deal: HostAgreement | null;
  unsigned: boolean;
  typed: string | null;
  sent: number | null;
  from?: number;
  stuck?: boolean;
  armed: boolean;
  busy: boolean;
  said: Says | null;
  repeat?: boolean; // the ask was a repeat of one made earlier (API33)
  now: number;
}) {
  const { m, account: a, eventId, deal: d, typed, sent } = o;
  const event = eventId ? m.events.find((e) => e.eventId === eventId) : undefined;
  const venue = eventId ? null : m.venue;
  const across = !eventId && !venue && m.readyPaise !== null; // an event host's one ask (B8)
  const available = eventId ? (event?.availablePaise ?? 0) : venue ? venue.availablePaise : (m.readyPaise ?? 0);
  const ask = payoutAsk(available, typed);
  const held = across || venue ? (m.heldPaise ?? 0) : 0; // heldPaise is the slot money's or the ready events', never one event's
  const changing = typed !== null && sent === null;
  const to = `${a.bankName} ••${a.last4}`;
  const toSign = o.unsigned || (!!d && !d.current);
  const verified = a.state === 'verified';
  const wait = sent === null && (toSign || !verified);
  const limit =
    sent !== null || wait
      ? null
      : venue?.nextAskAt
        ? `Next ask from ${dayLabel(Date.parse(venue.nextAskAt))}.`
        : event && event.requestedPaise > 0
          ? 'An ask for this event is on its way.'
          : null;
  const next = venue && !limit ? `From ${dayLabel(venue.nextAskAt ? Date.parse(venue.nextAskAt) : o.now + WEEK)}` : null;
  const rows: PayoutLine[] =
    sent !== null
      ? [
          ...(across && o.from ? [{ label: 'From', value: `${o.from} ${o.from === 1 ? 'event' : 'events'}` }] : []),
          { label: 'UTR', value: 'In Payouts, once paid' },
          ...(next ? [{ label: 'Next ask', value: next }] : []),
        ]
      : wait
        ? [
            ...(toSign
              ? [{ label: 'Host agreement', value: null, sign: d?.owner ? ('Sign' as const) : ('Read' as const) }]
              : d?.signed
                ? [{ label: 'Host agreement', value: `Signed ${shortDay(d.signed.signedAt, o.now)}` }]
                : []),
            {
              label: 'Bank account',
              value: to,
              note: a.state === 'rejected' ? 'Not verified' : verified ? 'Verified' : a.until ? `Checking, by ${dayLabel(Date.parse(a.until))}` : 'Checking',
            },
          ]
        : [
            ...(event ? [{ label: 'Event', value: event.eventTitle, words: true }] : []),
            { label: 'To', value: to },
            // A venue's only: across events what stays ready is the server's to say (an event with an ask open leaves
            // ready), and an event takes no second ask while one is open (askOpen).
            ...(venue && changing && ask.ok && ask.left > 0 ? [{ label: 'Stays ready', value: rupees(ask.left) }] : []),
            ...(next ? [{ label: 'Next ask', value: next }] : []),
          ];
  const who = d?.owner ? 'you sign' : d ? 'the owner signs' : 'the agreement is signed';
  const says: Says | null = o.stuck ? UNSURE : (
    o.said ??
    (sent !== null
      ? null
      : wait
        ? {
            text: a.state === 'rejected' ? 'Orbit pays once your bank account is verified.' : toSign ? `Orbit pays once ${who}${verified ? '' : ' and your bank is checked'}.` : 'You can ask once your bank is checked.',
            amber: false,
          }
        : limit
          ? { text: limit, amber: false }
          : changing && ask.amount <= 0
            ? { text: 'Type an amount, like 12000.50', amber: false }
            : changing && ask.amount > available
              ? { text: `Ask for up to ${rupees(available)}.`, amber: false }
              : available <= 0
                ? { text: 'Nothing to ask for yet.', amber: false }
                : null));
  const off = sent !== null || wait || !!limit || !ask.ok || !!o.stuck;
  return {
    ask,
    available,
    across,
    changing,
    to,
    wait,
    rows,
    says,
    replace: !o.said && wait && a.state === 'rejected', // the line's answer: Replace bank account
    change: sent === null && !o.stuck && !wait && !limit && available > 0,
    title: sent !== null ? 'Payout asked' : 'Request a payout',
    big: rupees(sent ?? ask.amount),
    // B50: the slot money, or an event host's ready events, less what a cancel's charge holds back (the API's heldPaise).
    under: sent !== null ? (o.repeat ? REPEAT : `On its way to ${to}`) : held > 0 ? `All that’s ready, less ${rupees(held)} for ${chargedFor(m)}` : 'All that’s ready',
    off,
    label: o.busy ? 'Sending…' : o.armed ? `Request ${rupees(ask.amount)}? Tap again` : ask.ok ? `Request ${rupees(ask.amount)}` : 'Request',
    disabled: off || o.busy,
  };
}

/**
 * The events a cancel's charge still holds against (B50: a charge, and below 0 past what's paid and asked), as Money
 * names them: "The Late Show", or "2 cancelled events".
 */
export function chargedFor(m: HostMoney) {
  const all = m.events.filter((e) => (e.chargePaise ?? 0) > 0 && e.earningsPaise < e.paidOutPaise + e.requestedPaise);
  return all.length > 1 ? `${all.length} cancelled events` : (all[0]?.eventTitle ?? 'a cancelled event');
}
/** chargedFor's charge, as a split part's note: "The Late Show’s cancel charge", or "2 cancelled events’ charges". */
export const chargeOf = (m: HostMoney) => {
  const name = chargedFor(m);
  return /^\d+ cancelled events$/.test(name) ? `${name}’ charges` : `${name}’s cancel charge`;
};

/**
 * An ask that got no answer (status 0) may still have landed. `payouts`: GET /hosts/:id/money's, read again (null if that
 * failed too); `before`: the payout ids there were before the ask. What its pot (`eventId`'s, or with none the slot
 * money) was newly asked for, in paise, else null: the sheet can't tell, and says so (UNSURE). It never asks again itself.
 */
export function landed(before: readonly string[], payouts: readonly HostPayout[] | null, eventId?: string, across = false): number | null {
  const mine = newAsks(before, payouts, eventId, across);
  return mine.length ? mine.reduce((n, p) => n + p.amountPaise, 0) : null;
}
/** The payouts an ask made since `before` (landed's; `across`: on any of an event host's events, one per event it took from). */
export const newAsks = (before: readonly string[], payouts: readonly HostPayout[] | null, eventId?: string, across = false) =>
  (payouts ?? []).filter((p) => p.status === 'requested' && (across || p.eventId === (eventId || null)) && !before.includes(p.id));
/**
 * A payout ask's idempotency key (API28, API33), kept by its target (askTarget: the host, the event or all, the amount
 * and what the sheet read as ready) from the first press till an answer that read or keyUsed spends it, so a press after
 * a lost answer, even from the sheet opened again, gets the first ask back, never a second; a read that shows less ready
 * (an ask that landed unseen) makes a new one. A module's Map: it outlives the sheet while the app runs.
 */
const keys = new Map<string, string>();
// A v4 uuid from Math.random (Hermes has no crypto.randomUUID): the key is one person's, not a secret.
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
export const askTarget = (hostId: string, eventId: string | undefined, amountPaise: number, readyPaise: number) => `ask:${hostId}:${eventId || 'all'}:${amountPaise}:${readyPaise}`;
/** The target's waiting key, or a new one kept for it. */
export const askKey = (target: string) => {
  let k = keys.get(target);
  if (!k) keys.set(target, (k = uuid()));
  return k;
};
/** The target's key is spent: its next press makes a new one. */
export const dropAskKey = (target: string) => void keys.delete(target);
/** Whether an ask spends its key: its answer read (`read`), the money read again shows what it made (`made`), or it went
 * on other details (keyUsed). Anything else (no answer, a 5xx, a refusal) keeps it, so the next press is the first's. */
export const askSpent = (o: { read: boolean; made: number; error?: string }) => o.read || o.made > 0 || o.error === 'keyUsed';

/**
 * How an ask ended, from the POST's answer (`status`; `error` and `message`, the API's when it refused) and `made`: the
 * payouts it made (the answer's, or with no answer or a 5xx, what the money read again shows as new). Made: sent, with
 * how many events it took from. No answer or a 5xx and nothing seen: it may still land (the phone gives up at 15 s, a 5xx
 * can come after the commit), so UNSURE and Request off for this sheet; Money's fresh read is how to ask again. A 4xx
 * is the API's refusal in its own words: nothing was asked, Request stays (amber across events, as PayoutFailed draws).
 * The sheet sends a key (askKey), so asking again from Money's fresh read is a repeat if the first landed.
 */
/** An answer after which the ask may have landed: none (0), a 5xx, or a 2xx whose body didn't read. */
export const mayHaveLanded = (status: number) => status === 0 || status >= 500 || (status >= 200 && status < 300);
export type AskEnd = { sent: number; from: number } | { agreement: true } | { says: Says; stuck: boolean };
export function askEnd(o: { status: number; error?: string; message?: string; made: readonly HostPayout[]; across: boolean }): AskEnd {
  if (o.made.length) return { sent: o.made.reduce((n, p) => n + p.amountPaise, 0), from: o.made.length };
  if (mayHaveLanded(o.status)) return { says: UNSURE, stuck: true };
  if (o.error === 'agreementNeeded') return { agreement: true };
  return { says: { text: o.message ?? 'Orbit didn’t take it.', amber: o.across }, stuck: false };
}

// The agreement's Sign (PLAY9b): the API's answers about the code itself. A code it refused stays refused until it's
// changed or a new code comes; anything else (no answer, a slip on Orbit's side) lets the same code go again.
const REFUSED = ['wrongCode', 'codeExpired', 'tooMany'];
/** The code Sign's failed answer (`error`) leaves refused: the one sent if it was refused, else what was before. */
export const refusedAfter = (error: string, code: string, before: string | null) => (REFUSED.includes(error) ? code : before);
/** Sign is on with a full name, 6 digits, and a code the API hasn't refused (`refused`). */
export const canSign = (name: string, code: string, refused: string | null) => name.trim().length >= 2 && code.length === 6 && code !== refused;
