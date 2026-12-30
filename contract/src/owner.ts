// Changing a host's owner, as both Event Partner and the Console put it (EVENT27, Take 31): what the reader can do about it,
// why not and from when, what waits on it, and where a code goes when the API wants one. The rules are the API's
// (api/src/hosts/owner.ts), which sends where it stands as HostOwnership.
import type { HostOwnership, HostStatus, OwnerWhy } from "./hosts.ts";
import { indiaDay } from "./status.ts";
import type { Security } from "./user.ts";
import { clock } from "./week.ts";

const first = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;
const istDate = (t: number) => new Date(t + 330 * 60_000).toISOString().slice(0, 10);

/** A moment something opens, as it follows "from": "Wed 6 Jan", or on the day itself "4:20 PM today". */
export const opensFrom = (at: string, now: number) => (istDate(Date.parse(at)) === istDate(now) ? `${clock(at)} today` : indiaDay(at));

/** What the reader has in front of them. `hand` and `ask`: nothing is open, and ownerCant says whether they may start one.
 * `offered` and `asked`: theirs, waiting. `offer`: it's offered to them. `stop`: another Admin's ask, which they may stop. */
export type OwnerView = "hand" | "ask" | "offered" | "offer" | "asked" | "stop";
export function ownerView(o: HostOwnership, owner: boolean): OwnerView {
  if (o.forMe) return "offer";
  if (o.canStop) return "stop";
  if (o.mine) return o.state === "asked" ? "asked" : "offered";
  return owner ? "hand" : "ask";
}
/** The ones that wait on the reader, so a host's first page says so. */
export const ownerWaits = (o: HostOwnership | undefined) => !!o && (o.forMe || o.canStop);

/** Why they can't hand the host over (its owner) or ask for it (another Admin) now, in one line, and from when; null when
 * they can. `others`: Admins of the host besides the reader. */
export function ownerCant(o: HostOwnership, p: { owner: boolean; status: HostStatus; others: number }, now: number): string | null {
  const from = (at: string | null, said: string) => (at ? `${said} from ${opensFrom(at, now)}.` : null);
  const closed = p.status === "suspended" ? "Orbit suspended this host, so its owner can’t change." : p.status === "archived" ? "An archived host can’t change owner." : null;
  if (p.owner) {
    if (closed) return closed;
    if (o.handOverFrom) return from(o.handOverFrom, "This host just changed owner. You can hand it over");
    return o.admins.length ? null : p.others ? "No other Admin can take it right now." : "Add another Admin first.";
  }
  switch (o.askBlock) {
    case null:
      return null;
    case "closed":
      return closed ?? "This host’s owner can’t change right now.";
    case "review":
      return "A demo host or account can’t change owner.";
    case "leaving":
      return "Your account is set to be deleted. Keep it first, then ask.";
    case "open":
      return "A change of owner is already open.";
    case "tooNew":
      return from(o.askFrom, "You can ask after 30 days as an Admin,") ?? "You can ask after 30 days as an Admin.";
    case "cooldown":
      return from(o.askFrom, "Your last ask was stopped or declined. You can ask again") ?? "Your last ask was stopped or declined.";
    case "tooMany":
      return from(o.askFrom, "You’ve asked 3 times. You can ask again") ?? "You’ve asked 3 times.";
  }
}

// ---------- Words ----------

/** The three reasons, as whoever asks picks them. */
export const OWNER_WHY_PICK: Record<OwnerWhy, string> = { left: "They left", unreachable: "I can’t reach them", lostAccount: "They lost their account" };
const WHY_TO_OWNER: Record<OwnerWhy, string> = { left: "You left", unreachable: "Can’t reach you", lostAccount: "You lost your account" };
const WHY_TO_ADMIN: Record<OwnerWhy, string> = { left: "The owner left", unreachable: "Can’t reach the owner", lostAccount: "The owner lost their account" };
/** The reason, as the owner or another Admin reads it. */
export const ownerWhyWord = (why: OwnerWhy, owner: boolean) => (owner ? WHY_TO_OWNER : WHY_TO_ADMIN)[why];

export const HAND_NOTE = "You stay an Admin. The bank account can’t change for 7 days.";
export const OFFER_NOTE = "You’ll sign Orbit’s host agreement before the next payout. The bank account can’t change for 7 days.";
export const askNote = (owner: string | null, others: number) =>
  `${first(owner) ?? "The owner"} ${others > 1 ? "and the other Admins are" : others ? "and the other Admin are" : "is"} told now, and can stop it. Orbit decides after 7 days. Payouts and the bank account are on hold until that’s settled.`;
/** "Isha", for "Waiting for Isha" and "Isha’s request". */
export const ownerFirst = (p: { name: string | null } | null, none = "them") => first(p?.name) ?? none;
/** Accepting, withdrawing or stopping one that isn't open any more (the API's 404). */
export const OWNER_GONE = "That isn’t open any more.";

// ---------- The money ----------

/** What waits on it, for every bank and payout screen: an open ask holds both, a change of owner the bank account alone. Null
 * when nothing does, or an older API doesn't say. */
export function moneyHeld(o: HostOwnership | undefined, now: number): { title: string; line: string; payouts: boolean } | null {
  if (!o) return null;
  const locked = o.lockedUntil && Date.parse(o.lockedUntil) > now ? opensFrom(o.lockedUntil, now) : null;
  if (o.state === "asked")
    return {
      title: `${o.mine ? "You" : (o.to?.name ?? "An Admin")} asked Orbit to be the owner`,
      line: `Payouts and the bank account are on hold until that’s settled.${o.decideFrom ? ` Orbit decides after ${indiaDay(o.decideFrom)}.` : ""}${locked ? ` Either way, the bank account can change from ${locked} at the earliest.` : ""}`,
      payouts: true,
    };
  return locked ? { title: "The owner just changed", line: `You can add or change the bank account from ${locked}.`, payouts: false } : null;
}

// ---------- The code ----------

/** Where to send a code once the API answered `needsFresh` or `held`, or why none can go (`why`); null: say the API's own
 * words. Held, the number on a new phone proves nothing, so only the email does; `emailed`: one to it was given already and
 * didn't lift the hold. */
export function codeWay(error: string | undefined, s: Pick<Security, "phone" | "email" | "heldUntil">, emailed: boolean, now: number): { via: "phone" | "email"; to: string } | { why: string } | null {
  if (error !== "needsFresh" && error !== "held") return null;
  const held = error === "held" || !!s.heldUntil;
  if (s.phone && !held) return { via: "phone", to: s.phone };
  if (s.email && !(error === "held" && emailed)) return { via: "email", to: s.email };
  if (error === "held") return null;
  return { why: s.heldUntil ? `You signed in with your number on a new phone. You can do this from ${opensFrom(s.heldUntil, now)}.` : "This account has no number or email for a code. Add one in the Orbit app." };
}

// ---------- A step, and the code it may need first ----------

/** `stop`: an offer withdrawn or turned down, or an ask withdrawn or stopped. It never needs a code. */
export type OwnerWrite = { does: "offer"; to: string } | { does: "ask"; why: OwnerWhy } | { does: "accept" } | { does: "stop" };
/** The code step: what goes once it's right, and where the code went. */
export type OwnerCode = { for: OwnerWrite; via: "phone" | "email"; to: string; wait: number };
type No = { ok: false; error?: string; message: string };
/** What each surface does its own way. `tried`: kept by the surface over one go at it, `emailed` as codeWay takes it. */
export type OwnerDoes = {
  write: (w: OwnerWrite) => Promise<{ ok: true; now: HostOwnership } | No>;
  ways: () => Promise<{ ok: true; ways: Pick<Security, "phone" | "email" | "heldUntil"> } | No>;
  sendCode: (via: "phone" | "email", to: string) => Promise<{ ok: true; wait: number } | No>;
  confirm: (via: "phone" | "email", code: string) => Promise<{ ok: true } | No>;
  tried: { emailed: boolean };
};
/** Where a step got to. `code`: one went, `said` the API's word for asking while held. `stuck`: it needs one and none can go.
 * `refused`: the API's no to the step itself. `wrong`: the code wasn't right, and the step stays. */
export type OwnerGot = { at: "landed"; now: HostOwnership } | { at: "code"; code: OwnerCode; said: string | null } | { at: "stuck"; said: string } | { at: "refused"; said: string } | { at: "wrong"; said: string };

/** Sends a step; when the API wants a code first, sends one. `first`: don't try it, the code comes first. */
export async function sendOwner(w: OwnerWrite, d: OwnerDoes, first = false): Promise<OwnerGot> {
  const r = first ? ({ ok: false, error: "needsFresh", message: "" } as const) : await d.write(w);
  if (r.ok) {
    d.tried.emailed = false;
    return { at: "landed", now: r.now };
  }
  if (r.error !== "needsFresh" && r.error !== "held") return { at: "refused", said: r.message };
  const s = await d.ways();
  if (!s.ok) return { at: "stuck", said: s.message };
  const way = codeWay(r.error, s.ways, d.tried.emailed, Date.now());
  if (!way || "why" in way) return { at: "stuck", said: way?.why ?? r.message };
  const sent = await d.sendCode(way.via, way.to);
  if (!sent.ok) return { at: "stuck", said: sent.message };
  return { at: "code", code: { for: w, via: way.via, to: way.to, wait: sent.wait }, said: r.error === "held" ? r.message : null };
}
/** The code given back, then the step it was for. */
export async function confirmOwner(code: OwnerCode, digits: string, d: OwnerDoes): Promise<OwnerGot> {
  const r = await d.confirm(code.via, digits);
  if (!r.ok) return { at: "wrong", said: r.message };
  if (code.via === "email") d.tried.emailed = true;
  return sendOwner(code.for, d);
}
