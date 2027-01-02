import { z } from "zod";
import type { EventCard } from "./events.ts";
import { ANSWER_MAX, ASK_MAX, QUESTIONS_KEPT } from "./questions.ts";
import { Line, UNSEEN } from "./text.ts";

// Booking an event and the ticket it gives (Orbit flows: Booking and tickets; P10.1, P12.1). Free tiers only so far:
// paying in the app is the next slice.

export const BOOKING_STATUSES = ["confirmed", "cancelled", "cancelledByHost"] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];
// Where a booking came from (Booking d16). Never shown to the buyer, and never the client's to say: the API sets it.
export const BOOKING_SOURCES = ["orbit", "host", "other"] as const;

export const MAX_PER_BOOKING = 10; // never over 10 in one booking (Booking flow), less where the ticket type says

// The people someone books a fest for (Booking d13, d18, d19; APP18): a name each, the booker left out, only where the
// event says `askNames`. They have no account and hear nothing. Read by the booker, the host's team and the door only;
// gone 30 days after the event, or once the booking is cancelled.
export const MAX_NAME = 60;
// It has a letter, and nothing that hides or reorders text at the door.
export const Names = z.array(z.string().trim().min(1).max(MAX_NAME).refine((n) => /\p{L}/u.test(n) && !UNSEEN.test(n))).max(MAX_PER_BOOKING - 1);
// A hackathon team's name (APP23; Running hackathons): a letter or a number in it, unique at its event whatever its capitals. Composed (NFC), its
// spaces single, so two that look alike are the same name.
export const TEAM_NAME_MAX = 40;
export const TeamName = z
  .string()
  .transform((s) => s.normalize("NFC").replace(/\p{Zs}+/gu, " "))
  .pipe(z.string().trim().min(1).max(TEAM_NAME_MAX).refine((n) => /[\p{L}\p{N}]/u.test(n) && !UNSEEN.test(n)));
// PUT /me/tickets/:id/team: the lead's, until the start.
export const EditTeam = z.object({ name: TeamName });
// The booker's answers to the host's questions (EVENT18; questions.ts), one a booking: `q` the question's id. A choice as
// the event words it, "yes" or "no"; a blank one is no answer. Seen by the booker, the host's Admins and the event's lead
// only; gone 30 days after the event, or once the booking is cancelled. `ask`: the question's words as the app showed
// them. Always send it: words changed since are 409 `answers`, where without it a "yes" would answer the new ones.
export const Answers = z.array(z.object({ q: z.uuid(), ask: z.string().max(ASK_MAX).optional(), answer: Line(0, ANSWER_MAX) })).max(QUESTIONS_KEPT);
export type Answers = z.infer<typeof Answers>;
/** One as it's kept, with the question's words as the booker saw them. */
export type Answer = { q: string; ask: string; answer: string };
// PUT /me/tickets/:id/answers: all of them again, until the start. 409 `answers` as at booking.
export const TicketAnswers = z.object({ answers: Answers });
export type TeamSize = { min: number; max: number };
const seats = {
  ticketTypeId: z.uuid(),
  quantity: z.number().int().min(1).max(MAX_PER_BOOKING),
  names: Names.optional(), // everyone but the booker; optional, as apps from before APP18 don't send it
  teamName: TeamName.optional(), // on a team ticket (TierCard.team), and dropped on any other
  // An app that asks always sends it, [] too: then a needed answer missing, one that isn't a choice, or one to other words, is 409 `answers`
  // (read the event again). Left out, as apps from before EVENT18 do, it books without answers.
  answers: Answers.optional(),
};
const named = (b: { quantity: number; names?: string[] }) => !b.names?.length || b.names.length === b.quantity - 1;

// POST /events/:id/book and /pay take this and a `coupon` (BookRequest and PayRequest, money.ts).
export const NewBooking = z.object(seats).refine(named);
// PUT /me/tickets/:id/names: everyone but the booker, renamed; fewer on a free booking frees those seats. Until the start.
export const TicketNames = z.object({ names: Names });
export type NewBooking = z.infer<typeof NewBooking>;

// PUT /me/waitlist/:eventId (NB26): join a sold-out event's waitlist, or change how many. Everyone on it hears once when a
// seat frees; nothing is held. `reach`: how that alert would get to them now, null when nothing would.
export const JoinWaitlist = z.object({ quantity: z.number().int().min(1).max(MAX_PER_BOOKING) });
export type JoinWaitlist = z.infer<typeof JoinWaitlist>;
export type WaitlistJoined = { quantity: number; reach: "push" | "email" | null };
// GET /me/waitlist: the ones still waiting, latest joined first, and how an alert would reach the person now.
export type MyWaitlist = { waitlist: { eventId: string; quantity: number }[]; reach: WaitlistJoined["reach"] };

// The 8-character code's alphabet: Crockford's, less 0 and 1, so nothing reads as O, I or L (no U either).
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const CODE_LENGTH = 8;

// A booking as its holder reads it. `qr`, `code` and `link` are null unless it's confirmed, and so is `onlineLink`,
// the event's private link, which only ever comes with a ticket.
export type Ticket = {
  id: string;
  status: BookingStatus;
  quantity: number; // how many it admits
  admitted: number; // how many are in (check-in); attended is admitted > 0
  checkedInAt: string | null;
  qr: string | null;
  code: string | null;
  link: string | null; // heyorbit.in/t/<link>
  createdAt: string;
  cancelledAt: string | null;
  ticketType: { id: string; name: string; pricePaise: number }; // the price is 0 on one a coupon made free (EVENT19), as it cancels like a free one
  event: EventCard;
  onlineLink: string | null;
  refundAsk: TicketRefundAsk | null; // the holder's ask for a refund on it, if they made one
  changeRefund: { until: string; amountPaise: number } | null; // EVENT17: open after a move; POST /me/tickets/:id/change-refund
  paid?: TicketPaid | null; // null when it was free; optional: APIs before APP35 don't send it
  // Claim links (APP16), all optional as older APIs don't send them.
  claims?: { id: string; name: string | null; admitted: number }[]; // seats friends claimed off it, each a ticket of its own; `quantity` no longer has them
  claimable?: number; // how many a link can still give away; with a quantity of 1, passing the whole ticket on
  claimLink?: string | null; // heyorbit.in/claim/<link>, while it's open
  from?: { name: string | null } | null; // a claimed seat: whose booking it came off, and goes back to on a cancel
  passedTo?: { name: string | null } | null; // cancelled because it was passed on, and to whom
  // APP23, on a team ticket only: `open` seats nobody has claimed, `short` how many more the smallest team needs. Its lead
  // comes first. A team's ticket admits its holder alone, so its `quantity` is 1: the rest claim their own.
  team?: { name: string; lead: boolean; open: number; short: number; members: { name: string | null; lead: boolean; you: boolean }[] } | null;
  names?: string[]; // APP18: who the booker named, themselves left out; [] when nobody was asked. Never on the ticket's public link
  answers?: Answer[]; // EVENT18: what they told the host; never on the public link either. Optional, as older APIs don't send it
};
// POST /public/claim {link: TicketLink}: what a claim link gives. `from`: the holder's first name; `whole`: their whole
// ticket, not a seat on their booking. `team`: the hackathon team the seat is on (APP23). POST /me/claims {link} takes it: 201 with the Ticket.
export type ClaimOffer = { from: string | null; whole: boolean; ticketType: { name: string }; minAge: number | null; event: EventCard; team?: string | null };
// What was paid for a ticket: `amountPaise` in all, `feePaise` the booking fee in it (on top or included; Orbit's, never
// back on an ask), `backPaise` what asking for a refund would send back now. The rest was refunded already.
export type TicketPaid = { amountPaise: number; feePaise: number; backPaise: number };
// POST /me/tickets/:id/change-refund (EVENT17): what comes back; the app reads the ticket again.
export type ChangeRefunded = { amountPaise: number };
// The holder's ask (POST /me/tickets/:id/refund-request answers it too): one per ticket. `amountPaise` is what comes back
// if it's approved (the price, never the buyer fee); `answer` is the host's or Orbit's reason. Closed: the ticket went
// another way before anyone answered (the event was cancelled, say), so the ask is moot.
export type TicketRefundAsk = {
  status: "open" | "approved" | "declined" | "closed";
  amountPaise: number;
  answer: string | null;
  createdAt: string;
  decidedAt: string | null;
};

// POST /public/ticket {link}: a confirmed ticket by its link (heyorbit.in/t/<link>; P12.4), for whoever has the link,
// signed in or not: anyone who has it can get in. The link goes in the body, never a path, so the API's logs and error
// reports never hold it (the web's access log masks the page's own path: deploy/Caddyfile). A cancelled ticket has no link (it goes on a cancel), so it reads as an unknown one: a 404.
// Asked for too often is a 429, tooMany: try again in a minute, and never take it for a ticket that's gone.
export const TicketLink = z.object({ link: z.string().regex(/^[A-Za-z0-9_-]{32}$/) });
export type LinkedTicket = Pick<Ticket, "quantity" | "admitted" | "event" | "onlineLink"> & {
  qr: string;
  code: string;
  ticketType: { name: string; pricePaise: number };
  teamName?: string | null; // APP23, on a hackathon team's ticket
  teamOpen?: number; // and how many of its seats nobody has claimed
  paidPaise: number | null; // what was paid for it, any fee included; null when it was free
  hostSays: { text: string; at: string } | null; // the host's newest announcement this holder would have had
};

// GET /me/tickets: upcoming (confirmed, until the event ends) soonest first; the rest, cancelled ones too, newest first.
export type MyTickets = { upcoming: Ticket[]; past: Ticket[] };
