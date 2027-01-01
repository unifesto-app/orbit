import { z } from "zod";

// The notification kinds (Orbit notifications build plan, Claude Doc 39zppEh4XSQhFe33NRCBnS; approved 26 Nov 2026): what
// each message is, how much it matters, the ways it may go and whose inbox it lands in. Read by the API now and the apps
// and Galaxy later. The catalog is code, so the database holds only what changes at run time (switches, wording).
// Galaxy can switch a kind's channels off and reword it, but never change its level.

// Where people write to Orbit: the legal pages, and the reply-to on every email (owner, 18 Nov 2026: "Use hello@heyorbit.in").
export const CONTACT = "hello@heyorbit.in";

export const APPS = ["orbit", "launch", "station", "hq"] as const; // people app, Orbit Event Partner, Orbit Play Partner, Orbit HQ
export type InboxApp = (typeof APPS)[number];

export const CHANNELS = ["email", "push", "inbox"] as const; // never WhatsApp: it carries sign-in codes only (owner, 26 Nov 2026)
export type Channel = (typeof CHANNELS)[number];

// Must ignores switches, quiet hours and caps. Normal: push and inbox. Low: push and inbox, held in quiet hours, counted
// in the 5 a day cap.
export type Level = "must" | "normal" | "low";

// The inbox row's icon (app/src/inbox.ts).
export type InboxType = "announcement" | "reminder" | "follow" | "near" | "ticket" | "refund" | "inRoom" | "thanks" | "account";

// The person's switches (app/src/app/account/notifications.tsx): push one per area; email only for the optional emails
// (tickets, near and inRoom never email). Must kinds have none.
export const PUSH_SWITCHES = ["tickets", "reminders", "follows", "near", "announcements", "inRoom", "orbit", "yourHosts"] as const;
export type PushSwitch = (typeof PUSH_SWITCHES)[number];
export const EMAIL_SWITCHES = ["reminders", "follows", "announcements", "orbit", "yourHosts"] as const satisfies readonly PushSwitch[];
export type EmailSwitch = (typeof EMAIL_SWITCHES)[number];
// Stored and sent as "push.near", "email.follows".
export type SwitchKey = `push.${PushSwitch}` | `email.${EmailSwitch}`;
export const SWITCH_KEYS = [...PUSH_SWITCHES.map((s) => `push.${s}` as const), ...EMAIL_SWITCHES.map((s) => `email.${s}` as const)] as [SwitchKey, ...SwitchKey[]];

export type KindDef = {
  group: "account" | "booking" | "events" | "following" | "host" | "staff";
  level: Level;
  push: boolean;
  inbox: boolean;
  email: "always" | "fallback" | false; // "fallback": only when the push didn't land
  // Whose inbox it lands in; null with no inbox. "role": the role's app, from data.role (desk → station, anything
  // else, Crew too → launch). "launch" and "role" both go to station when data.hostKind is "venue": a Venue's team,
  // Admins and Desk alike, works in Play Partner. One about an event (data.eventId) stays in Event Partner, where a
  // Venue's events are run.
  app: InboxApp | "role" | null;
  type: InboxType;
  // The screen it opens in the people app (app/src/inbox.ts Opens); the API fills the id from the data (eventId,
  // venueId, claimId, hostId) and leaves it null when that id is missing. Host-app kinds name Event Partner's screens (refund,
  // event, money, host, shows: host/src/notices.ts pushHref), filled with the host and the event (api/src/notifications.ts
  // opensIn) in Event Partner only; in Play Partner they open nothing, bar its Today.
  opens: Target | null;
  vars: readonly string[]; // the data keys the wording may use
  switch: PushSwitch | null; // the person's switch that governs it; null for Must kinds
};

export type Target = "security" | "help" | "refunds" | "request" | "ticket" | "refund" | "event" | "book" | "room" | "slot" | "slotTicket" | "host" | "today" | "money" | "shows"; // book: the event's booking, by its slug; slot: a venue's Book a slot; slotTicket: a slot you booked; today: Play Partner's Today; money: Event Partner's Money; shows: the shows an act is on, on its host (EVENT25; a build without it opens the Inbox)

// Where a kind opens when the catalog doesn't say: a booking its ticket (a refund its refund), an event you hold a
// ticket for the ticket (inRoom its room, Thanks the event page, for Loved it), a followed host's or nearby event its
// page. Account, From Orbit, host and staff kinds name theirs or open nothing.
const targetOf = (group: KindDef["group"], type: InboxType): Target | null => {
  if (group === "booking") return type === "refund" ? "refund" : "ticket";
  if (group === "events") return type === "inRoom" ? "room" : type === "thanks" ? "event" : "ticket";
  if (group === "following") return type === "announcement" ? null : "event";
  return null;
};

// The plan's "Switch" column, by area: tickets for booking, Your hosts for the host apps, From Orbit for the account's
// optional email; events and following by what the message is.
const switchOf = (group: KindDef["group"], level: Level, type: InboxType): PushSwitch | null => {
  if (level === "must") return null;
  if (group === "booking") return "tickets";
  if (group === "host" || group === "staff") return "yourHosts";
  if (group === "account") return "orbit";
  if (type === "reminder") return "reminders";
  if (type === "inRoom") return "inRoom";
  if (type === "follow") return "follows";
  if (type === "near") return "near";
  return group === "following" ? "orbit" : "announcements"; // orbitNews; the hosts' event messages
};

// `ch`: P push, I inbox, E email always, e email only when the push didn't land.
const k = (
  group: KindDef["group"],
  level: Level,
  ch: string,
  app: InboxApp | "role" | null,
  type: InboxType,
  vars: readonly string[] = [],
  opens?: KindDef["opens"],
): KindDef => ({
  group,
  level,
  push: ch.includes("P"),
  inbox: ch.includes("I"),
  email: ch.includes("E") ? "always" : ch.includes("e") ? "fallback" : false,
  app: ch.includes("I") ? app : null,
  type,
  opens: opens === undefined ? targetOf(group, type) : opens,
  vars,
  switch: switchOf(group, level, type),
});

const acct = (level: Level, ch: string, vars: readonly string[] = [], opens: KindDef["opens"] = null) => k("account", level, ch, "orbit", "account", vars, opens);
const slot = (level: Level, ch: string, vars: readonly string[] = [], opens: KindDef["opens"] = "slot") => k("booking", level, ch, "orbit", "ticket", vars, opens);
const book = (level: Level, ch: string, type: InboxType = "ticket") => k("booking", level, ch, "orbit", type);
const ev = (level: Level, ch: string, type: InboxType, vars: readonly string[] = []) => k("events", level, ch, "orbit", type, vars);
const host = (level: Level, ch: string, app: InboxApp | "role" | null = "launch", vars: readonly string[] = [], opens?: KindDef["opens"]) =>
  k("host", level, ch, app, "account", vars, opens);
// Email, HQ's inbox (read there by staff only: me-notifications.ts) and HQ's push (HQ build plan PR 17).
const staff = (vars: readonly string[] = []) => k("staff", "must", "PIE", "hq", "account", vars);

const HOST = ["hostName"] as const;

export const KINDS = {
  // Account (people app)
  welcome: acct("normal", "E", ["name"]),
  signInMethodChanged: acct("must", "PIE", ["method", "change"], "security"),
  signInMethodChangeHeld: acct("must", "E", ["method", "change", "until"]),
  phoneMovedAway: acct("must", "E", ["phone"]),
  deletionScheduled: acct("must", "PIE", ["dueAt"], "security"),
  deletionCancelled: acct("must", "PIE", [], "security"),
  deletionBlocked: acct("must", "PIE", ["blockers"], "security"),
  accountDeleted: acct("must", "PIE", [], "security"),
  accountSuspended: acct("must", "E", ["until", "reason"]),
  accountLifted: acct("must", "E"),
  teamInvite: acct("must", "PIE", ["hostName", "role"], "host"),
  teamInviteWithdrawn: acct("must", "PIE", ["hostName", "contact"], "host"),
  staffDecision: acct("must", "PIE"),
  staffInvite: acct("must", "E"), // to an invited email (Galaxy staff plan, PR 8); a phone gets the link from the inviter
  supportReply: acct("must", "PIE", [], "help"), // lands in the app it was asked from (`inboxApp`, by `app`)
  dataExportReady: acct("must", "IE"),
  // Lands in the app it was asked from: a Venue's in Play Partner, the rest in Event Partner (`inboxApp`, by `kind`).
  // `name`, not hostName: the inbox row is from Orbit, not the host.
  eventRequestAnswered: k("account", "must", "PIE", "launch", "account", ["decision", "name", "reason", "kind"], "request"),
  inRoomCardRemoved: acct("must", "PIE", ["eventId", "title", "reason"]),
  inRoomBarred: acct("must", "PIE", ["reason"]),

  // Booking and tickets
  bookingConfirmed: book("must", "PIE"),
  paymentReceipt: book("must", "PIE"),
  paymentFailed: book("must", "PIE"),
  soldOutWhilePaying: book("must", "PIE"),
  paidTwice: book("must", "PIE"),
  refundApproved: book("must", "PIE", "refund"),
  refundDeclined: book("must", "PIE", "refund"),
  refundFailed: book("must", "PIE", "refund"),
  refundSent: book("must", "PIE", "refund"),
  bookingCancelled: book("must", "PIE"),
  // Claim links (APP16): to the friend, by the booker (or with `refunded`, when the booking's money went back, or `team`,
  // when their hackathon team's booking ended); the rest to the booker, `name` being the friend.
  seatTakenBack: k("booking", "must", "PIE", "orbit", "ticket", ["eventId", "title", "refunded", "team"], "event"),
  finishBooking: book("low", "PI"),
  seatForYou: book("must", "E"),
  seatClaimed: k("booking", "normal", "PIe", "orbit", "ticket", ["eventId", "title", "name"]),
  seatUnclaimed: k("booking", "normal", "PIe", "orbit", "ticket", ["eventId", "title", "name"]),
  leadHandover: book("normal", "PIe"),
  ticketPassed: k("booking", "must", "PIE", "orbit", "ticket", ["eventId", "title", "name"], "event"),
  ticketMoveConfirm: book("must", "PIE"),
  waitlistSeatsFree: k("booking", "normal", "PIe", "orbit", "ticket", ["eventId", "slug", "title", "hostName"], "book"), // NB26
  slotFreedAgain: slot("normal", "PI", ["hostName", "station", "start"]),
  slotCancelledByVenue: slot("must", "PIE"),
  slotReleased: slot("must", "PIE", ["hostName", "start"], "slotTicket"),
  slotConfirmed: slot("must", "PIE", ["hostName", "station", "start", "code"], "slotTicket"),

  // Events you hold a ticket for
  eventTomorrow: ev("normal", "PIe", "reminder", ["eventId", "title", "hostName", "startsAt"]),
  eventStartingSoon: ev("low", "PI", "reminder", ["eventId", "title", "hostName", "startsAt"]),
  eventChanged: ev("must", "PIE", "announcement", ["eventId", "title", "hostName", "startsAt", "was", "venue", "refundUntil"]),
  eventCancelled: ev("must", "PIE", "announcement"),
  hostAnnouncement: ev("normal", "PIE", "announcement", ["eventId", "title", "hostName", "text"]),
  thanksForComing: ev("normal", "PIe", "thanks", ["eventId", "title", "hostName", "startsAt", "letIn"]),
  inRoomAsk: ev("normal", "PI", "inRoom", ["eventId", "title"]), // never email (Feature 3)
  inRoomConnected: ev("normal", "PI", "inRoom", ["eventId", "title"]),
  inRoomRemoved: ev("normal", "I", "inRoom", ["eventId", "title"]),
  hackRoundOpen: ev("normal", "PIe", "announcement"),
  hackDeadline: ev("normal", "PIe", "reminder"),
  hackEntry: ev("normal", "PIe", "announcement"),
  hackLateEntry: ev("normal", "PIe", "announcement"),
  hackNeedsOne: ev("normal", "PIe", "announcement"),
  hackResults: ev("normal", "PIE", "announcement"),
  hackChanged: ev("must", "PIE", "announcement"),

  // Following, discovering, from Orbit
  followedHostEvent: k("following", "normal", "PIe", "orbit", "follow", ["hostId", "hostName", "eventId", "title"]), // hostId: the per-host cap
  savedEventOpens: k("following", "normal", "PIe", "orbit", "reminder", ["eventId", "title", "hostName"]), // APP21, once ever
  nearYou: k("following", "low", "PI", "orbit", "near", ["eventId", "title", "area", "startsAt"]), // APP21, one a day; never says why
  orbitNews: k("following", "low", "PIE", "orbit", "announcement"),
  orbitNotice: k("following", "must", "PIE", "orbit", "announcement"),

  // Host apps
  teamAccepted: host("must", "PIE", "launch", ["name", "role"], "host"),
  teamRoleStarted: host("normal", "PIE", "role", ["hostName", "role"], "host"),
  teamRemoved: host("normal", "PIE", "role", HOST),
  teamLeft: host("normal", "PIE", "launch", ["hostName", "name"], "host"),
  hostStatus: host("must", "PIE", "launch", ["hostName", "status"], "host"),
  // Not in the plan's tables, which fold them into hostStatus; the code calls them (default D1).
  hostVerified: host("must", "PIE", "launch", HOST, "host"),
  hostUnverified: host("must", "PIE", "launch", ["hostName", "reason"], "host"),
  hostVerifyDeclined: host("must", "PIE", "launch", ["hostName", "reason"], "host"), // EVENT23: its ask to be verified
  hostSuspended: host("must", "PIE", "launch", ["hostName", "reason"], "host"),
  hostLifted: host("must", "PIE", "launch", HOST, "host"),
  hostParentSet: host("must", "PIE", "launch", ["hostName", "parentName"], "host"),
  refundRequested: host("normal", "PIE", "launch", [], "refund"),
  payoutPaid: host("must", "PIE", "launch", [], "money"),
  payoutCancelled: host("must", "PIE", "launch", [], "money"),
  bankChecked: host("must", "PIE", "launch", [], "money"),
  bankChanged: host("must", "PIE", "launch", [], "money"),
  disputeHold: host("must", "PIE", "launch", [], "money"),
  feeChange: host("must", "PIE", "launch", [], "money"),
  eventTakenDown: host("must", "PIE", "launch", [], "event"),
  // A host's owner (EVENT27): offered, to who's offered it; asked, to the owner and every other Admin; closed, to who sent it.
  hostOwnerOffered: host("must", "PIE", "launch", ["hostName", "name", "until"], "host"),
  hostOwnerAsked: host("must", "PIE", "launch", ["hostName", "name", "why", "from"], "host"),
  hostOwnerClosed: host("must", "PIE", "launch", ["hostName", "name", "ask", "how", "reason", "until"], "host"),
  ownerChange: host("must", "PIE", "launch", ["hostName", "name", "you", "how", "until", "reason"], "host"),
  seriesDateKept: host("normal", "PIE", "launch", [], "event"),
  seriesDatesAdded: host("normal", "PIE", "launch", ["eventId", "title", "hostName"], "event"), // to each act host's Admins (EVENT16)
  eventSummary: host("normal", "PIE", "launch", [], "event"),
  // EVENT25: to an act's Admins, about a show it's on (`change`: added, removed, moved, cancelled, left); `hostId` is the
  // act's host. And to the event's Admins and Event lead, once an act has left it.
  showUpdate: host("normal", "PIE", "launch", ["eventId", "title", "hostName", "actName", "change", "name", "start", "venue", "later"], "shows"),
  actLeft: host("normal", "PIE", "launch", ["eventId", "title", "hostName", "actName", "start", "later"], "event"),
  // EVENT26: Orbit took a photo or the winners off an ended event's page (`what`: photo, winners). The inbox only.
  takenOff: host("normal", "I", "launch", ["eventId", "title", "what", "reason"], "event"),
  loveSummary: host("normal", "PIE", "launch", [], "event"),
  loveRemoved: host("normal", "PIE", "launch", [], "event"),
  slotBooked: host("normal", "PI", "station", ["hostName", "station", "start", "count"], "today"),
  slotCancelled: host("normal", "PI", "station", ["hostName", "station", "start", "count"], "today"),
  // An event at an Orbit venue (B51): the ask to the venue's Admins in Play Partner; the answer to the event host's Admins.
  venueAsked: host("normal", "PIE", "station", ["hostName", "venueName", "title", "start", "end"]),
  venueAccepted: host("normal", "PIE", "launch", ["venueName", "eventId", "title", "start", "end"], "event"),
  venueDeclined: host("normal", "PIE", "launch", ["venueName", "eventId", "title", "start", "end", "reason"], "event"),
  judgeReady: host("normal", "E", null),
  judgeDue: host("normal", "E", null),

  // Galaxy staff: email, the HQ inbox and HQ's push
  staffGrantAdded: staff(["roles", "reason"]),
  staffGrantStarted: staff(["role", "reason"]),
  staffGrantEnded: staff(["role", "reason"]),
  staffRiskyAction: staff(["action", "reason"]),
  staffHeavyPaging: staff(["pages"]),
  broadcastWaiting: staff(["title", "audienceCount"]),
  providerFailing: staff(),
  // Galaxy staff: a queue item waiting, to the holders of its feature (roles/access.ts tellQueue)
  staffNewRequest: staff(["again"]), // hosts; nothing the requester typed (it would reach lock screens unvetted)
  staffVerifyAsked: staff(), // requests; nothing the host typed, not even its name
  staffOwnerAsked: staff(), // requests; no names
  staffNewSupport: staff(["app"]), // queues
  staffNewReport: staff(["about", "title", "reason"]), // queues
  staffPayoutAsked: staff(["name", "title", "amountPaise"]), // money
  staffRefundFailed: staff(["title", "amountPaise"]), // money
  staffDispute: staff(["step", "title", "amountPaise", "respondBy"]), // disputes; step: opened, dueSoon, won or lost
} as const satisfies Record<string, KindDef>;

export type NoticeKind = keyof typeof KINDS;

export const isMust = (kind: NoticeKind) => KINDS[kind].level === "must";

// The inbox a kind lands in for this notice; null when it has none.
export const inboxApp = (kind: NoticeKind, data?: Record<string, unknown>): InboxApp | null => {
  if (kind === "eventRequestAnswered") return data?.kind === "venue" ? "station" : "launch";
  if (kind === "supportReply") return (APPS as readonly unknown[]).includes(data?.app) ? (data!.app as InboxApp) : "orbit";
  const app: InboxApp | "role" | null = KINDS[kind].app;
  if ((app === "launch" || app === "role") && data?.hostKind === "venue" && data.eventId === undefined) return "station";
  if (app !== "role") return app;
  return data?.role === "desk" ? "station" : "launch";
};

// ---------- The person's routes (/me, build plan PR 2) ----------

// The phone's push token for this sign-in. A token moves with its latest PUT.
export const PushDevice = z.object({
  app: z.enum(APPS),
  platform: z.enum(["ios", "android"]),
  env: z.enum(["sandbox", "production"]),
  token: z.string().min(1).max(512),
});
export type PushDevice = z.infer<typeof PushDevice>;

// One inbox row, as the app's InboxItem (app/src/inbox.ts) but with the catalog's kind.
// `picture`: what the row is about, read fresh with each page (me-notifications.ts): the event's 3:4 poster, else its
// host; the host's logo (null draws its monogram); null when it's from Orbit or what it's about isn't public any more.
export type InboxPicture = { event: { id: string; title: string; poster: string } } | { host: { id: string; name: string; logo: string | null } } | null;
export type InboxRow = { id: string; at: string; from: string; kind: NoticeKind; type: InboxType; text: string; picture: InboxPicture; opens: unknown; read: boolean };
export const INBOX_PAGE = 30;
// Newest first; `next` is the cursor for the page after, null on the last. `unread`: that app's whole inbox.
export type InboxPage = { items: InboxRow[]; unread: number; next: string | null };

// With no ids: everything in that app's inbox.
export const InboxRead = z.object({ app: z.enum(APPS), ids: z.array(z.uuid()).max(100).optional() });

// Every key filled in. Defaults: all on but push.near, which is on only with a city set; quiet hours on.
export type NotificationSettings = { push: boolean; quiet: boolean; switches: Record<SwitchKey, boolean> };
export const NotificationSettingsBody = z.object({
  push: z.boolean().optional(),
  quiet: z.boolean().optional(),
  switches: z.partialRecord(z.enum(SWITCH_KEYS), z.boolean()).optional(),
});
export type NotificationSettingsBody = z.infer<typeof NotificationSettingsBody>;

export const FollowNotify = z.object({ notify: z.enum(["all", "off"]) });

// ---------- Galaxy's Notifications (build plan PR 7) ----------

// A kill switch that is off: who, when, why. No row means on.
export type KillSwitch = { by: string | null; at: string; reason: string };
// One kind as Galaxy's Kinds tab shows it. `channels`: the ways it can go; `off`: those switched off.
export type GalaxyKind = { kind: NoticeKind; group: KindDef["group"]; level: Level; app: KindDef["app"]; channels: Channel[]; off: Partial<Record<Channel, KillSwitch>> };
// `all`: the whole-channel switches (kind *), which stop Must kinds too.
export type GalaxyKinds = { kinds: GalaxyKind[]; all: Partial<Record<Channel, KillSwitch>> };
export const SwitchBody = z.object({ off: z.boolean(), reason: z.string().trim().min(3).max(500) });

// One send in the delivery log. `to`: the email masked (a***@x.com), a device as "ios · orbit", else null; never a token.
export type DeliveryRow = { id: string; kind: string; channel: Channel; status: string; reason: string | null; to: string | null; tries: number; createdAt: string; sentAt: string | null };
export const DELIVERY_LOG_MAX = 100;
// `person`: the account found; null when only a contact matched (a notice to an address with no account), or for the
// latest sends to anyone (no search).
export type DeliveryLog = { person: { id: string; name: string | null } | null; deliveries: DeliveryRow[] };

// ---------- Galaxy's wording (build plan PR 8) ----------

// A placeholder is {name}, one of the kind's variables, filled from the notice's data. Anything else in braces stays.
const PLACEHOLDER = /\{(\w+)\}/g;
export const fillVars = (text: string, values: Record<string, string>) => text.replace(PLACEHOLDER, (m, n: string) => (Object.hasOwn(values, n) ? values[n]! : m));
// The placeholders in `text` that aren't among `names`, once each.
export const unknownVars = (text: string, names: readonly string[]) => [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!))].filter((n) => !names.includes(n));
// Email has subject + body, push title + body, inbox body.
export type Wording = { subject?: string | null; title?: string | null; body: string };
// GET /galaxy/notifications/templates/:kind. `vars`: each variable with its sample as shown; `code`: the wording in code,
// rendered with the samples; `saved`: Galaxy's, with placeholders, or null; `editable`: false where the code's wording
// changes with the situation, so it's edited in code only. `subjectOff`: variables an email subject may not use.
export type WordingChannel = {
  channel: Channel;
  editable: boolean;
  saved: (Wording & { updatedAt: string; by: string | null }) | null;
  code: Wording;
};
export type GalaxyWording = { kind: NoticeKind; vars: Record<string, string>; subjectOff: string[]; channels: WordingChannel[] };
export const PUSH_BODY_MAX = 300;
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !/[\r\n]/.test(s), "One line only.")
    .optional();
export const WordingDraft = z.object({
  subject: line(120),
  title: line(80),
  body: z.string().trim().min(1).max(1000),
});
// `readAt`: the saved row's updatedAt as the page read it; null when there was none.
export const WordingBody = WordingDraft.extend({ readAt: z.iso.datetime({ offset: true }).nullable() });
