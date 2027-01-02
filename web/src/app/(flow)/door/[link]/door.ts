import { type ApiError, type DoorPage, type Me, type MyTickets, oldEnough, type PayOrder, tooYoungSays, type Verified } from "@orbit/contract";
import type { Result } from "../../../../session";
import { afterClosed, afterPaid, have, type Next, PAY_OPEN, paise, type Said, SIGNED_OUT, type Step } from "../../../(new)/_book/next.ts";
import { curly } from "../../../words.ts";
import { ORDER } from "../../pay.ts";

// What the page the Door's QR opens shows and does (EVENT15; plan choices 1 to 13), from the API's answers: ask.ts asks,
// view.tsx draws it. The rules for money are Book's ((new)/_book/next.ts), with one more: while a payment may still land, there's
// no Pay at all, only Check again. Pure, so door.test.ts runs it on Node.

/** The page as it's drawn. `ticket`: the link to theirs, paid on this QR; `held`: one of this type they had already. */
export type View = {
  screen: "open" | "used" | "ended" | "paid" | "young" | "held";
  page: DoorPage;
  me: Pick<Me, "id" | "name" | "email" | "phone"> | null;
  started: boolean;
  ticket?: string;
  held?: { name: string; link: string };
};

/** Which of its states a QR is in for whoever opened it. `mine`: their tickets, null when they can't be read. */
export function viewOf(page: DoorPage, me: Me | null, mine: MyTickets | null, now: number): View {
  const tickets = [...(mine?.upcoming ?? []), ...(mine?.past ?? [])]; // past too: the door stays open 3 hours after the end
  const view = {
    page, me: me && { id: me.id, name: me.name, email: me.email, phone: me.phone },
    started: Date.parse(page.event.startsAt) <= now,
  };
  if (page.state === "paid") return { ...view, screen: "paid", ticket: tickets.find((t) => t.id === page.bookingId)?.link ?? undefined };
  if (page.state !== "open") return { ...view, screen: page.state };
  if (me && page.minAge && !oldEnough(me.dob, page.minAge, now)) return { ...view, screen: "young" };
  // As the API's "booked": one ticket of each type, one of any on an 18+ or 21+ event.
  const held = tickets.find((t) => t.event.id === page.event.id && (page.minAge || t.ticketType.id === page.ticketType.id) && t.status === "confirmed" && t.link);
  return held ? { ...view, screen: "held", held: { name: held.ticketType.name, link: held.link! } } : { ...view, screen: "open" };
}

type Shut = { title: string; line?: string; go?: [label: string, to: "login" | "account" | "ticket" | "again"] };
const NEW_ONE = "Ask at the door for a new one.";
export const GONE: Shut = { title: "This QR doesn’t work", line: NEW_ONE };
export const DOWN: Shut = { title: "This page can’t load right now", line: "Try again in a minute.", go: ["Try again", "again"] };
/** A state with nothing to pay: its heading, a line and at most one way on. Null while the QR is open. */
export function shutOf(v: View): Shut | null {
  switch (v.screen) {
    case "open":
      return null;
    case "used":
      return v.me ? { title: "This QR has been used", line: NEW_ONE } : { title: "This QR has been used", line: `${NEW_ONE} If that was you, sign in to carry on.`, go: ["Sign in", "login"] };
    case "ended":
      return v.me ? { title: "This QR has run out", line: `${NEW_ONE} If you’ve paid, your ticket or your money back is on its way.`, go: ["Your account", "account"] } : { title: "This QR has run out", line: NEW_ONE };
    case "paid":
      return v.ticket ? { title: "Opening your ticket", go: ["See your ticket", "ticket"] } : { title: "That ticket has been cancelled", go: ["Your account", "account"] };
    case "young":
      return { title: tooYoungSays(v.page.minAge!) };
    case "held": {
      const [title, line] = have(v.held!.name);
      return { title, line, go: ["See your ticket", "ticket"] };
    }
  }
}

/** The main button's word. */
export const goSays = (free: boolean, signedIn: boolean) => (signedIn ? (free ? "Get ticket" : "Pay") : free ? "Sign in to get your ticket" : "Sign in to pay");

/** What a buyer at the door reads before Pay (plan choice 10). */
export const noRefund = (started: boolean) => (started ? "The event has started, so this can’t be refunded." : "Once you’re in, this can’t be refunded.");

// ---------- Paying ----------

/** An order whose money may still land. `paid`: Razorpay has said it went, so Book's rules for that hold. */
export type On = { orderId: string; amountPaise?: number; paid: boolean };
/** What an answer does. `wait`: no Pay, Check again on its order (`out`: once they've signed in). `reread`: the page is
 * drawn afresh, with `say` if it's still open. `off`: nothing more can be paid or booked here. */
export type Did =
  | { go: string } // their ticket's link
  | { order: PayOrder }
  | ({ wait: Said; out?: true } & On)
  | { say: Said; off?: true; reread?: true }
  | { out: true }
  | { other: true };

export const PRICE_CHANGED = ["The price just changed", "Check it, then pay."] as const;
export const CHECKING = "Checking your payment";
const OUT = ["Confirming your payment", "You’ve been signed out. Sign in to see your ticket."] as const;

/** Where an order stands, as Book reads it. Not known, or waiting on their UPI app, is a wait too: here Pay goes until
 * it's settled. Money taken or sent back ends it. */
export function standing(r: Result<Verified> | null, on: On): Step | Did {
  if (!r && on.paid) return { wait: OUT, out: true, ...on };
  const s = on.paid ? afterPaid(r, on.amountPaise) : afterClosed(r, on.amountPaise);
  if ("wait" in s) return { wait: s.wait, ...on, paid: true };
  if (!("say" in s)) return s;
  if (!on.paid && r && (!r.ok || r.data.status === "pending")) return { wait: s.say, ...on };
  return { say: s.say, ...(r?.ok && (r.data.status === "refundPending" || r.data.status === "refunded") && { off: true as const }) };
}

/** Book's answer about a ticket's link, once paid: gone since, there's nothing to pay for again. */
export function linked(r: Next, on: On): Did {
  if ("say" in r) return { say: r.say, off: true };
  if ("link" in r) return { go: r.link };
  if ("wait" in r && r.wait !== SIGNED_OUT) return { wait: r.wait, ...on, paid: true };
  return { wait: OUT, out: true, ...on, paid: true };
}

// About the QR, the person or the event's questions: the page says it best, read again.
const REREAD = ["doorUsed", "doorEnded", "doorChanged", "notFound", "tooYoung", "booked", "answers"];
/** Why /pay or /book said no. A busy or unreachable API, wording it won't take or an order that moved leaves the button. */
export function refused(status: number, e: ApiError): Did {
  // Their last order for the event may still be paid (API39): it's followed, and Pay waits for it.
  if (e.error === "payOpen") return e.orderId ? { wait: PAY_OPEN, orderId: e.orderId, paid: false } : { say: PAY_OPEN };
  if (e.error === "free" || e.error === "paidLater") return { say: PRICE_CHANGED, reread: true }; // free now, or not any more
  const say = curly(e.message);
  if (REREAD.includes(e.error)) return { say, reread: true };
  return { say, ...([403, 404, 409].includes(status) && e.error !== "changed" && { off: true as const }) };
}

/** Pay, from the tap to Razorpay's checkout. `here`: they haven't left the page; `still`: null while they're who it was
 * drawn for; `shown`: the total on it, the only amount checkout ever opens on. "left": nothing opens. */
export async function payNow(d: { order: () => Promise<Did>; still: () => Promise<Did | null>; here: () => boolean; shown: number; open: (o: PayOrder) => Said | null }): Promise<Did | "left" | "open"> {
  const r = await d.order();
  if (!d.here()) return "left";
  if (!("order" in r)) return r;
  if (r.order.amountPaise !== d.shown) return { say: PRICE_CHANGED, reread: true };
  const no = await d.still();
  if (!d.here()) return "left";
  if (no) return no;
  const not = d.open(r.order);
  return not ? { say: not } : "open";
}

// ---------- Checking by itself ----------

// The API reads an order's status 10 times a minute a person (payments/routes.ts). Any two of this page's reads are GAP
// apart, whatever caused them, so there are 9 at most.
export const EVERY = 8_000;
export const GAP = 7_000;
export const TIMES = 30; // 4 minutes of the page being looked at; after that they tap
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** When this page may read an order's status. `turn` waits for the next read's time and takes it, calling `held` if it has to wait; `read` says one has just
 * been answered, as it can have run at any moment until then. `due`: whether the page checks by itself now, having done so
 * `times` times. */
export function pacer(clock = () => performance.now(), wait = sleep) {
  let next = -Infinity;
  return {
    async turn(held?: () => void) {
      const at = Math.max(clock(), next);
      next = at + GAP;
      if (at > clock()) {
        held?.();
        await wait(at - clock());
      }
    },
    read: () => void (next = Math.max(next, clock() + GAP)),
    due: (times: number, visible: boolean) => visible && times < TIMES && clock() - next >= EVERY - GAP,
  };
}
/** Whether /pay's answer came with a read of an order's status: all but a new order may have. */
export const mayHaveRead = (r: Did) => !("order" in r) || r.order.already;

// ---------- The order money may be on its way on, kept in this tab ----------

// A phone often drops the page while its UPI app is open, so it's kept from the moment checkout opens until its status says
// it's done. By person and link: nobody else signed in here, and no other QR, finds it.
const key = (me: string, link: string) => `orbit.door.${me}.${link}`;
export function keepOrder(me: string, link: string, on: On | null) {
  try {
    if (on) sessionStorage.setItem(key(me, link), JSON.stringify({ orderId: on.orderId, amountPaise: on.amountPaise, paid: on.paid }));
    else sessionStorage.removeItem(key(me, link));
  } catch {}
}
export function keptOrder(me: string, link: string): On | null {
  try {
    const on = JSON.parse(sessionStorage.getItem(key(me, link)) ?? "null") as On | null;
    return on && ORDER.test(on.orderId) ? { orderId: on.orderId, amountPaise: paise(on.amountPaise), paid: on.paid === true } : null;
  } catch {
    return null;
  }
}
/** A wait as the page shows it, in the newest answer's words: a wait goes to check whole, so its last words come back too. */
export const waitOf = <T extends { wait: Said }>({ wait: text, ...on }: T) => ({ ...on, text });
/** What the page draws: a QR that's run out waits to know whether an order was kept here (`kept`, null until then), and
 * follows it first. */
export const shownOf = (screen: View["screen"], signedIn: boolean, kept: boolean | null) =>
  screen !== "ended" || !signedIn ? screen : kept === null ? null : kept ? "open" : "ended";
/** The order as checkout leaves it: open or closed, or said paid. */
export const onOf = (o: PayOrder, paid: boolean): On => ({ orderId: o.orderId, amountPaise: o.amountPaise, paid });
/** Opens checkout with its order kept first; forgotten if it doesn't open. */
export function openKept(me: string, link: string, o: PayOrder, open: () => Said | null): Said | null {
  keepOrder(me, link, onOf(o, false));
  const not = open();
  if (not) keepOrder(me, link, null);
  return not;
}
/** After an answer: a wait's order is kept, a settled one forgotten. Signed out, or someone else here, it stays for them. */
export function keepAfter(me: string, link: string, r: Did) {
  if ("wait" in r) keepOrder(me, link, r);
  else if ("go" in r || "say" in r) keepOrder(me, link, null);
}
