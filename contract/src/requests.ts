import { z } from "zod";
import { EventCategory, When } from "./events.ts";
import { CityName, HostKind } from "./roles.ts";
import type { HostStatus, OwnerWhy } from "./hosts.ts";
import { Text } from "./text.ts";

// Event Requests (Orbit flows: Hosts, H1.1–H1.7; docs/context/event-partner-api.md 2b): anyone signed in asks to host,
// with the host and its first event; staff approve, ask for changes or decline in Galaxy. One open request per person.

export const REQUEST_STATUSES = ["open", "changes", "approved", "declined", "withdrawn"] as const;
export const RequestStatus = z.enum(REQUEST_STATUSES);
export type RequestStatus = z.infer<typeof RequestStatus>;

export const RequestHost = z.object({
  name: Text(1, 100),
  kind: HostKind,
  city: CityName,
  about: Text(1, 2000).nullable().default(null),
});
export type RequestHost = z.infer<typeof RequestHost>;

export const RequestEvent = z.object({
  title: Text(1, 120),
  category: EventCategory,
  startsAt: When,
  venue: Text(1, 120).nullable().default(null), // as typed: the place search comes when the draft is edited
  paid: z.boolean(),
  expectedSize: z.number().int().min(1).max(1_000_000).nullable().default(null),
});
export type RequestEvent = z.infer<typeof RequestEvent>;

// Only Venues and Performers may come without an event (Hosts decision 23).
const NO_EVENT_KINDS: readonly string[] = ["venue", "performer"];
// POST /event-requests, and PATCH /me/event-request (the whole request again).
export const NewEventRequest = z
  .object({ host: RequestHost, event: RequestEvent.nullable().default(null) })
  .refine((b) => b.event !== null || NO_EVENT_KINDS.includes(b.host.kind), { message: "Tell us about your first event", path: ["event"] });
export type NewEventRequest = z.infer<typeof NewEventRequest>;

// POST /galaxy/event-requests/:id/approve | changes | decline. For changes and decline, the requester reads it.
export const DecideRequest = z.object({ reason: Text(3, 500) });

// What the API answers: the requester and Galaxy read the same shape (Galaxy adds who sent it).
export type EventRequest = {
  id: string;
  status: RequestStatus;
  note: string | null;
  host: RequestHost;
  event: RequestEvent | null;
  hostId: string | null;
  eventId: string | null;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
};
// Galaxy: who sent it, contacts masked as on a host's staff page. `kind` tells it from a verify ask; optional, as older
// APIs don't send it.
type Sender = { id: string; name: string | null; phone: string | null; email: string | null };
export type StaffEventRequest = EventRequest & { kind?: "host"; user: Sender; decidedBy: string | null };

// The queue's second kind (EVENT23): a host's Admin asks Orbit to verify it. GET /galaxy/event-requests?kind=verify lists
// them; the list without `kind` never does. Approve and changes answer 404: Verify is POST /galaxy/hosts/:id/verify.
// The third (EVENT27), `owner`, the same way: a host's Admin asks Orbit to be its owner. Approve is POST …/:id/owner.
export const REQUEST_KINDS = ["host", "verify", "owner"] as const;
export const RequestKind = z.enum(REQUEST_KINDS);
export type RequestKind = z.infer<typeof RequestKind>;
// `host` is the host as it is now, `askedName` its name when it asked. `link` goes once the asker's account is deleted.
type RequestedHost = {
  id: string; slug: string; name: string; kind: RequestHost["kind"]; city: string; about: string | null; logo: string | null; website: string | null;
  status: HostStatus; visibility: "public" | "private"; verified: boolean; followers: number;
};
export type StaffVerifyRequest = {
  id: string;
  kind: "verify";
  status: RequestStatus;
  note: string | null; // Orbit's reason, once declined
  link: string | null;
  askedName: string;
  host: RequestedHost;
  user: Sender;
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
};
// A change of a host's owner (EVENT27). Asks, and once approved the hand overs too (`why` null: the owner offered it), so
// Undo reaches both; an offer that hasn't landed is never shown. `user` sent it.
type Named = { id: string; name: string | null };
export type StaffOwnerRequest = {
  id: string;
  kind: "owner";
  status: Exclude<RequestStatus, "changes">;
  note: string | null; // Orbit's reason, once declined
  why: OwnerWhy | null;
  askedName: string;
  host: RequestedHost;
  user: Sender;
  to: Sender; // who'd get the host, or got it
  from: Sender; // its owner when it was sent
  owner: Sender; // its owner now
  decideFrom: string | null; // when an ask may first be approved; null on a hand over
  undoesLater: boolean; // it isn't the last change of owner: undoing it undoes others too
  canUndo: boolean; // it landed and isn't undone, and `from` can take the host back; every change since is undone with it
  undoneAt: string | null; // an approved one staff undid
  createdAt: string;
  updatedAt: string;
  decidedAt: string | null;
  decidedBy: string | null; // staff; on a hand over who accepted; on a stopped ask who stopped it, null if its sender did or an undo closed it
  evidence?: OwnerEvidence; // GET /galaxy/event-requests/:id and the answers to approve, decline and undo; never in the list, nor for staff it's about or on the host
};
// What Orbit already holds, for deciding an ask.
export type OwnerEvidence = {
  ownerSince: string | null; // when `from` became the owner; null once the host isn't theirs
  ownerLastActiveAt: string | null; // `from`'s last use of Orbit, on any device
  ownerSuspended: boolean;
  ownerTold: { channel: "email" | "push"; status: string }[]; // how our message to them went (DeliveryRow's status); empty after 180 days
  adminSince: string | null; // `to`'s seat on the host
  addedBy: Named | null;
  bankChangedAt: string | null;
  payouts: { count: number; amountPaise: number }; // asked for, not yet paid or cancelled
  otherAdmins: Named[]; // besides `to` and `from`
  adminsGone: (Named & { at: string; by: Named | null })[]; // off the team from 30 days before the ask, latest first; `by` null: they left themselves
  earlierAsks: number; // on this host, by anyone, whatever became of them
};
// GET /galaxy/event-requests/:id answers any of them.
export type StaffRequest = StaffEventRequest | StaffVerifyRequest | StaffOwnerRequest;
