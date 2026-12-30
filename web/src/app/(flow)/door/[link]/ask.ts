import type { Answer, DoorPage, FreeByCoupon, Me, MyTickets, PayOrder, Ticket } from "@orbit/contract";
import type { Result } from "../../../../session";
import type { Paid } from "../../checkout";
import { isLink } from "../../claim/[link]/link.ts";
import { seatsOf } from "../../event/[slug]/book/names.ts";
import { reopen, UNREACHED } from "../../event/[slug]/book/next.ts";
import { statusOf, ticketOf, verifyPaid } from "../../pay.ts";
import { type Did, linked, type On, PRICE_CHANGED, refused, standing, type View, viewOf } from "./door.ts";

// What the Door's QR page asks the API, and in what order (EVENT15). The page and the Server Actions (actions.ts) hand in
// `call`, null when nobody's signed in, so door.test.ts runs every case here on Node. The link only ever goes in a body.

type Call = <T>(method: "GET" | "POST", path: string, body?: unknown) => Promise<Result<T> | null>;
type Plain = <T>(path: string, body: unknown) => Promise<Result<T>>; // as nobody

const BAD = "Something went wrong. Reload the page and try again.";

/** The page: "gone" for a link that isn't one, null when the API can't be read. Only reads: looking never takes the QR.
 * Signed out, or in a session the API no longer takes, it's read as nobody. */
export async function readDoor(call: Call, plain: Plain, link: string, now: number): Promise<View | "gone" | null> {
  if (!isLink(link)) return "gone";
  const [me, door, mine] = await Promise.all([call<Me>("GET", "/me"), call<DoorPage>("POST", "/public/door", { link }), call<MyTickets>("GET", "/me/tickets").catch(() => null)]);
  if (me && !me.ok) return null;
  const r = me && door ? door : await plain<DoorPage>("/public/door", { link });
  if (!r.ok) return r.status === 404 ? "gone" : null;
  if (r.data.state === "paid" && !mine?.ok) return null; // theirs, but which ticket isn't known yet
  return viewOf(r.data, me && door ? me.data : null, mine?.ok ? mine.data : null, now);
}

/** Null while whoever is signed in is still who the page was drawn for (`me`), as Book's `other`. */
export async function still(call: Call, me: string): Promise<Did | null> {
  const r = await call<Me>("GET", "/me");
  if (!r) return { out: true };
  if (!r.ok) return { say: UNREACHED };
  return r.data.id === me ? null : { other: true };
}

/** What's on the QR, and what they typed. The API holds it to the QR's own ticket and count. */
export type Want = { link: string; eventId: string; ticketTypeId: string; quantity: number; names?: string[]; answers: Answer[] };
const bodyOf = (w: Want) => {
  const seats = isLink(w?.link) && seatsOf(w.eventId, w.ticketTypeId, w.quantity, w.names, undefined, w.answers ?? []);
  return seats ? { ...seats, door: w.link } : null;
};

/** The order Pay opens, made only on a tap: the first one takes the QR. One that was open already (another tab, or this
 * page earlier) comes back only when nothing has been taken on it and no attempt is open. */
export async function order(call: Call, me: string, w: Want): Promise<Did> {
  const body = bodyOf(w);
  if (!body) return { say: BAD };
  const no = await still(call, me);
  if (no) return no;
  const r = await call<PayOrder | FreeByCoupon>("POST", `/events/${w.eventId}/pay`, body);
  if (!r) return { out: true };
  if (!r.ok) return refused(r.status, r.error);
  if ("free" in r.data) return { say: PRICE_CHANGED, reread: true }; // only ever with a code, which is never sent
  const o = r.data;
  if (!o.already) return { order: o };
  const was = await statusOf(call, o.orderId);
  if (was === "bad") return { say: BAD };
  const s = reopen(o, was, true); // `true`: not read, it says so, as it may be this page's own
  if ("order" in s) return { order: o };
  if ("say" in s && s.open) return { wait: s.say, orderId: o.orderId, amountPaise: o.amountPaise, paid: false };
  return settle(call, was, { orderId: o.orderId, amountPaise: o.amountPaise, paid: false });
}

/** A free ticket, booked at once. */
export async function book(call: Call, me: string, w: Want): Promise<Did> {
  const body = bodyOf(w);
  if (!body) return { say: BAD };
  const no = await still(call, me);
  if (no) return no;
  const r = await call<Ticket>("POST", `/events/${w.eventId}/book`, body);
  if (!r) return { out: true };
  if (!r.ok) return refused(r.status, r.error);
  return r.data.link ? { go: r.data.link } : { say: BAD };
}

/** Checkout said paid (`paid`), it closed, or a wait is checked: where the order stands, for whoever paid it (`me`). Not
 * knowing who's here is as not reading it: still a wait. */
export async function check(call: Call, me: string, on: On, paid?: Paid): Promise<Did> {
  const who = await call<Me>("GET", "/me");
  if (!who?.ok) return settle(call, who, on);
  if (who.data.id !== me) return { other: true };
  const r = paid ? await verifyPaid(call, on.orderId, paid) : await statusOf(call, on.orderId);
  return r === "bad" ? { say: BAD } : settle(call, r, on);
}

async function settle(call: Call, r: Parameters<typeof standing>[0], on: On): Promise<Did> {
  const s = standing(r, on);
  return "ticket" in s ? linked(await ticketOf(call, s), on) : (s as Did);
}
