import { formatPrice } from "./money.ts";

// HQ's Activity page (HQ46, pattern 52; API: GET /galaxy/activity): the audit log, one plain sentence a row, newest
// first. Here so the HQ phone app can say the same later. Names only: never a phone number or an email.

// Staff reads (of personal data, and other look-only actions): the Reads filter. Every other action is a change, the
// page's default. The one list of the split; the API filters on it.
export const READ_ACTIONS = [
  "activity.view",
  "analytics.view",
  "ask.read",
  "bookings.search",
  "careers.applications.list",
  "careers.resume.read",
  "careers.stats",
  "checkin.view",
  "dashboard.view",
  "hosts.view",
  "money.accounts.view",
  "money.dispute.view",
  "notifications.search",
  "people.list",
  "people.search",
  "people.view",
  "prelaunch.list", // the old waitlist's reads, still in the log
  "prelaunch.stats",
  "rooms.view",
  "signatures.pdf",
  "staff.invite.list",
  "staff.list",
  "support.search",
  "website.stats",
] as const;
export const isReadAction = (action: string) => (READ_ACTIONS as readonly string[]).includes(action);

export const ACTIVITY_VIEWS = ["changes", "reads"] as const;
export type ActivityView = (typeof ACTIVITY_VIEWS)[number];

// A row as the API sends it: names joined in (null when there's none, or the account is gone), money in paise.
export type ActivityRow = {
  id: string;
  at: string;
  action: string;
  actor: { id: string; name: string | null };
  user: string | null;
  host: string | null;
  amountPaise: number | null;
  reason: string | null;
};
export type ActivityPage = { rows: ActivityRow[]; next: string | null }; // next: the cursor for older rows

type Said = { user: string; host: string; amount: string | null };
const to = (s: Said) => (s.host === "a host" ? "" : ` to ${s.host}`);
const of = (s: Said) => (s.amount ? ` of ${s.amount}` : "");

// What each action says after the actor's name. An action not here reads from its name (sayAction).
export const ACTIVITY_PHRASES: Record<string, (s: Said) => string> = {
  // Reads
  "activity.view": () => "opened Activity",
  "analytics.view": () => "opened Analytics",
  "ask.read": () => "read Ask Orbit's questions",
  "bookings.search": () => "searched bookings",
  "careers.applications.list": () => "read job applications",
  "careers.resume.read": () => "opened a résumé",
  "careers.stats": () => "opened Careers",
  "checkin.view": (s) => `opened check-in for ${s.host}`,
  "dashboard.view": () => "opened the Dashboard",
  "hosts.view": (s) => `opened ${s.host}`,
  "money.accounts.view": () => "read payout accounts",
  "money.dispute.view": (s) => `opened a disputed payment${s.host === "a host" ? "" : ` on ${s.host}`}`,
  "notifications.search": () => "searched the notification log",
  "people.list": () => "listed people",
  "people.search": () => "searched people",
  "people.view": (s) => `opened ${s.user}'s page`,
  "rooms.view": (s) => `opened a room of ${s.host}`,
  "signatures.pdf": (s) => `downloaded a paper signed by ${s.user}`,
  "prelaunch.list": () => "read the waitlist",
  "prelaunch.stats": () => "opened the waitlist's numbers",
  "staff.invite.list": () => "read staff invites",
  "staff.list": () => "opened Staff",
  "support.search": () => "searched support",
  "website.stats": () => "opened Website",
  // People
  "people.suspend": (s) => `suspended ${s.user}`,
  "people.lift": (s) => `lifted ${s.user}'s suspension`,
  "people.lapse": () => "had their suspension end",
  // Staff
  "staff.grant": (s) => `gave ${s.user} staff access`,
  "staff.confirm": (s) => `confirmed ${s.user}'s staff access`,
  "staff.end": (s) => `took a role away from ${s.user}`,
  "staff.role.create": () => "made a staff role",
  "staff.role.edit": () => "edited a staff role",
  "staff.role.retire": () => "retired a staff role",
  "staff.invite": () => "invited someone to the staff",
  "staff.invite.withdraw": () => "withdrew a staff invite",
  "staff.invite.accept": () => "accepted a staff invite",
  "staff.invite.decline": () => "declined a staff invite",
  "staff.invite.start": () => "joined the staff",
  "staff.invite.void": () => "voided a staff invite",
  // Hosts and requests
  "hosts.verify": (s) => `verified ${s.host}`,
  "hosts.unverify": (s) => `took ${s.host}'s verified mark away`,
  "hosts.suspend": (s) => `suspended ${s.host}`,
  "hosts.lift": (s) => `lifted ${s.host}'s suspension`,
  "hosts.parent": (s) => `set ${s.host}'s parent host`,
  "hosts.feePlan": (s) => `changed ${s.host}'s fee plan`,
  "hosts.verifyDecline": (s) => `declined ${s.host}'s ask to be verified`,
  "hosts.ownerOffer": (s) => `offered ${s.host} to ${s.user}`,
  "hosts.ownerAsk": (s) => `asked to be ${s.host}'s owner`,
  "hosts.ownerStop": (s) => `stopped ${s.host} going to ${s.user}`,
  "hosts.ownerDecline": (s) => `declined ${s.user}'s ask to be ${s.host}'s owner`,
  "hosts.owner": (s) => `changed ${s.host}'s owner to ${s.user}`,
  "requests.approve": (s) => `approved ${s.host}'s request to host`,
  "requests.changes": (s) => `asked ${s.user} for changes to a request to host`,
  "requests.decline": (s) => `declined ${s.user}'s request to host`,
  // Events
  "events.unpublish": (s) => `unpublished an event of ${s.host}`,
  "events.cancel": (s) => `cancelled an event of ${s.host}`,
  "events.details": (s) => `edited an event of ${s.host}`,
  "events.question": (s) => `removed a question from an event of ${s.host}`,
  "events.photo": (s) => `removed a photo from an event of ${s.host}`,
  "events.winners": (s) => `removed the winners from an event of ${s.host}`,
  "events.people": (s) => `edited the people on an event of ${s.host}`,
  "events.acts": (s) => `edited the acts on an event of ${s.host}`,
  "festItems.add": (s) => `added to a fest of ${s.host}`,
  "festItems.edit": (s) => `edited a fest of ${s.host}`,
  "festItems.delete": (s) => `removed from a fest of ${s.host}`,
  "festItems.order": (s) => `reordered a fest of ${s.host}`,
  "persons.add": () => "added a person",
  "persons.edit": () => "edited a person",
  "persons.delete": () => "deleted a person",
  "checkin.undo": (s) => `undid ${s.user}'s check-in at ${s.host}`,
  "slots.releaseHold": (s) => `released ${s.user}'s slot hold at ${s.host}`,
  // Queues
  "reports.resolve": () => "resolved a report",
  "reports.dismiss": () => "dismissed a report",
  "support.reply": (s) => `replied to ${s.user}`,
  "support.close": (s) => `closed ${s.user}'s support thread`,
  "support.reopen": (s) => `reopened ${s.user}'s support thread`,
  "rooms.remove": (s) => `removed ${s.user} from a room`,
  "rooms.bar": (s) => `barred ${s.user} from rooms`,
  "rooms.unbar": (s) => `let ${s.user} back into rooms`,
  // Money
  "money.refund": (s) => `refunded${s.amount ? ` ${s.amount}` : " a payment"}${s.host === "a host" ? "" : ` on ${s.host}`}`,
  "money.refund.retry": () => "retried a refund",
  "money.payout.create": (s) => `approved a payout${of(s)}${to(s)}`,
  "money.payout.paid": (s) => `marked a payout${of(s)}${to(s)} paid`,
  "money.payout.cancel": (s) => `cancelled a payout${of(s)}${to(s)}`,
  "money.account.verify": (s) => `verified ${s.host}'s payout account`,
  "money.account.reject": (s) => `rejected ${s.host}'s payout account`,
  "money.fees": (s) => `changed ${s.host}'s fees`,
  "bookings.cancel": (s) => `cancelled ${s.user}'s booking with ${s.host}`,
  "refunds.approve": (s) => `approved a refund${of(s)} to ${s.user}`,
  "refunds.decline": (s) => `declined ${s.user}'s refund request`,
  "money.refundAsk.approve": (s) => `approved a refund${of(s)} to ${s.user}`,
  "money.refundAsk.decline": (s) => `declined ${s.user}'s refund request`,
  "payouts.request": (s) => `asked for a payout${of(s)} for ${s.host}`,
  "payouts.account": (s) => `set ${s.host}'s payout account`,
  // Platform
  "content.set": () => "edited app content",
  "content.image": () => "uploaded an app image",
  "ask.switch": () => "switched Ask Orbit",
  "notifications.switch": () => "switched a notification",
  "notifications.wording": () => "edited a notification's wording",
  "notifications.wordingReset": () => "reset a notification's wording",
  "notifications.wordingTest": () => "sent themselves a test notification",
  "notifications.broadcast": () => "wrote a broadcast",
  "notifications.broadcastConfirm": () => "confirmed a broadcast",
  "notifications.broadcastCancel": () => "cancelled a broadcast",
  "notifications.broadcastAutoSend": () => "sent a broadcast on its own", // none written today (broadcasts.test.ts)
  "documents.create": () => "made a document",
  "documents.save": () => "saved a document",
  "documents.publish": () => "published a document",
  "signatures.request": (s) => `asked ${s.user} to sign a paper`,
  "signatures.void": (s) => `voided ${s.user}'s paper`,
  "signatures.sign": () => "signed a paper",
  "careers.opening.create": () => "posted a job opening",
  "careers.opening.set": () => "edited a job opening",
  "careers.opening.delete": () => "deleted a job opening",
  "careers.application.status": () => "moved a job application",
  "careers.application.delete": () => "deleted a job application",
  "pm.token.create": () => "made a Claude token",
  "pm.token.revoke": () => "revoked a Claude token",
};

// Actions done by someone who isn't acting as staff: the word shown, muted, after their name ("Ravi · host admin").
export const ACTIVITY_BY: Record<string, string> = {
  "refunds.approve": "host admin",
  "refunds.decline": "host admin",
  "payouts.request": "host admin",
  "payouts.account": "host admin",
  "hosts.feePlan": "host admin",
  "hosts.ownerOffer": "host admin",
  "hosts.ownerAsk": "host admin",
  "signatures.sign": "signer",
  "staff.invite.accept": "invitee",
  "staff.invite.decline": "invitee",
  "staff.invite.start": "invitee",
  "people.lapse": "automatic",
};

/** The row as a sentence: the actor's name (drawn in the title weight) and what they did, e.g. "Meera" + "suspended
 * Ravi Kumar". An unknown action reads from its name: "hosts.archive" is "hosts archive". */
export function sayAction(r: Pick<ActivityRow, "action" | "actor" | "user" | "host" | "amountPaise">): { actor: string; by: string | null; did: string } {
  const said: Said = { user: r.user ?? "someone", host: r.host ?? "a host", amount: r.amountPaise === null ? null : formatPrice(r.amountPaise) };
  const phrase = ACTIVITY_PHRASES[r.action];
  return { actor: r.actor.name ?? "Someone", by: ACTIVITY_BY[r.action] ?? null, did: phrase ? phrase(said) : r.action.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._-]+/g, " ").toLowerCase() };
}
