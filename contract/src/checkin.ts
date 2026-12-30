import { z } from "zod";
import { MAX_PER_BOOKING } from "./bookings.ts";
import type { EventCard } from "./events.ts";
import type { EventFees, PayOrder } from "./money.ts";
import type { Question } from "./questions.ts";

// Check-in at an event's door (X5; Orbit flows: Event day). A started seat on the event's host (Admin or Crew) scans a
// ticket's QR or types its 8-character code; a group ticket asks how many are here. The door is open from 24 hours
// before the start until 3 hours after the end.

// POST /hosts/:hostId/check-in/scan. `text`: the 32-character QR, or the code (spaces and dashes are dropped).
export const Scan = z.object({ eventId: z.uuid(), text: z.string().trim().min(1).max(64) });
export type Scan = z.infer<typeof Scan>;

// POST /hosts/:hostId/check-in/:bookingId/admit and /undo: how many are in now (`total`), from the count the door last
// saw (`from`). Admit never lowers, undo never raises. If the count is already `total` it's a no-op 200 (a retry); if it
// moved off `from` meanwhile (another door), 409 `changed` with the fresh `guest`, so the door asks again.
const count = z.number().int().min(0).max(MAX_PER_BOOKING);
export const CheckInTotal = z.object({ from: count, total: count });
export type CheckInTotal = z.infer<typeof CheckInTotal>;

// A booking as the door sees it: never a contact.
export type DoorGuest = { id: string; name: string | null; quantity: number; admitted: number; checkedInAt: string | null; names?: string[]; team?: { name: string; lead: boolean; open: number } };
// `team` (APP23): a hackathon team's ticket, a ticket for one (`quantity` 1) whoever holds it: teammates come in on their
// own, so `open`, the seats on the lead's nobody has claimed, let nobody in till they're claimed.
// `names` (APP18): who a fest's booker is bringing, for the host's door only, never Galaxy; absent when none.

// Every scan answers 200 with one of these. Refusals carry no guest, so a wrong or dead ticket tells the door nothing
// about whose it is.
export const SCAN_REFUSALS = ["wrongEvent", "cancelled", "early", "ended", "unknown"] as const;
export type ScanRefusal = (typeof SCAN_REFUSALS)[number];
export type ScanResult =
  | { result: "in"; guest: DoorGuest } // a ticket for one, now in
  | { result: "ask"; guest: DoorGuest } // a group ticket: ask "How many are here?", then admit
  | { result: "already"; guest: DoorGuest; by: string | null } // everyone on it is in; `by` is the first name of who let them in
  | { result: ScanRefusal; message: string };

// GET /hosts/:hostId/events/:eventId/guests?q=: confirmed bookings, and the counts (booked seats, how many are in).
// `title`: the event's, for Crew, who read nothing else of it (B11). Optional: APIs before API1 don't send it.
// `minAge` (APP17): the door checks everyone's ID. Optional likewise.
export type DoorGuests = { guests: DoorGuest[]; booked: number; in: number; title?: string; minAge?: 18 | 21 | null };

// ---------- A walk-in pays at the door on their own phone (EVENT15) ----------

// GET /hosts/:hostId/events/:eventId/door-tickets: what a walk-in can take, online sales over or not. `max`: the most one
// QR can take; `left`: seats not booked, null with no limit. The fees: the sum before the QR is feeTerms on them.
export type DoorTickets = EventFees & { tickets: { id: string; name: string; pricePaise: number; max: number; left: number | null }[]; minAge: 18 | 21 | null };
// POST /hosts/:hostId/events/:eventId/door-sales: 201 with the DoorSale, whose QR is heyorbit.in/door/<link>.
export const NewDoorSale = z.object({ ticketTypeId: z.uuid(), quantity: z.number().int().min(1).max(MAX_PER_BOOKING) });
export type NewDoorSale = z.infer<typeof NewDoorSale>;
// GET /hosts/:hostId/door-sales/:id, which the Door reads every 2 seconds, and DELETE, which closes one nobody has taken.
// `waiting`: nobody has tapped Pay yet, for 10 minutes. `payer`: a first name. `failed`: they can try again on their
// phone. `paid`: let the guest in with check-in's own admit route. `refunded`: the money is on its way back, `reason` as
// refundSays takes it. `breakdown`: null when free.
export type DoorSale = { id: string; link: string; ticketType: { id: string; name: string }; quantity: number; breakdown: PayOrder["breakdown"] | null } & (
  | { state: "waiting" | "ended" }
  | { state: "paying" | "failed"; payer: string | null }
  | { state: "paid"; guest: DoorGuest }
  | { state: "refunded"; payer: string | null; reason?: string }
);
// POST /public/door {link: TicketLink}: the page the QR opens, signed in or not. Pay with POST /events/:id/pay, or /book
// when `breakdown` is null, sending the link as `door`. `used`: someone else's. `paid`: this person's, `bookingId` theirs.
// `questions`: only the ones that must be answered. Never who made it, or who took it.
export type DoorPage = {
  state: "open" | "used" | "ended" | "paid"; bookingId?: string; event: EventCard; ticketType: { id: string; name: string }; quantity: number;
  breakdown: PayOrder["breakdown"] | null; questions: Omit<Question, "off">[]; minAge: 18 | 21 | null; askNames: boolean;
};

// ---------- Galaxy (holders of Hosts) ----------

// GET /galaxy/check-in?page=: events whose door is open or that ended in the last 7 days.
export type CheckInEvent = { id: string; title: string; hostId: string; hostName: string; startsAt: string; endsAt: string; booked: number; in: number };
export type CheckInEvents = { events: CheckInEvent[]; total: number; page: number; pageSize: number };
// GET /galaxy/check-in/:eventId: the event and its checked-in bookings, `by` the name of who let them in.
export type CheckedIn = DoorGuest & { by: string | null };
export type CheckInEventPage = { event: CheckInEvent; guests: CheckedIn[] };
// POST /galaxy/check-in/:bookingId/undo: a risky action, so it takes a reason.
export const StaffUndo = CheckInTotal.extend({ reason: z.string().trim().min(3).max(500) });
export type StaffUndo = z.infer<typeof StaffUndo>;
