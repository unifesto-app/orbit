import { z } from "zod";
import { type BookingStatus, NewBooking, TicketLink } from "./bookings.ts";
import { FeePlan } from "./hosts.ts";
import { indiaWhen } from "./status.ts";
import { Line } from "./text.ts";

// Amounts are whole paise everywhere (plan, section 7). 0 means a free event.
const rupees = (fraction: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: fraction, minimumFractionDigits: fraction });
const whole = rupees(0);
const withPaise = rupees(2);

// "Free", "₹499", "₹1,499" or "₹49.50": paise show only when there are some.
export function formatPrice(paise: number): string {
  if (paise === 0) return "Free";
  return (paise % 100 ? withPaise : whole).format(paise / 100);
}

// ---------- Paying (Money flow; X2): fee plans, the fee maths, and the shapes the API, the apps and Galaxy share ----------

// The two fee plans (`FeePlan`, hosts.ts) in basis points: what the buyer pays on top, and the commission from the host.
const FEE_BPS: Record<FeePlan, { buyerBps: number; hostBps: number }> = { "3+2": { buyerBps: 300, hostBps: 200 }, "5+0": { buyerBps: 500, hostBps: 0 } };

// n / d rounded half up, for whole non-negative paise: integers only, so no float drift.
const halfUp = (n: number, d: number) => Math.floor((2 * n + d) / (2 * d));

// One sale's frozen terms, in whole paise. Per seat: the buyer fee is p × b on top, or p × b ÷ (1 + b) carved out of p
// when the host includes it; the commission is h on what's left after an included fee. Each rounds half up per seat,
// then sums over the seats. The buyer pays the price, plus the fee when it's on top.
export function feeTerms(unitPaise: number, quantity: number, plan: FeePlan, included: boolean) {
  const { buyerBps, hostBps } = FEE_BPS[plan];
  const fee = included ? halfUp(unitPaise * buyerBps, 10_000 + buyerBps) : halfUp(unitPaise * buyerBps, 10_000);
  const commission = halfUp((included ? unitPaise - fee : unitPaise) * hostBps, 10_000);
  const pricePaise = unitPaise * quantity;
  return {
    plan, feeIncluded: included, unitPricePaise: unitPaise, quantity, pricePaise,
    buyerFeeBps: buyerBps, buyerFeePaise: fee * quantity,
    commissionBps: hostBps, commissionPaise: commission * quantity,
    amountPaise: pricePaise + (included ? 0 : fee * quantity),
  };
}
export type FeeTerms = ReturnType<typeof feeTerms>;

// The host's fee plan on GET /public/events/:slug (plan F51 W32), so the web's Book shows the fee before Review: these two
// and nothing else of the host's money. A web page can meet an API from before W32, which sends neither, so the web
// parses them with this and, without them, says "fee at Review" as before.
export const EventFees = z.object({ feePlan: FeePlan, feeIncluded: z.boolean() });
export type EventFees = z.infer<typeof EventFees>;

// POST /events/:id/pay: as a booking, and `coupon` (EVENT19), the code as typed. Answers PayOrder, or FreeByCoupon when the
// code makes the tickets free: nothing is booked or ordered yet, POST /events/:id/book with the same body books it. A code it can't take is
// a 409 whose message says why, and leaves the order already open as it was: couponUnknown, couponEnded, couponUsedUp,
// couponFew (`left`), couponNotFor, couponFreeFew (`left` of the event's MAX_FREE_BY_COUPON), couponChanged; 429 tooManyCodes after 10 unknown ones in an hour, when
// paying with no code still works. `changed` (with a code or without): the open order was paid,
// closed or replaced at the same moment; send it again.
// `door` (EVENT15): the link of a QR the Door made (heyorbit.in/door/<link>), for the ticket and count on it, never with a
// coupon. It can't take it: 409 doorUsed (someone else's), doorEnded (run out or closed) or doorChanged (another ticket or
// count); a link we don't have is a 404. With one, a needed answer is refused even when `answers` is left out.
export const PayRequest = NewBooking.and(z.object({ coupon: Line(1, 100).optional(), door: TicketLink.shape.link.optional() })).refine((b) => !b.coupon || !b.door);
// POST /events/:id/book: `coupon` only to book what /pay answered free. Refused as /pay refuses a code, and couponPays when
// it leaves something to pay (the price changed: ask /pay again); a ticket type that's free takes none (400 free).
export const BookRequest = PayRequest;
// What the app hands Razorpay's checkout, and the lines it shows. `feePaise` is the fee on top (0 when included).
// With a coupon (EVENT19), and only then: `fullPaise`, the tickets before it, and what it takes off them all, so
// fullPaise − coupon.offPaise = pricePaise. `percent`: as the host set it ("20% off"), null for an amount off each ticket.
export type PayOrder = {
  orderId: string;
  amountPaise: number;
  keyId: string;
  already: boolean; // true: "You're already paying for this ticket" (the same order again)
  breakdown: { pricePaise: number; feePaise: number; feeIncluded: boolean; amountPaise: number; fullPaise?: number; coupon?: { code: string; offPaise: number; percent: number | null } };
};
/** Told from a PayOrder by `free`. The breakdown is an order's, with 0 for the price, the fee and the total. */
export type FreeByCoupon = { free: true; breakdown: PayOrder["breakdown"] };
// POST /payments/:orderId/verify, with what Razorpay's checkout answered.
export const VerifyPayment = z.object({ paymentId: z.string().min(1).max(64), signature: z.string().min(1).max(256) });
export const PAYMENT_STATUSES = ["created", "paid", "refundPending", "refunded", "expired", "failed"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
// "confirming": Razorpay hasn't captured it yet (or couldn't be asked); the webhook or the poller settles it.
// `reason`, when it went back with no seat: seatCheck's code (fewLeft is sold out; cancelled, ended, closed, tooMany, booked…),
// doorLate, or otherTicket: it had failed or run out, and they've got another ticket for the event since.
// "pending" (GET /payments/:orderId only): Razorpay has an attempt open, not paid, not failed (a UPI request unanswered).
export type Verified = { status: PaymentStatus | "confirming" | "pending"; bookingId: string | null; reason?: string };

/** Why a payment went back with no ticket (settle's reason, api/src/payments/routes.ts), in a short true line: the app's
 * booking sheet says it. The web's Book says refundWhy's sentence, with the amount above it. */
export function refundSays(reason?: string): string {
  switch (reason) {
    case "fewLeft":
      return "That sold out while you were paying. We’ve refunded you in full.";
    case "booked":
      return "You already have this ticket. We’ve refunded this payment in full.";
    case "otherTicket":
      return "You already have another ticket for this event. We’ve refunded this payment in full.";
    case "cancelled":
      return "This event was cancelled. We’ve refunded you in full.";
    case "ended":
      return "This event has ended. We’ve refunded you in full.";
    case "closed":
      return "Booking closed while you were paying. We’ve refunded you in full.";
    case "notOpen":
      return "Booking isn’t open yet. We’ve refunded you in full.";
    case "tooMany":
      return "That’s more tickets than one person can book. We’ve refunded you in full.";
    case "tooYoung":
      return "This event is for older guests now. We’ve refunded you in full.";
    case "teamSize":
      return "The team size changed while you were paying. We’ve refunded you in full.";
    case "runsIt":
      return "You’re running this hackathon, so you can’t be on a team. We’ve refunded you in full.";
    case "onTeam":
      return "You’re already on a team here. We’ve refunded you in full.";
    case "demo":
      return "This is a demo for app review. We’ve refunded you in full.";
    case "doorLate":
      return "The door’s QR ran out while you were paying. We’ve refunded you in full.";
    default:
      return "We couldn’t give you this ticket, so we’ve refunded you in full.";
  }
}

/** The same reason as refundSays, the sentence alone: the web's Book puts the amount above it and when the bank shows
 * it after (plan F51 W30). */
export function refundWhy(reason?: string): string {
  switch (reason) {
    case "fewLeft":
      return "That sold out while you were paying.";
    case "booked":
      return "You already have this ticket.";
    case "otherTicket":
      return "You already have another ticket for this event.";
    case "cancelled":
      return "This event was cancelled.";
    case "ended":
      return "This event has ended.";
    case "closed":
      return "Booking closed while you were paying.";
    case "notOpen":
      return "Booking isn’t open yet.";
    case "tooMany":
      return "That’s more tickets than one person can book.";
    case "tooYoung":
      return "This event is for older guests now.";
    case "teamSize":
      return "The team size changed while you were paying.";
    case "runsIt":
      return "You’re running this hackathon, so you can’t be on a team.";
    case "onTeam":
      return "You’re already on a team here.";
    case "demo":
      return "This is a demo for app review.";
    case "doorLate":
      return "The door’s QR ran out while you were paying.";
    default:
      return "We couldn’t give you this ticket.";
  }
}

// Galaxy's Money pages (staff with Money).
export const REFUND_STATUSES = ["requested", "sent", "processed", "failed"] as const;
// `key` (API28): made once when the form opens and sent on every press of it, so a press after a lost answer is
// answered with the first one, never done twice; the same key on other details is a 409 keyUsed. Optional: older
// apps send none.
const Key = z.uuid().optional();
// A repeat's answer (API33): the first as it is now, with `repeat: true`; clients say REPEAT instead of their done words.
export const REPEAT = "Already done. Nothing new was sent.";
export const isRepeat = (body: unknown) => (body as { repeat?: unknown } | null | undefined)?.repeat === true;
export const StaffRefund = z.object({ amountPaise: z.number().int().min(1), reason: z.string().trim().min(3).max(500), key: Key });
// An event's payout (`eventId`), or a Venue's slot money (`hostId`), never both.
export const NewPayout = z
  .object({ eventId: z.uuid().optional(), hostId: z.uuid().optional(), amountPaise: z.number().int().min(1), reason: z.string().trim().min(3).max(500), key: Key })
  .refine((b) => !b.eventId !== !b.hostId);
export const PayoutPaid = z.object({ utr: z.string().trim().regex(/^[A-Za-z0-9]{6,40}$/), reason: z.string().trim().max(500).optional() });
export const MoneyReason = z.object({ reason: z.string().trim().min(3).max(500) });
export const SetFees = z.object({ plan: FeePlan, feeIncluded: z.boolean(), reason: z.string().trim().min(3).max(500) });

export type PaymentRow = {
  id: string; kind: "ticket" | "slot"; status: PaymentStatus; userId: string; userName: string | null;
  hostId: string; hostName: string; eventId: string | null; eventTitle: string | null; ticketTypeId: string | null;
  quantity: number; unitPricePaise: number; plan: FeePlan; buyerFeeBps: number; buyerFeePaise: number;
  commissionBps: number; commissionPaise: number; feeIncluded: boolean; gstFeePaise: number; gstCommissionPaise: number;
  amountPaise: number; merchant: string; razorpayOrderId: string; razorpayPaymentId: string | null;
  razorpayFeePaise: number | null; razorpayTaxPaise: number | null; bookingId: string | null; createdAt: string; updatedAt: string;
  couponCode?: string; couponOffPaise?: number; // EVENT19: what it took off each ticket; unitPricePaise is the price after it. Only with a coupon
  doorBy?: string | null; // EVENT15: made on a Door's QR, and who made that; null once their account is deleted. Only on those (and not from APIs before D4)
};
export type RefundRow = {
  id: string; paymentId: string; razorpayPaymentId: string | null; amountPaise: number; reason: string;
  kind: "auto" | "staff" | "request"; status: (typeof REFUND_STATUSES)[number]; razorpayRefundId: string | null;
  attempts: number; nextAttemptAt: string | null; byName: string | null; createdAt: string; updatedAt: string;
};
export type PaymentList = { payments: PaymentRow[]; total: number; page: number; pageSize: number };
export type PaymentDetail = { payment: PaymentRow; refunds: RefundRow[]; refundablePaise: number };
export type RefundQueue = { open: RefundRow[]; failed: RefundRow[] };

// ---------- Disputed payments (HQ23): a buyer's bank questions a payment, and Orbit answers it by Razorpay's deadline ----------

// Where a dispute stands for staff, worked out from Razorpay's status: toAnswer (open: evidence is wanted, or more of it), sent
// (the bank has it), or how it ended. A status we don't know counts as open.
export const DISPUTE_STATES = ["toAnswer", "sent", "won", "lost", "closed"] as const;
export type DisputeState = (typeof DISPUTE_STATES)[number];
// `id`: Razorpay's. `phase` and `status`: Razorpay's own words, any text. `respondBy`: after it, the dispute is lost.
// `paymentId` and what follows from it are null on a payment that isn't a sale in Orbit (the Razorpay account is older).
export type DisputeRow = {
  id: string; state: DisputeState; status: string; phase: string | null; reasonCode: string | null; reasonText: string | null;
  amountPaise: number; deductedPaise: number; respondBy: string | null; submittedAt: string | null; closedAt: string | null; createdAt: string;
  razorpayPaymentId: string; paymentId: string | null; userName: string | null; hostId: string | null; hostName: string | null; eventId: string | null; eventTitle: string | null;
};
export type DisputeList = { disputes: DisputeRow[]; total: number; page: number; pageSize: number };
// `parentId`: the round before this one. `fee`: Razorpay's own, on later rounds, in its currency's smallest unit.
export type DisputeFee = { phase: string; amount: number; currency: string; reversed: boolean };
export type DisputeDetail = DisputeRow & { parentId: string | null; fee: DisputeFee | null; syncedAt: string | null };

// ---------- Refund asks (B9): a buyer asks for a paid ticket's price back; the host's Admins answer, then Orbit ----------

// EVENT21: when the host's own say on an ask ends. Buyers ask until the start whatever is picked; the host's Admins answer
// until HOST_FOR after the ask or this many hours before the start, whichever comes first, then Orbit. The host picks one
// per event (events.refundCutoffHours), until someone pays; an event from an API before it sends none, which is the default.
export const REFUND_CUTOFFS = [6, 12, 24, 48, 168] as const;
export const RefundCutoff = z.literal(REFUND_CUTOFFS);
export type RefundCutoff = z.infer<typeof RefundCutoff>;
export const REFUND_CUTOFF_DEFAULT = 24 satisfies RefundCutoff;
export const REFUND_CUTOFF_WORDS: Record<RefundCutoff, string> = { 6: "6 hours", 12: "12 hours", 24: "1 day", 48: "2 days", 168: "1 week" };
const HOUR = 3600_000;
const HOST_FOR = 3 * 24 * HOUR;
export const hostUntil = (createdAt: Date, startsAt: Date, hours: number) => new Date(Math.min(createdAt.getTime() + HOST_FOR, startsAt.getTime() - hours * HOUR));
type Cut = { startsAt: string; refundCutoffHours?: RefundCutoff };
/** The cut-off itself, whenever the ask: that long before the start. */
export const cutoffAt = (e: Cut) => new Date(Date.parse(e.startsAt) - (e.refundCutoffHours ?? REFUND_CUTOFF_DEFAULT) * HOUR);
/** "Fri 8 Jan, 9 PM", India time; minutes only when there are some. */
export const untilWords = (at: Date) => indiaWhen(at.toISOString()).replace(" · ", ", ").replace(":00", "");
/** "Can I get a refund?" on the event's page: who decides and until when, on a priced event; null once it has started, as
 * nobody can ask then. More than HOST_FOR before the cut-off, an ask made now goes to Orbit sooner if the host doesn't
 * answer, so it says so. */
export const refundAnswer = (e: Cut, host: string, now: number) => {
  if (Date.parse(e.startsAt) <= now) return null;
  const left = cutoffAt(e).getTime() - now;
  const until = untilWords(cutoffAt(e));
  const who =
    left > HOST_FOR ? `${host} has 3 days to answer, until ${until} at the latest, then Orbit decides.` : left > 0 ? `${host} decides until ${until}, then Orbit does.` : "Orbit decides.";
  return `Ask until it starts. ${who} The booking fee isn’t refunded.`;
};
/** The same, as a buyer reads it before paying. */
export const refundLine = (e: Cut, host: string, now: number) => {
  const answer = refundAnswer(e, host, now);
  return answer && `Refunds: a${answer.slice(1)}`;
};
// A cancelled event's page: what comes back, and when.
export const CANCELLED_REFUND = "Every ticket is refunded in full, back to how it was paid.";
export const REFUND_BANK = "Your bank usually shows it in 5 to 7 working days.";
export const NOTHING_TO_REFUND = "It was free, so there’s nothing to refund.";

// POST /me/tickets/:id/refund-request: the buyer's words, which the host and Orbit read.
export const AskRefund = z.object({ reason: z.string().trim().min(3).max(500) });
// POST /hosts/:id/refund-requests/:rid/approve: a note the buyer reads, if any. Declining takes MoneyReason (the
// buyer reads why), and so does every answer from Galaxy, which is logged.
export const ApproveRefund = z.object({ reason: z.string().trim().min(3).max(500).optional() });
export const REFUND_ASK_STATUSES = ["open", "approved", "declined", "closed"] as const;
export type RefundAskStatus = (typeof REFUND_ASK_STATUSES)[number];
// An ask as it reads now: an open one whose ticket went another way first (the event cancelled, Orbit cancelled or
// refunded it in full) is closed, as nobody can answer it any more.
export const askStatus = (stored: "open" | "approved" | "declined", booking: BookingStatus): RefundAskStatus =>
  stored === "open" && booking !== "confirmed" ? "closed" : stored;
// One ask, for the host's Admins and Galaxy. `amountPaise`: what the buyer gets back, the price paid less anything
// already refunded on it, never the buyer fee (Orbit's); worked out again when it's approved. `earningsPaise`: what
// this ticket earns the host now, which an approve takes to ₹0. `decides`: whose call it is now, null once it isn't
// open: the host's Admins until `hostUntil` (3 days after the ask, or the event's cut-off, whichever comes
// first) while the host is live or paused, else Orbit. `answer`: the decider's reason, which the buyer reads.
// `buyerFeePaise`: the buyer fee on the payment (Orbit's, never back); `refundedBeforePaise`: refunded on it other than
// by this ask, so paid − fee − refunded before = amountPaise while open. Both optional: APIs before 23 Dec send neither.
export type RefundAsk = {
  id: string; bookingId: string; eventId: string; eventTitle: string; startsAt: string; hostId: string; hostName: string;
  buyerName: string | null; ticketTypeName: string; quantity: number; paidPaise: number; amountPaise: number; earningsPaise: number;
  buyerFeePaise?: number; refundedBeforePaise?: number; reason: string; status: RefundAskStatus; decides: "host" | "orbit" | null; hostUntil: string;
  answer: string | null; decidedAs: "host" | "orbit" | null; decidedAt: string | null; createdAt: string;
};
// GET /galaxy/money/refund-requests?page=: Orbit's to answer, oldest first. With no page, RefundAsk[].
export type RefundAsks = { asks: RefundAsk[]; total: number; page: number; pageSize: number };
export type PayoutStatus = "requested" | "paid" | "cancelled";
// `eventId` null: a Venue's slot money. `fromHost`: a host Admin asked (Event Partner, Play Partner), else staff.
export type PayoutRow = {
  id: string; hostId: string; hostName: string; eventId: string | null; eventTitle: string | null; amountPaise: number;
  status: PayoutStatus; utr: string | null; reason: string | null; fromHost: boolean; askedByName: string | null; byName: string | null;
  createdAt: string; at: string;
};
// One event's money (or a venue's slot money: `eventId` null), worked out once on the server: sales, minus commission
// (less what refunds handed back), minus any fee the host included, minus refunded, minus what a cancel charged; then
// paid out and what's left.
// `chargePaise`: Orbit's buyer fee and commission on every refund the host caused, its cancel (B50) and the change
// refunds after it moved the date or place (EVENT17), so earnings go below 0 by it; 0 for one with neither, or cancelled
// before B50. `cancelledAs`: who
// cancelled it, its host or Orbit ("cancelled by Orbit"); null if it wasn't, or before B50. Both optional: APIs before
// B50 send neither.
// `couponPaise` (EVENT19): what coupons took off these sales. `salesPaise` is after it, so the two add up to tickets ×
// price. A ticket a coupon made free isn't a sale, so it's in neither. `tickets`: how many these sales are,
// for the line under them ("32 tickets, after ₹957.60 in coupons"). Both absent when no coupon was used.
export type EventEarnings = {
  eventId: string | null; eventTitle: string | null; hostId: string; hostName: string;
  salesPaise: number; commissionPaise: number; includedPaise: number; refundedPaise: number;
  earningsPaise: number; paidOutPaise: number; requestedPaise: number; availablePaise: number;
  chargePaise?: number; cancelledAs?: "host" | "orbit" | null; couponPaise?: number; tickets?: number;
};
// A Venue's slot money (X4), as EventEarnings, with when it can be asked for: a slot's money 3 days after it ends
// (`waitingPaise` till then, the last of it by `opensAt`), and a host's ask at most once a week (`nextAskAt`, null: now).
// `availablePaise`: ready, less paid out and asked for; below 0 when refunds come after an ask.
export type VenueEarnings = {
  hostId: string; hostName: string; bookings: number;
  salesPaise: number; commissionPaise: number; includedPaise: number; refundedPaise: number; earningsPaise: number;
  paidOutPaise: number; requestedPaise: number; waitingPaise: number; opensAt: string | null; availablePaise: number; nextAskAt: string | null;
};
// The most rows Galaxy's Money lists send (refunds: each list); at that many, a count of them isn't the total.
export const PAYOUTS_MAX = 500;
export const REFUNDS_MAX = 200;
export const ACCOUNTS_MAX = 500;
export const WEBHOOKS_MAX = 200;
export const BOOKINGS_MAX = 100; // of a read with no page (the HQ app); Galaxy pages them
// `accounts`: each host's bank account state by host id, so staff see it before marking anything paid; none if not added.
// `owes` (B50): by host id, what a host owes Orbit for its cancels that its ready money doesn't cover (HostMoney's
// owesPaise); hosts that owe nothing aren't in it. Optional: APIs before B50 don't send it.
export type Payouts = {
  payouts: PayoutRow[]; earnings: EventEarnings[]; venues: VenueEarnings[]; accounts: Record<string, "checking" | "verified" | "rejected">;
  owes?: Record<string, number>;
};

// ---------- A host's own money (X4): Event Partner and Play Partner, for the host's Admins ----------

const UPI = /^[\w.-]{2,}@[a-z0-9]{2,}$/i;
const Holder = z.string().trim().min(2).max(100);
// PUT /hosts/:id/payout-account: an account number (9 to 18 digits, spaces dropped) and an IFSC, or a UPI ID (the
// holder then defaults to the host's name). As the host apps' bankCheck checks it.
export const SetPayoutAccount = z.union([
  z.strictObject({
    holder: Holder,
    account: z.string().transform((s) => s.replace(/\s/g, "")).pipe(z.string().regex(/^\d{9,18}$/)),
    ifsc: z.string().transform((s) => s.replace(/\s/g, "").toUpperCase()).pipe(z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/)),
  }),
  z.strictObject({ holder: Holder.optional(), upi: z.string().trim().max(100).regex(UPI) }),
]);
// The bank's name from the IFSC's first four letters; "Your bank" for the rest.
const BANKS: Record<string, string> = {
  HDFC: "HDFC Bank", ICIC: "ICICI Bank", SBIN: "State Bank of India", UTIB: "Axis Bank", KKBK: "Kotak Mahindra Bank",
  YESB: "Yes Bank", IDIB: "Indian Bank", PUNB: "Punjab National Bank", BARB: "Bank of Baroda", CNRB: "Canara Bank",
};
export const bankName = (ifsc: string) => BANKS[ifsc.slice(0, 4).toUpperCase()] ?? "Your bank";
export type AccountState = "checking" | "verified" | "rejected";
// As the host apps see it: never the number or the UPI ID. `until`: the 72 hours a check takes, while checking.
// `reason`: why staff rejected it.
export type PayoutAccount = { kind: "bank" | "upi"; bankName: string; last4: string; holder: string; state: AccountState; reason: string | null; until: string | null };
// POST /hosts/:id/payouts: an event's money (`eventId`). With none, a Venue's slot money, or on an event host one ask
// across its ready events, oldest first (B8). Answers PayoutAsked; a repeat of `key` (as StaffRefund's) the first ask's.
export const AskPayout = z.object({ eventId: z.uuid().optional(), amountPaise: z.number().int().min(1), key: Key });
// One event's money with its scheduled end; its payout opens 3 days after (`opensAt`, null with no end set).
export type HostEventMoney = EventEarnings & { eventId: string; eventTitle: string; endsAt: string | null; opensAt: string | null };
// GET /events/:id/money (B11): one event's statement, for its host's Admins and its Event lead: its sales, what came off
// them (commission, a fee the host included, refunds, its cancel's charge) and what it earned, with when its payout
// opens. sales − commission − included − refunded − charge = earnings, the same numbers as its row in HostMoney, all 0
// before a sale. Commission and an included fee are amounts, as the LeadMoney board shows them (so their rate shows);
// never the host's plan setting, the bank account, payouts or what can be asked for: an Admin asks.
export type EventMoney = Omit<HostEventMoney, "paidOutPaise" | "requestedPaise" | "availablePaise" | "chargePaise" | "cancelledAs"> & {
  chargePaise: number; cancelledAs: "host" | "orbit" | null;
};
// `heldPaise` (API29): what the ask newly held back for its host's cancel charges ("less ₹… for Sunday Jam"), for
// `heldFor` (event ids), on the ask's last payout, the one that was short; 0 and none
// on its others and on asks from before API29. Optional: APIs before API29 send neither.
export type HostPayout = {
  id: string; eventId: string | null; eventTitle: string | null; amountPaise: number; status: PayoutStatus;
  utr: string | null; reason: string | null; askedAt: string; at: string; heldPaise?: number; heldFor?: string[];
};
// An ask's payouts, one per event it took from, oldest event first (one for an event's or a Venue's ask). `id`: the first.
export type PayoutAsked = { id: string; payouts: HostPayout[]; repeat?: true };
// A Venue's earnings on one India day (YYYY-MM-DD): its slot sales by the day the slot starts.
export type EarnedDay = { day: string; earningsPaise: number };
// What the venue's counter took for walk-ins since `from` (this India week's Monday, 00:00): the venue's own cash,
// never in earnings or payouts.
export type CounterCash = { from: string; walkIns: number; totalPaise: number };
// GET /hosts/:id/money. `venue`: Venue hosts only; `days`: the last 30, oldest first, today last. `readyPaise`: what one
// ask with no event can take now, on an event host (null on a Venue: its ask is its slot money), less what the host
// owes for its cancels (B50).
// B50: a cancel's charge, and EVENT17's change refunds' (each event's chargePaise), comes off the host's ready money, its events 3 days past their end,
// and a Venue's slot money. The events' and the venue's availablePaise are shown less what's held for it. `heldPaise`:
// what's held back from money the host could ask for now ("less ₹… for The Late Show"), so readyPaise + heldPaise is
// what was ready to ask (on a Venue, its slot money); `owesPaise`: what the ready money doesn't cover, "You owe Orbit",
// which comes off what opens next. Both optional: APIs before B50 send neither. heldPaise stays after the asks it
// covered (the hold lasts till the charge is earned back); `newHeldPaise` (API29): what of it no standing ask has
// accounted for yet, for `heldFor` (event ids, the largest first). An ask records the part it leaves behind on what it
// asks from, so one for all that's ready records what of this sits on ready money. Optional: APIs before API29.
export type HostMoney = {
  plan: FeePlan; feeIncluded: boolean; account: PayoutAccount | null; events: HostEventMoney[]; readyPaise: number | null;
  venue: (VenueEarnings & { days: EarnedDay[]; cash: CounterCash }) | null; payouts: HostPayout[];
  heldPaise?: number; owesPaise?: number; newHeldPaise?: number; heldFor?: string[];
};
// Galaxy's Payout accounts: every detail, for holders of Money. `seen` on verify and reject: the account's updatedAt as
// staff saw it, so a replacement since then isn't verified unseen.
export type StaffPayoutAccount = {
  hostId: string; hostName: string; kind: "bank" | "upi"; holder: string; accountNumber: string | null; ifsc: string | null; upi: string | null;
  bankName: string; state: AccountState; reason: string | null; checkedByName: string | null; checkedAt: string | null; updatedAt: string;
};
export const CheckAccount = z.object({ reason: z.string().trim().min(3).max(500), seen: z.iso.datetime() });
// `plans`: how many hosts are on each, over every real host (no review or demo ones) whatever was searched. Optional: APIs before HQ30 don't send it.
export type HostFees = { hosts: { id: string; name: string; plan: FeePlan; feeIncluded: boolean }[]; total: number; page: number; pageSize: number; plans?: Record<FeePlan, number> };
export type FailedWebhook = { id: string; receivedAt: string; reason: string; excerpt: string };

// The app's Account › Transactions and Refunds (X3): the signed-in person's own. A payment is listed once money moved
// (a Razorpay payment on it); `refundedPaise` is what has reached them so far.
export type MyPayment = {
  id: string; eventId: string | null; eventTitle: string | null; hostName: string; quantity: number; pricePaise: number; feePaise: number;
  amountPaise: number; status: PaymentStatus; razorpayPaymentId: string; refundedPaise: number; refundedAt: string | null; createdAt: string;
};
export type MyRefund = {
  id: string; eventId: string | null; eventTitle: string | null; hostName: string; amountPaise: number; status: (typeof REFUND_STATUSES)[number]; createdAt: string; updatedAt: string;
};

// Galaxy's Bookings and tickets (X3): a booking with its ticket and the payment that paid for it, if any. With no page,
// the newest as StaffBooking[]; with one, StaffBookings.
export type StaffBooking = {
  id: string; status: BookingStatus; quantity: number; createdAt: string; cancelledAt: string | null;
  userId: string; userName: string | null; eventId: string; eventTitle: string; hostId: string; hostName: string;
  ticketTypeName: string; pricePaise: number;
  // `quantity`: how many it paid for, more than the booking's once friends claimed seats off it. Older APIs don't send it.
  payment: { id: string; status: PaymentStatus; amountPaise: number; quantity?: number } | null;
  claimed?: true; // a seat a friend claimed off someone's booking (APP16): that booking paid for it, so its price isn't theirs
  couponCode?: string; // EVENT19: the code it was booked with: `pricePaise` 0 is free by it, else it's the ticket's price before it. Only with one
};
export type StaffBookings = { bookings: StaffBooking[]; total: number; page: number; pageSize: number };
