import { sql } from "drizzle-orm";
import { type AnyPgColumn, bigint, boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { AgendaItem, Answer, AutoMessages, BroadcastChannel, BroadcastSegment, DisputeFee, EventDetails, EventLanguage, EventWinner, FaqItem, LoveTag, PersonLink, Question, RefundCutoff, RequestEvent, RequestHost, RolePage, RoomReach, SignFields, Week } from "@orbit/contract";

// The User flow's tables (Orbit flows: User). Migrated people keep their Unifesto ids, so `id` takes any UUID.
// Phone and email are the ways in by code; Google and Apple live in `identities`, passkeys in `passkeys`.

const at = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name"), // null only on migrated and host-added accounts, until About you
  // E.164, +91 only. Null for migrated "+0" placeholders and after "Not me, start fresh" moved the number away.
  phone: text("phone").unique(),
  phoneVerifiedAt: at("phone_verified_at"),
  email: text("email").unique(), // lowercased; an invite placeholder's is unverified until a code proves it
  emailVerifiedAt: at("email_verified_at"),
  dob: date("dob", { mode: "string" }), // only support changes it after sign-up
  gender: text("gender"),
  photo: text("photo"),
  city: text("city"), // for new events nearby: a name from @orbit/contract's allCities, never a Google place; seen by nobody else
  // Suspended until `suspendedUntil`, or for good when that is null. Set in Galaxy.
  suspendedAt: at("suspended_at"),
  suspendedUntil: at("suspended_until"),
  suspensionReason: text("suspension_reason"),
  // Account deletion: asked for at `deletionRequestedAt`, runs at `deletionDueAt` (30 days on) unless kept. Once run,
  // `deletedAt` is set and the person's details are scrubbed; the row stays for bookings and payments.
  deletionRequestedAt: at("deletion_requested_at"),
  deletionDueAt: at("deletion_due_at"),
  deletedAt: at("deleted_at"),
  // When "Is this you?" was last answered yes: a phone code opened the account on a device it hadn't used. For 7 days a
  // phone code alone can't remove or replace the account's other ways in (User flow, the recycled-SIM guard).
  newDevicePhoneAt: at("new_device_phone_at"),
  // Orbit's platform owner: every staff feature, can't be removed or suspended. Set once by the migration; no route
  // sets it, and at most one account holds it.
  platformOwner: boolean("platform_owner").notNull().default(false),
  // The kinds of event they like (category slugs, GET/PUT /me/interests): null until picked or skipped, [] once skipped.
  interests: jsonb("interests").$type<string[]>(),
  // For you this week (picks/, APP20): off is Don't personalise. `picksSince`: Reset my picks, or personalising turned back
  // on; what they did before it doesn't count.
  personalise: boolean("personalise").notNull().default(true),
  picksSince: at("picks_since"),
  // Barred from every inRoom by staff (rooms.ts): can't join or be seen in any room until staff unbar them.
  inRoomBarredAt: at("in_room_barred_at"),
  inRoomBarredBy: uuid("in_room_barred_by").references((): AnyPgColumn => users.id),
  // When they joined the heyorbit.in waitlist, merged by phone when the waitlist was removed (4 Dec 2026); null for everyone else.
  waitlistedAt: at("waitlisted_at"),
  // An App Store or Play reviewer's account (auth/review.ts): which app's, one each; or one of the five made-up guests in
  // Orbit's reviewer's demo room (auth/review-room.ts). Only the seeds set it. Kept through a deletion's scrub, so the
  // row stays out of analytics. Plain text in the database (0045), so a new mark needs no migration.
  review: text("review", { enum: ["orbit", "launch", "station", "hq", "guest1", "guest2", "guest3", "guest4", "guest5"] }).unique(),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [uniqueIndex("users_one_platform_owner").on(t.platformOwner).where(sql`${t.platformOwner}`)]);

// A host: whoever runs events (Orbit flows: Hosts). Live at once, unverified until staff verify it.
export const hosts = pgTable("hosts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(), // the name in lowercase with hyphens, plus a short random ending
  kind: text("kind").notNull(),
  city: text("city").notNull(),
  status: text("status", { enum: ["live", "paused", "suspended", "archived"] }).notNull().default("live"),
  // Suspended along with this account, its only Admin; lifting that account's suspension lifts the host's.
  suspendedWith: uuid("suspended_with").references(() => users.id),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  about: text("about"), // plain text
  website: text("website"), // https only
  clip: text("clip"), // APP24: one Spotify, YouTube or Instagram link, as contract/src/clip.ts writes it
  // Uploaded by PUT /hosts/:id/logo (square) and /banner (4:3); whole links to /media/hosts/...
  logo: text("logo"),
  banner: text("banner"),
  // Private: no public page, and its events are link-only (Hosts flow).
  visibility: text("visibility", { enum: ["public", "private"] }).notNull().default("public"),
  verifiedAt: at("verified_at"),
  verifiedBy: uuid("verified_by").references(() => users.id),
  // A club under a host, one level deep (Hosts decision 3). Nothing is inherited.
  parentId: uuid("parent_id").references((): AnyPgColumn => hosts.id),
  ownerSince: at("owner_since"), // EVENT27: when its owner last changed (hosts/owner.ts); null for a first owner
  suspendReason: text("suspend_reason"), // what staff said, shown to the host's Admins
  liftTo: text("lift_to", { enum: ["live", "paused", "archived"] }), // where a staff lift returns a staff-suspended host
  // How Orbit's 5% fee splits (owner, 25 Nov 2026): 3% from the buyer + 2% from the host, or 5% from the buyer + 0%; the
  // host's Admins pick it (PATCH /hosts/:id), staff can set it in Galaxy Fees. `feeIncluded` (Galaxy Fees only) carves
  // the buyer fee out of the price instead of adding it. Each payment freezes both at sale.
  feePlan: text("fee_plan", { enum: ["3+2", "5+0"] }).notNull().default("3+2"),
  feeIncluded: boolean("fee_included").notNull().default(false),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => [index().on(t.parentId)]);

// Every slug a host has had, the current one included: old links keep working and nobody can take a host's old link.
export const hostSlugs = pgTable("host_slugs", {
  slug: text("slug").primaryKey(),
  hostId: uuid("host_id").notNull().references(() => hosts.id),
  createdAt: at("created_at").notNull().defaultNow(),
});

// A host's own domain (WEB28, hosts/domains.ts), one each. `cloudflareId`: its custom hostname there, which holds the
// certificate; null until the host's own TXT record has shown the domain is theirs, and only then is the name held.
// `liveAt`: when Cloudflare last said it's ready; only a live one opens the host's page.
export const hostDomains = pgTable(
  "host_domains",
  {
    hostId: uuid("host_id").primaryKey().references(() => hosts.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    cloudflareId: text("cloudflare_id"),
    liveAt: at("live_at"),
    checkedAt: at("checked_at"),
    missedAt: timestamp("missed_at", { withTimezone: true }), // when its TXT was first found gone, while it still stands
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("host_domains_proved").on(t.domain).where(sql`${t.cloudflareId} is not null`)],
);

// Follow keeps a host and gives no role (Discover flow). Hosts that go private or off the air are hidden, never deleted.
export const follows = pgTable(
  "follows",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    hostId: uuid("host_id").notNull().references(() => hosts.id),
    notify: text("notify", { enum: ["all", "off"] }).notNull().default("all"), // its new events: told, or not
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.hostId] }), index().on(t.hostId)],
);

// What a person saved and the lists they made (Saved events and lists doc). Private: nothing public reads these.
// An event that can't be opened any more (draft, host off the air) keeps its row, hidden by the reads, never deleted.
export const saves = pgTable(
  "saves",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    savedAt: at("saved_at").notNull().defaultNow(),
    // Saved before booking opened, and not told yet (APP21; event-pushes.ts).
    waits: boolean("waits").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index().on(t.eventId), index("saves_waiting").on(t.eventId).where(sql`${t.waits}`)],
);

// I'm interested on an event's page (orbit-pm X13), apart from Save: its count is public, who never is.
export const eventInterests = pgTable(
  "event_interests",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index().on(t.eventId)],
);

// Loved it (loves.ts): a heart on an event you went to, once it's over. One per person per event, kept by the key.
// A row alone isn't proof: check-in can be undone and a booking refunded after the love, so a count (W12) keeps only
// loves that still have a confirmed, admitted booking.
export const eventLoves = pgTable(
  "event_loves",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    createdAt: at("created_at").notNull().defaultNow(),
    tags: text("tags").array().$type<LoveTag[]>().notNull().default(sql`'{}'::text[]`), // what was good (contract LOVE_TAGS)
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index().on(t.eventId)],
);

// For you this week (picks/, APP20). What a person keeps out of it: Not for me (the event's whole series; the row goes 90
// days after the event) and Hide this host. Private: no host or staff route reads these.
export const notForMe = pgTable(
  "not_for_me",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] }), index().on(t.eventId)],
);
export const hiddenHosts = pgTable(
  "hidden_hosts",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    hostId: uuid("host_id").notNull().references(() => hosts.id),
    at: at("at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.hostId] }), index().on(t.hostId)],
);

// What was shown and opened, a row per person, event and India day, kept 90 days. `why`: the reason's kind, not its words.
export const pickLog = pgTable(
  "pick_log",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    position: integer("position").notNull(), // from 1
    why: text("why"),
    fresh: boolean("fresh").notNull(),
    shownAt: at("shown_at").notNull(),
    openedAt: at("opened_at"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId, t.day] }), index().on(t.eventId), index().on(t.shownAt)],
);

// Of the people who booked `from`, how many also booked `to` at another host, and their share. Keys are "h:<host id>" or
// "c:<category>"; rebuilt nightly, only pairs with 20 people or more, and nobody named.
export const coBookings = pgTable(
  "co_bookings",
  { from: text("from_key").notNull(), to: text("to_key").notNull(), people: integer("people").notNull(), share: doublePrecision("share").notNull() },
  (t) => [primaryKey({ columns: [t.from, t.to] })],
);

// The id is the app's own (`l_…`), so it can draw a new list before the API answers.
export const lists = pgTable(
  "lists",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    name: text("name").notNull(),
    touchedAt: at("touched_at").notNull().defaultNow(), // made, or last added to
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);

export const listEvents = pgTable(
  "list_events",
  {
    userId: uuid("user_id").notNull(),
    listId: text("list_id").notNull(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.listId, t.eventId] }),
    index().on(t.eventId),
    foreignKey({ columns: [t.userId, t.listId], foreignColumns: [lists.userId, lists.id] }).onDelete("cascade"),
  ],
);

// A place on a host's team, from invite to end. With no event: Admin, or crew on a Venue host, which is Desk (Play: the
// counter). On one event (B10): its Event lead or its Crew, which end when its check-in closes (roles/rules.ts,
// doorClosed) and give nothing on the host or its other events (roles/access.ts, eventTeamOf).
// An invite is keyed by the phone or email it was sent to; no account is made for it. Rows end, never go, so who was
// on a team stays known (staff can't act on a host they left in the last 30 days).
export const teamRoles = pgTable(
  "team_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => hosts.id),
    role: text("role", { enum: ["admin", "lead", "crew"] }).notNull(),
    // The one event the seat is on, set from the event's own row. A deleted event takes its seats: never set null, which
    // would make an event's Crew the host's Desk.
    eventId: uuid("event_id").references(() => events.id, { onDelete: "cascade" }),
    contact: text("contact").notNull(), // E.164 or lowercased email the invite went to
    userId: uuid("user_id").references(() => users.id), // set on Accept
    addedBy: uuid("added_by")
      .notNull()
      .references(() => users.id),
    addedAt: at("added_at").notNull(),
    acceptedAt: at("accepted_at"),
    startedAt: at("started_at"), // Admin starts once the adder confirms it's the right person
    endedAt: at("ended_at"),
    endedBy: uuid("ended_by").references(() => users.id),
    endReason: text("end_reason", { enum: ["withdrawn", "removed", "left", "expired", "deleted"] }),
  },
  (t) => [
    // One open place per contact and per person on the host itself, so removing them removes them; and the same on each
    // event. A lapsed invite is ended (`expired`) by the next one, so it never holds these.
    uniqueIndex("team_roles_one_open_per_contact").on(t.hostId, t.contact).where(sql`${t.endedAt} is null and ${t.eventId} is null`),
    uniqueIndex("team_roles_one_open_per_person").on(t.hostId, t.userId).where(sql`${t.endedAt} is null and ${t.userId} is not null and ${t.eventId} is null`),
    uniqueIndex("team_roles_one_open_per_event_contact").on(t.eventId, t.contact).where(sql`${t.endedAt} is null and ${t.eventId} is not null`),
    uniqueIndex("team_roles_one_open_per_event_person").on(t.eventId, t.userId).where(sql`${t.endedAt} is null and ${t.userId} is not null and ${t.eventId} is not null`),
    uniqueIndex("team_roles_one_lead_per_event").on(t.eventId).where(sql`${t.endedAt} is null and ${t.role} = 'lead'`),
    // An Admin is on the whole host and a lead on one event; crew is either (Desk, or an event's Crew).
    check("team_roles_role_scope", sql`(${t.role} = 'admin' and ${t.eventId} is null) or (${t.role} = 'lead' and ${t.eventId} is not null) or ${t.role} = 'crew'`),
    index().on(t.userId),
    index().on(t.contact),
    index().on(t.eventId), // a deleted event's cascade
  ],
);

// ---------- Events (Orbit flows: Hosts, Discover): a host's event from draft to cancelled, and its ticket types ----------

// An event. Saved as a draft from its name on, so everything but the title is empty until the host fills it in; what
// publishing needs is checked at publish, not here. There's no unpublish: a published event is edited or cancelled. A
// draft, or a cancelled event with no money on it, can be deleted.
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => hosts.id),
    slug: text("slug").notNull().unique(), // global: heyorbit.in/event/<slug>; the title plus 6 random characters, made at creation
    status: text("status", { enum: ["draft", "published", "cancelled"] }).notNull().default("draft"),
    // Public in discover, or reachable only by its link (Discover decision 10). A private host's events are all link-only.
    visibility: text("visibility", { enum: ["public", "link"] }).notNull().default("public"),
    title: text("title").notNull(),
    // A slug from @orbit/contract's categories. Null on a draft; checked in the contract like `hosts.kind`, with no
    // database list because the category list changes.
    category: text("category"),
    startsAt: at("starts_at"),
    endsAt: at("ends_at"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"), // India time unless the host changes it (Hosts flow)
    // The place. The contract needs all of it; the database is looser on purpose, since an event stored without
    // coordinates still matches by city name (Discover flow). Coordinates are for nearby search and the event-day window.
    venue: text("venue"),
    address: text("address"),
    area: text("area"), // the locality cards show: "Jubilee Hills"
    city: text("city"), // a name from @orbit/contract's allCities
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    placeId: text("place_id"), // the place search's id: "At [venue]" is offered when it matches a Venue host's place
    // The Orbit venue it asked to hold its hours, for as long as its place is still there (API25): Publish waits for that
    // venue's hold. Kept when the ask ends; gone when the event goes somewhere else (editOne, events/routes.ts).
    venueHostId: uuid("venue_host_id").references((): AnyPgColumn => venues.hostId),
    online: boolean("online").notNull().default(false), // alone it shows "Online"; with a venue, "Also online"
    onlineLink: text("online_link"), // private: comes with the ticket, never on the page; may be added after `online` is set
    // Images (Discover slice 1): the 3:4 poster, and an optional 4:3 the page shows instead; `wideEdge` is the 4:3's top
    // row as #rrggbb; each tone is the image's dominant colour, a card tint while it loads.
    poster: text("poster"),
    posterTone: text("poster_tone"),
    wide: text("wide"),
    wideEdge: text("wide_edge"),
    wideTone: text("wide_tone"),
    about: text("about"), // plain text
    agenda: jsonb("agenda").$type<AgendaItem[]>().notNull().default([]),
    faq: jsonb("faq").$type<FaqItem[]>().notNull().default([]),
    terms: jsonb("terms").$type<string[]>().notNull().default([]), // the host's own, shown above Orbit's defaults
    vibes: jsonb("vibes").$type<string[]>().notNull().default([]), // "What it's like" tags, after the category
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    publishedAt: at("published_at"), // when it first went live; later edits don't move it
    cancelledAt: at("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelReason: text("cancel_reason"), // the host's reason, which every ticket holder gets
    // B50, written by the cancel itself (`cancelling`): who cancelled it, its host or Orbit's staff, and what the cancel
    // charged the host: Orbit's buyer fee and commission on every sale it refunded (cancelCharge). Events cancelled
    // before B50 have neither, and no charge: their hosts were shown none.
    cancelledAs: text("cancelled_as", { enum: ["host", "orbit"] }),
    // EVENT17 widens it: change refunds (movedAt) add their charge here too, so it is every refund the host caused.
    cancelChargePaise: integer("cancel_charge_paise").notNull().default(0),
    // EVENT17: when the start last moved by more than 2 hours or the place changed (changeOf). Holders whose order came
    // before it may take everything back until the earlier of 7 days after it and the new start (POST
    // /me/tickets/:id/change-refund).
    movedAt: at("moved_at"),
    // EVENT17: the start a refund-opening move is measured from, so small moves add up: the start before the first told
    // change since the last refund-opening one, or that one's new start. Null until a published event's date or place changes.
    movedFrom: at("moved_from"),
    // The host's switches for the automatic reminders to ticket holders (notifications PR 10).
    autoMessages: jsonb("auto_messages").$type<AutoMessages>().notNull().default({ tomorrow: true, startingSoon: true, thanks: true }),
    // What the category's page shows beyond the basics (@orbit/contract's EventDetails, checked there only), the meetup
    // switch letting checked-in guests meet in the app, and an age, checked at booking and at a claim (APP17).
    details: jsonb("details").$type<EventDetails>().notNull().default({}),
    inRoom: boolean("in_room").notNull().default(false),
    minAge: integer("min_age").$type<18 | 21>(),
    // What's spoken or sung (APP22), in Orbit's order; "none" (No words) alone; {} when the host hasn't said.
    languages: text("languages").array().$type<EventLanguage[]>().notNull().default([]),
    // EVENT21: how long before the start the host's own say on refund asks ends (@orbit/contract's hostUntil).
    refundCutoffHours: integer("refund_cutoff_hours").$type<RefundCutoff>().notNull().default(24),
    // EVENT18: what's asked at booking, in order; `off` ones the host stopped asking, kept while their answers are.
    questions: jsonb("questions").$type<Question[]>().notNull().default([]),
    // EVENT16: the series the event is a date of, and which date (0 is the draft it came from). Null on a lone event.
    seriesId: uuid("series_id").references((): AnyPgColumn => eventSeries.id),
    seriesIndex: integer("series_index"),
    // EVENT26: what the host adds once it has ended (events/after.ts), and the event its page sends people to next.
    after: jsonb("after").$type<{ setlist?: string[]; winners?: EventWinner[] }>().notNull().default({}),
    nextEventId: uuid("next_event_id").references((): AnyPgColumn => events.id, { onDelete: "set null" }),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Also the series' index: series_id leads it.
    unique("events_series_index").on(t.seriesId, t.seriesIndex),
    check("events_series_both", sql`(${t.seriesId} is null) = (${t.seriesIndex} is null)`),
    check("events_ends_after_starts", sql`${t.endsAt} is null or ${t.startsAt} is null or ${t.endsAt} > ${t.startsAt}`),
    // The place is all or nothing; the point comes with a venue and sits inside India, as the contract's Place does.
    check("events_place_all_or_nothing", sql`(${t.venue} is null) = (${t.address} is null) and (${t.venue} is null) = (${t.area} is null) and (${t.venue} is null) = (${t.city} is null)`),
    check("events_point_both_or_neither", sql`(${t.lat} is null) = (${t.lng} is null)`),
    check("events_point_needs_venue", sql`${t.lat} is null or ${t.venue} is not null`),
    check("events_refund_cutoff", sql`${t.refundCutoffHours} in (6, 12, 24, 48, 168)`),
    check("events_min_age", sql`${t.minAge} in (18, 21)`),
    check("events_languages", sql`${t.languages} <@ array['telugu', 'hindi', 'english', 'urdu', 'none']::text[] and (not 'none' = any(${t.languages}) or cardinality(${t.languages}) = 1)`),
    check("events_point_in_india", sql`${t.lat} is null or (${t.lat} between 6 and 37.5 and ${t.lng} between 68 and 97.5)`),
    check("events_cancelled_as", sql`${t.cancelledAs} in ('host', 'orbit')`),
    check("events_cancel_charge", sql`${t.cancelChargePaise} >= 0`),
    index().on(t.hostId, t.startsAt), // a host's events
    index().on(t.status, t.startsAt), // discover lists
    index().on(t.status, t.endsAt), // "upcoming" is until the end
  ],
);

// EVENT16 (plan F42 B14): a repeat, weekly or monthly, until a date or for 2 to 52 dates. A draft carries it; publish
// makes its first dates (each its own event, events.series_id), and "Add dates" the next.
export const eventSeries = pgTable(
  "event_series",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => hosts.id),
    every: text("every", { enum: ["week", "month"] }).notNull(),
    until: at("until"),
    count: integer("count"),
    // Where "Add dates" puts date k: the rule's date k from `anchor` (date 0's start at publish), moved by shift_ms,
    // length_ms long. An edit of the rest adds to both; a one-date edit leaves them.
    anchor: at("anchor").notNull(),
    shiftMs: bigint("shift_ms", { mode: "number" }).notNull().default(0),
    lengthMs: bigint("length_ms", { mode: "number" }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("event_series_every", sql`${t.every} in ('week', 'month')`),
    check("event_series_one_end", sql`(${t.until} is null) <> (${t.count} is null)`),
    check("event_series_count", sql`${t.count} is null or ${t.count} between 2 and 52`),
  ],
);

// Every slug an event has had, the current one included: old links redirect to the current one (307) and are never
// given to another event.
export const eventSlugs = pgTable("event_slugs", {
  slug: text("slug").primaryKey(),
  eventId: uuid("event_id")
    .notNull()
    .references(() => events.id, { onDelete: "cascade" }),
  createdAt: at("created_at").notNull().defaultNow(),
});

// A kind of ticket on an event ("General", "Early bird"). Price is whole paise, 0 for free.
export const ticketTypes = pgTable(
  "ticket_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }), // deleting a draft takes its tiers; one with money on it is held by the bookings FK
    name: text("name").notNull(),
    pricePaise: integer("price_paise").notNull().default(0),
    quantity: integer("quantity"), // null: no limit
    salesStartAt: at("sales_start_at"),
    salesEndAt: at("sales_end_at"),
    note: text("note"), // "One ticket covers four people"
    perPersonLimit: integer("per_person_limit").notNull().default(10), // most one person can book in a go (Booking flow)
    team: boolean("team").notNull().default(false), // a hackathon's team ticket (APP23): one booking is one team, sized by the event's teamMin and teamMax
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("ticket_types_per_person_limit", sql`${t.perPersonLimit} between 1 and 10`),
    check("ticket_types_price_not_negative", sql`${t.pricePaise} >= 0`),
    check("ticket_types_quantity_positive", sql`${t.quantity} is null or ${t.quantity} > 0`),
    check("ticket_types_sales_end_after_start", sql`${t.salesEndAt} is null or ${t.salesStartAt} is null or ${t.salesEndAt} > ${t.salesStartAt}`),
    index().on(t.eventId),
  ],
);

// A host's coupons (EVENT19; coupons.ts), 20 an event. How many are used is counted from the orders and never kept here.
export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }), // as ticket types; one with an order is held by the payments FK
    code: text("code").notNull(), // in capitals
    percent: integer("percent"), // off each ticket: this, or an amount
    offPaise: integer("off_paise"),
    uses: integer("uses"), // tickets; null: no limit
    endsAt: at("ends_at"), // null: with sales
    tickets: jsonb("tickets").$type<string[]>(), // the ticket types it's for; null: every one, [] none
    stoppedAt: at("stopped_at"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    unique().on(t.eventId, t.code),
    check("coupons_code", sql`${t.code} ~ '^[A-Z0-9]{4,20}$'`),
    check("coupons_one_kind", sql`(${t.percent} is null) <> (${t.offPaise} is null)`),
    check("coupons_percent", sql`${t.percent} between 1 and 100`),
    check("coupons_off", sql`${t.offPaise} >= 100`),
    check("coupons_uses", sql`${t.uses} >= 1`),
  ],
);

// ---------- People on events and what's inside a fest (orbit-pm X14), set by staff in Galaxy ----------

// Someone on an event's page: a speaker, a guest, a judge. A name on a page, not an account; "persons", since Galaxy's
// People are accounts. ponytail: no photo column; the app draws a monogram until uploads come for people.
export const persons = pgTable("persons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  headline: text("headline").notNull(),
  bio: text("bio"),
  links: jsonb("links").$type<PersonLink[]>().notNull().default([]), // up to 5, https (contract)
  clip: text("clip"), // as hosts.clip
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

// Who's on an event, with their role there, in `position` order. A role belongs to the event: a judge at one can speak at another.
export const eventPeople = pgTable(
  "event_people",
  {
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull().references(() => persons.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.personId] }), index().on(t.personId), check("event_people_role_length", sql`char_length(${t.role}) between 1 and 30`)],
);

// The acts on an event (performers, speakers' outfits, bands): other hosts, shown in `position` order while public and live.
export const eventActs = pgTable(
  "event_acts",
  {
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    hostId: uuid("host_id").notNull().references(() => hosts.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    // Who put the act on (a host's Admin or staff) and when; a reorder keeps both.
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
    addedAt: at("added_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.hostId] }), index().on(t.hostId)],
);

// An act that took itself off an event (EVENT25): the event's host can't put it back, staff can, which deletes the row.
// Apart from event_acts, so nothing that reads who's on an event has to leave these out.
export const eventActLeaves = pgTable(
  "event_act_leaves",
  {
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    hostId: uuid("host_id").notNull().references(() => hosts.id, { onDelete: "cascade" }),
    leftBy: uuid("left_by").references(() => users.id, { onDelete: "set null" }), // the act's Admin; cleared with their account (auth/deletion.ts)
    leftAt: at("left_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.hostId] }), index().on(t.hostId)],
);

// One thing inside a fest: a competition, a performance, a workshop or the food. It comes with the fest's booking.
export const festItems = pgTable(
  "fest_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind", { enum: ["Competition", "Performance", "Workshop", "Food"] }).notNull(),
    when: text("when").notNull(), // "10:30 AM", "All day"
    where: text("where").notNull(),
    about: text("about").notNull(),
    team: text("team"),
    prize: text("prize"),
    actHostId: uuid("act_host_id").references(() => hosts.id, { onDelete: "set null" }),
    position: integer("position").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.eventId, t.position)],
);

// ---------- Bookings (Orbit flows: Booking and tickets): one ticket type, one QR admitting `quantity` ----------

// A booking is its ticket (P12.1). `qr`, `code` (the 8 characters the crew types when a QR won't scan) and `link`
// (heyorbit.in/t/<link>) are random, unsigned and unique: scanners look them up. The link changes on a cancel (null).
// Rows stay for good, an account's deletion included (the user row stays too).
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    ticketTypeId: uuid("ticket_type_id")
      .notNull()
      .references(() => ticketTypes.id), // no cascade: a ticket type with bookings can't be deleted
    quantity: integer("quantity").notNull(),
    status: text("status", { enum: ["confirmed", "cancelled", "cancelledByHost"] }).notNull().default("confirmed"),
    source: text("source", { enum: ["orbit", "host", "other"] }).notNull().default("orbit"), // where it came from (Booking d16); never shown to the buyer
    qr: text("qr").notNull().unique(),
    code: text("code").notNull().unique(),
    link: text("link").unique(),
    // Claim links (claims.ts, APP16). A seat a friend claimed is a booking of its own, split off `parentId`'s quantity; while
    // that one is confirmed the seat can go back to it. `claimLink`: open while set. `passedTo`: the booking this whole
    // ticket became when it was passed on (this one is then cancelled). A booking's holder never changes.
    parentId: uuid("parent_id").references((): AnyPgColumn => bookings.id),
    claimLink: text("claim_link").unique(),
    passedTo: uuid("passed_to").references((): AnyPgColumn => bookings.id),
    // Who a fest's booker is bringing, themselves left out (APP18; seats.ts askNames): people with no account. Emptied 30
    // days after the event, or once it's cancelled (sweepNames).
    names: jsonb("names").$type<string[]>().notNull().default([]),
    // The booker's answers to the event's questions (EVENT18; questions.ts), emptied as the names are, and when a free
    // ticket is passed on whole. A claimed seat has none.
    answers: jsonb("answers").$type<Answer[]>().notNull().default([]),
    // A hackathon team's name (teams.ts, APP23), on its lead's booking and on every seat claimed off it. The lead's booking
    // is the team: it admits the lead alone, and its other seats are for teammates to claim.
    teamName: text("team_name"),
    couponId: uuid("coupon_id").references(() => coupons.id), // only on a ticket a coupon made free (EVENT19); a paid one's is on its payment
    createdAt: at("created_at").notNull().defaultNow(),
    cancelledAt: at("cancelled_at"),
    // Check-in (checkin.ts): how many of `quantity` are in, and the first admit's when and who. Attended is admitted > 0.
    admitted: integer("admitted").notNull().default(0),
    checkedInAt: at("checked_in_at"),
    checkedInBy: uuid("checked_in_by").references(() => users.id),
  },
  (t) => [
    check("bookings_quantity_range", sql`${t.quantity} between 1 and 10`),
    check("bookings_admitted_in_quantity", sql`${t.admitted} between 0 and ${t.quantity}`),
    index().on(t.userId, t.createdAt),
    index().on(t.ticketTypeId, t.status),
    index().on(t.eventId, t.status),
    index().on(t.parentId),
    index().on(t.couponId).where(sql`${t.couponId} is not null`),
    // One live booking per person per ticket type (another type of the same event is a second booking, d12).
    uniqueIndex("bookings_one_live_per_type").on(t.userId, t.ticketTypeId).where(sql`${t.status} = 'confirmed'`),
    // One team a person at an event, and one team of a name (its lead's booking; teammates' seats carry it too).
    uniqueIndex("bookings_one_team").on(t.userId, t.eventId).where(sql`${t.status} = 'confirmed' and ${t.teamName} is not null`),
    uniqueIndex("bookings_team_name").on(t.eventId, sql`lower(${t.teamName})`).where(sql`${t.status} = 'confirmed' and ${t.teamName} is not null and ${t.parentId} is null`),
  ],
);

// A sold-out event's waitlist (NB26): who wants how many. The sweep (waitlist.ts) tells an armed row once when a seat
// frees, at most once an India day (alerted_at), and arms it again only after the event has been full again. Rows go when
// the person gets a ticket, and when the event starts or is cancelled.
export const eventWaitlist = pgTable(
  "event_waitlist",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    quantity: integer("quantity").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    alertedAt: at("alerted_at"),
    armed: boolean("armed").notNull().default(true),
  },
  (t) => [
    check("event_waitlist_quantity_range", sql`${t.quantity} between 1 and 10`),
    unique("event_waitlist_once").on(t.userId, t.eventId),
    index().on(t.eventId),
  ],
);

// ---------- Play (Orbit flows: Play): a Venue's stations and every claim on them ----------

// One row per Venue host that takes bookings by the hour.
export const venues = pgTable(
  "venues",
  {
    hostId: uuid("host_id")
      .primaryKey()
      .references(() => hosts.id),
    address: text("address").notNull(),
    area: text("area").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    placeId: text("place_id"),
    deskPhone: text("desk_phone").notNull(),
    week: jsonb("week").$type<Week>().notNull(), // Sunday first; [first hour, last hour] in India time, past 24 runs into the morning; null is closed
    cutoffMinutes: integer("cutoff_minutes").notNull().default(120), // up to how long before a start a player can cancel for the price back (Play decision 12)
    logsWalkIns: boolean("logs_walk_ins").notNull().default(false),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("venues_cutoff_in_a_day", sql`${t.cutoffMinutes} between 0 and 1440`),
    check("venues_point_in_india", sql`${t.lat} between 6 and 37.5 and ${t.lng} between 68 and 97.5`),
  ],
);

// One row per station type ("Gaming PC", "5-a-side football"): booked by count, never a named machine.
export const stations = pgTable(
  "stations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => venues.hostId),
    name: text("name").notNull(),
    unit: text("unit").notNull(), // what one is called: "PC", "pitch"
    tile: text("tile", { enum: ["gaming", "sports"] }).notNull(),
    count: integer("count").notNull(),
    whole: boolean("whole").notNull(), // booked whole by one group: pitches and courts
    step: integer("step").notNull(), // minutes between starts
    pricePaise: integer("price_paise").notNull(), // an hour, for one
    coopPaise: integer("coop_paise"), // two or three on one (gaming)
    offPeakFrom: integer("off_peak_from"),
    offPeakTo: integer("off_peak_to"),
    offPeakWeekdays: boolean("off_peak_weekdays"),
    offPeakPaise: integer("off_peak_paise"),
    games: text("games"),
    archivedAt: at("archived_at"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("stations_count_range", sql`${t.count} between 1 and 200`),
    check("stations_step", sql`${t.step} in (30, 60)`),
    check("stations_price_not_negative", sql`${t.pricePaise} >= 0`), // 0: a free slot, booked with no payment
    check("stations_coop_positive", sql`${t.coopPaise} is null or ${t.coopPaise} > 0`),
    check(
      "stations_off_peak_all_or_nothing",
      sql`(${t.offPeakFrom} is null) = (${t.offPeakTo} is null) and (${t.offPeakFrom} is null) = (${t.offPeakWeekdays} is null) and (${t.offPeakFrom} is null) = (${t.offPeakPaise} is null)`,
    ),
    check(
      "stations_off_peak_sane",
      sql`${t.offPeakFrom} is null or (${t.offPeakFrom} >= 0 and ${t.offPeakFrom} < ${t.offPeakTo} and ${t.offPeakTo} <= 24 and ${t.offPeakPaise} < ${t.pricePaise})`,
    ),
    index().on(t.hostId),
  ],
);

// Every claim on a station type: a booking (held, then paid), a walk-in or a block.
export const stationClaims = pgTable(
  "station_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    stationId: uuid("station_id")
      .notNull()
      .references(() => stations.id),
    kind: text("kind", { enum: ["booking", "walkin", "block"] }).notNull(),
    // - held: a player is paying; counts until hold_ends_at (10 minutes). Lapsing needs no job.
    // - paid: firm. A booking whose money landed (booking slice), or a block.
    // - checked_in: someone's here. A booking after the first admit, or a walk-in (they're at the counter).
    // - freed: a walk-in the desk freed early (the minus): ends_at moved to that moment, so it still counts up to then.
    // - ended: a block lifted early: ends_at moved to that moment, likewise.
    // - refunded, released (a no-show the desk let go): never count.
    // A claim takes `count` stations on [starts_at, ends_at) when status is paid, checked_in, freed or ended, or held
    // with hold_ends_at after now (slots/rules.ts `counts`, the one place that says so; pass the injected now).
    status: text("status", { enum: ["held", "paid", "checked_in", "ended", "freed", "refunded", "released"] }).notNull(),
    count: integer("count").notNull(),
    // No check that times sit on the step grid: a walk-in freed early ends "now", and the next may start then.
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    holdEndsAt: at("hold_ends_at"),
    userId: uuid("user_id").references(() => users.id), // a booking's person (holder, then booker); null for walk-ins and blocks
    reason: text("reason"), // a block's why
    admitted: integer("admitted").notNull().default(0),
    checkedInAt: at("checked_in_at"),
    checkedInBy: uuid("checked_in_by").references(() => users.id),
    releasedAt: at("released_at"),
    releasedBy: uuid("released_by").references(() => users.id),
    // A confirmed booking's ticket, as bookings' (32-character QR token, 8-character code): set on confirm only, null for
    // holds, walk-ins and blocks. Never logged.
    qr: text("qr").unique(),
    code: text("code").unique(),
    // What the counter took for a walk-in, worked out by the API (slotPrice from its step start), never sent by the
    // client. Rung up at the tap: a minus (even an undo of a mis-tap) doesn't change it. Null for bookings, blocks, the
    // piece a minus splits off, and walk-ins from before it was kept. Never paid out.
    cashPaise: integer("cash_paise"),
    // A block an event host's ask put here when the venue said yes (venue_asks, B51); it goes when the ask ends.
    askId: uuid("ask_id").references((): AnyPgColumn => venueAsks.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id), // who added it at the counter, or the player for a hold
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("station_claims_count_positive", sql`${t.count} > 0`),
    check("station_claims_ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
    check("station_claims_held_has_end", sql`${t.status} <> 'held' or ${t.holdEndsAt} is not null`),
    check("station_claims_admitted_in_count", sql`${t.admitted} between 0 and ${t.count}`),
    check("station_claims_cash_walk_ins", sql`${t.cashPaise} is null or (${t.kind} = 'walkin' and ${t.cashPaise} >= 0)`),
    check("station_claims_ask_blocks", sql`${t.askId} is null or ${t.kind} = 'block'`),
    index().on(t.stationId, t.startsAt),
    index().on(t.userId),
    index("station_claims_ask_id_index").on(t.askId).where(sql`${t.askId} is not null`),
  ],
);

// An event host asks a Venue host to hold its event's hours (plan NB31, B51). One live ask (asked or held) per event;
// the latest one, whatever its status, is the one the host reads. Held: the units are blocks on station_claims (ask_id).
// `units` are the picked ones as named when asked (@orbit/contract venueUnits); the hours are the event's when asked.
export const venueAsks = pgTable(
  "venue_asks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    venueHostId: uuid("venue_host_id")
      .notNull()
      .references(() => venues.hostId),
    units: jsonb("units").$type<{ id: string; name: string }[]>().notNull(),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    note: text("note"),
    status: text("status", { enum: ["asked", "held", "declined", "withdrawn", "ended"] }).notNull().default("asked"),
    reason: text("reason"), // the venue's, on a decline
    askedBy: uuid("asked_by")
      .notNull()
      .references(() => users.id),
    askedAt: at("asked_at").notNull(),
    answeredBy: uuid("answered_by").references(() => users.id),
    answeredAt: at("answered_at"),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("venue_asks_ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
    check("venue_asks_status", sql`${t.status} in ('asked', 'held', 'declined', 'withdrawn', 'ended')`),
    uniqueIndex("venue_asks_one_live").on(t.eventId).where(sql`${t.status} in ('asked', 'held')`),
    index().on(t.eventId, t.askedAt), // the event's latest
    index().on(t.venueHostId, t.status, t.askedAt), // the venue's list
  ],
);

// "Hear if it frees up" (Play 18): a player asked about a slot that was full for them. The sweep (slots/alerts.ts)
// pushes once when it fits again and sets sent_at. Waiting: sent_at null and starts_at ahead; expired: sent_at null and
// starts_at passed (derived, no column).
export const slotAlerts = pgTable(
  "slot_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    stationId: uuid("station_id")
      .notNull()
      .references(() => stations.id),
    startsAt: at("starts_at").notNull(),
    endsAt: at("ends_at").notNull(),
    count: integer("count").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    sentAt: at("sent_at"),
  },
  (t) => [
    check("slot_alerts_count_positive", sql`${t.count} > 0`),
    check("slot_alerts_ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
    uniqueIndex("slot_alerts_one_open").on(t.userId, t.stationId, t.startsAt).where(sql`${t.sentAt} is null`),
    index("slot_alerts_waiting").on(t.startsAt).where(sql`${t.sentAt} is null`),
    index().on(t.createdAt),
  ],
);

// A staff role: a set of HQ pages (@orbit/contract's STAFF_PAGES; six features until migration 0052), made, edited and
// retired by the platform owner only. An edit reaches every holder on their next request. A retired role (`endedAt`) gives nothing and is never given
// again; it is retired only once nobody holds it, and its row stays for the grants that named it. `createdBy` null:
// one of the six the migration from features to roles made.
const PERMISSIONS = [
  "analytics", "website", "users", "support", "reports", "rooms", "requests", "hosts", "teams", "events", "check-in", "venues", "slot-holds", "payments", "bookings", "refunds", "disputes", "payouts", "payout-accounts", "fees", "failed-webhooks", "app-content", "notifications", "staff", "careers",
] as const satisfies readonly RolePage[]; // never an owner page (OWNER_PAGES): no role holds one
export const staffRoles = pgTable(
  "staff_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    permissions: text("permissions", { enum: PERMISSIONS }).array().notNull(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
    endedAt: at("ended_at"),
  },
  (t) => [
    uniqueIndex("staff_roles_one_name").on(sql`lower(${t.name})`).where(sql`${t.endedAt} is null`),
    check("staff_roles_permissions", sql`cardinality(${t.permissions}) > 0 and ${t.permissions} <@ array['analytics', 'website', 'users', 'support', 'reports', 'rooms', 'requests', 'hosts', 'teams', 'events', 'check-in', 'venues', 'slot-holds', 'payments', 'bookings', 'refunds', 'disputes', 'payouts', 'payout-accounts', 'fees', 'failed-webhooks', 'app-content', 'notifications', 'staff', 'careers']::text[]`),
  ],
);

// A staff role given to someone. It counts from `startsAt`: set when a second holder of Staff confirms it, or at once
// when the platform owner adds it. Ended rows stay, for the audit trail.
export const staffGrants = pgTable(
  "staff_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    roleId: uuid("role_id")
      .notNull()
      .references(() => staffRoles.id),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => users.id),
    addedAt: at("added_at").notNull(),
    confirmedBy: uuid("confirmed_by").references(() => users.id),
    startsAt: at("starts_at"),
    endedAt: at("ended_at"),
    endedBy: uuid("ended_by").references(() => users.id),
  },
  (t) => [uniqueIndex("staff_grants_one_open").on(t.userId, t.roleId).where(sql`${t.endedAt} is null`)],
);

// Staff onboarding (roles/routes.ts; Galaxy staff plan, PR 8): an invite to a phone or email, the roles it gives and the
// staff papers to sign first. Accepting asks for the papers (signatures.invite_id); the last signature writes the grants
// in its own step (`signedAt`). Lapsed: unsigned 14 days after `invitedAt`, worked out on read. Rows end, never go.
export const staffInvites = pgTable(
  "staff_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contact: text("contact").notNull(), // E.164 or lowercased email
    userId: uuid("user_id").references(() => users.id), // set on accept
    roleIds: uuid("role_ids").array().notNull(),
    papers: jsonb("papers").$type<{ documentId: string; fields: SignFields }[]>().notNull(),
    reason: text("reason").notNull(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id),
    invitedAt: at("invited_at").notNull(),
    acceptedAt: at("accepted_at"),
    signedAt: at("signed_at"),
    endedAt: at("ended_at"),
    endedBy: uuid("ended_by").references(() => users.id),
    endReason: text("end_reason", { enum: ["withdrawn", "declined", "lapsed", "deleted"] }),
  },
  (t) => [
    // One open invite per contact. A signed one is done, so someone on staff can be invited to more roles.
    uniqueIndex("staff_invites_one_open").on(t.contact).where(sql`${t.endedAt} is null and ${t.signedAt} is null`),
    index().on(t.userId),
    check("staff_invites_ended", sql`(${t.endedAt} is null) = (${t.endReason} is null) and (${t.endedAt} is null or ${t.signedAt} is null)`),
    check("staff_invites_roles", sql`cardinality(${t.roleIds}) > 0`),
  ],
);

// Every staff action, and staff reads of personal data, written in the same step as the change. Kept 8 years.
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: text("action").notNull(), // "people.suspend", "staff.grant", "people.search"
    targetUser: uuid("target_user").references(() => users.id),
    targetHost: uuid("target_host").references(() => hosts.id), // each host shows its own history (Galaxy flow)
    reason: text("reason"),
    data: jsonb("data"),
    at: at("at").notNull(),
  },
  (t) => [index().on(t.targetUser), index().on(t.targetHost), index().on(t.actorId)],
);

// One row per device an account signs in on (plan section 6). A sign-out ends the row but keeps it, so the device
// still counts as known and a phone code there skips "Is this you?". Each sign-in gives the row a new id, so tokens
// from before a sign-out never work again.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceHash: text("device_hash").notNull(), // sha256 of the device id the API issued; the id itself stays on the device
    // sha256 of the phone's vendor id (PHONE_HEADER), the same in every Orbit app on one phone, so staff are matched
    // across them (roles/access.ts, ownBy). The last one the session sent; null from a website or an older app build.
    phoneHash: text("phone_hash"),
    client: text("client", { enum: ["app", "web"] }).notNull(),
    name: text("name").notNull(), // "iPhone", "Chrome on macOS"
    refreshHash: text("refresh_hash").notNull(), // sha256 of the token's part after the session id
    // Good for 60 s after `rotatedAt`, for refreshes at once, and after that until `acked` (sessions.ts, refresh).
    prevRefreshHash: text("prev_refresh_hash"),
    rotatedAt: at("rotated_at").notNull().defaultNow(),
    acked: boolean("acked").notNull().default(false), // an access token from the last rotation has been used
    // The last way in proved on this device, and which. Changing a sign-in method needs one in the last 10 minutes.
    freshAt: at("fresh_at"),
    freshVia: text("fresh_via", { enum: ["phone", "email", "google", "apple", "passkey"] }),
    // When the Google, Apple or passkey that made it fresh was added to the account: only one from before "Is this
    // you?" lifts the 7-day hold (security.ts, heldUntil). An email's is read off the account instead.
    freshSince: at("fresh_since"),
    createdAt: at("created_at").notNull().defaultNow(),
    lastActiveAt: at("last_active_at").notNull().defaultNow(),
    expiresAt: at("expires_at").notNull(),
    endedAt: at("ended_at"),
  },
  (t) => [
    unique().on(t.userId, t.deviceHash),
    index().on(t.deviceHash),
    index().on(t.phoneHash).where(sql`${t.phoneHash} is not null`),
    index().on(t.userId).where(sql`${t.endedAt} is null`),
  ],
);

// Every terms acceptance, with the version accepted. A legal record, migrated as it is.
export const legalAcceptances = pgTable(
  "legal_acceptances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    document: text("document").notNull(), // "terms"
    version: integer("version").notNull(),
    client: text("client").notNull(), // app, web
    acceptedAt: at("accepted_at").notNull().defaultNow(),
  },
  (t) => [unique().on(t.userId, t.document, t.version)],
);

// ---------- The PM board (owner, 17 Nov 2026): Galaxy's /tickets and Claude Code's "orbit-pm" (api/src/pm) ----------

// A workstream, keyed by a short code ("S", "P").
export const pmTracks = pgTable("pm_tracks", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: at("created_at").notNull().defaultNow(),
});

// A task, keyed by its own code ("P13"). Never deleted: DROPPED says it won't happen.
export const pmTasks = pgTable(
  "pm_tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    trackKey: text("track_key")
      .notNull()
      .references(() => pmTracks.key),
    title: text("title").notNull(),
    notes: text("notes"),
    status: text("status", { enum: ["NEXT", "PLANNED", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "DONE", "PARKED", "DROPPED"] })
      .notNull()
      .default("PLANNED"),
    owner: text("owner"), // free text: a person, or "Claude"
    dueDate: date("due_date", { mode: "string" }),
    sortOrder: integer("sort_order").notNull().default(0),
    labels: text("labels").array().notNull().default(sql`'{}'::text[]`),
    // Tickets (Galaxy staff plan, PR 6): assigned to a current staff member, and to a team, an open role.
    assigneeId: uuid("assignee_id").references(() => users.id),
    roleId: uuid("role_id").references(() => staffRoles.id),
    priority: text("priority", { enum: ["low", "normal", "high", "urgent"] })
      .notNull()
      .default("normal"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.trackKey, t.sortOrder), index().on(t.status)],
);

// A Claude Code token: "opm_" and 32 random bytes, kept only as its SHA-256. Made and revoked by the platform owner;
// it works only while the account that made it is still the platform owner.
export const pmTokens = pgTable("pm_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(), // "laptop"
  tokenHash: text("token_hash").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  lastUsedAt: at("last_used_at"),
  revokedAt: at("revoked_at"),
  revokedBy: uuid("revoked_by").references(() => users.id),
  createdAt: at("created_at").notNull().defaultNow(),
});

// Every change to the board, and notes, append-only. `actor` is the shown name; the ids say who it really was.
export const pmActivity = pgTable(
  "pm_activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id").references(() => pmTasks.id),
    actor: text("actor").notNull(), // "Abhinavtej (Galaxy)", "Claude (laptop)"
    userId: uuid("user_id").references(() => users.id),
    tokenId: uuid("token_id").references(() => pmTokens.id),
    message: text("message").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.createdAt), index().on(t.taskId, t.createdAt)],
);

// Google and Apple, one of each per account (User flow, Sign-in methods). `subject` is the provider's own user id; the
// email is as the provider gave it, Apple's maybe a private relay address. Not matched to anything after linking.
export const identities = pgTable(
  "identities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: ["google", "apple"] }).notNull(),
    subject: text("subject").notNull(),
    email: text("email"),
    // Apple only: the refresh token its authorization code gave, revoked when Apple is removed or the account deleted
    // (Apple's rule for apps that offer account deletion). Null when Apple's key isn't set up.
    appleRefresh: text("apple_refresh"),
    createdAt: at("created_at").notNull().defaultNow(),
    lastUsedAt: at("last_used_at"),
  },
  (t) => [unique().on(t.provider, t.subject), unique().on(t.userId, t.provider)],
);

// Passkeys (WebAuthn, RP ID heyorbit.in): each a way in, named after the device that made it.
export const passkeys = pgTable(
  "passkeys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialId: text("credential_id").notNull().unique(), // base64url, as the authenticator gave it
    publicKey: text("public_key").notNull(), // COSE key, base64url
    counter: bigint("counter", { mode: "number" }).notNull().default(0),
    transports: jsonb("transports").$type<string[]>(),
    name: text("name").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    lastUsedAt: at("last_used_at"),
  },
  (t) => [index().on(t.userId)],
);

// The site's own visit log (contract/src/visit.ts): one row per page view, keyed by the browser's view id. The visitor is
// a code from a salt that changes daily; no address is kept. Rows older than 180 days are deleted (server.ts).
export const visit = pgTable(
  "visit",
  {
    id: uuid("id").primaryKey(),
    at: at("at").notNull(),
    visitor: text("visitor").notNull(),
    path: text("path").notNull(),
    source: text("source").notNull(),
    app: text("app"),
    os: text("os"),
    country: text("country"),
    region: text("region"),
    city: text("city"),
    ms: integer("ms"),
    lcp: integer("lcp"),
    inp: integer("inp"),
    ttfb: integer("ttfb"),
    cls: doublePrecision("cls"),
    applied: boolean("applied").notNull().default(false), // a careers view the Apply form was sent from
  },
  (t) => [index("visit_at_idx").on(t.at)],
);

// The words in the app that Orbit itself writes (ad strips, help answers, chat chips), one row per list, edited in Galaxy's App content page. Lists and their shapes are in contract/src/content.ts.
export const appContent = pgTable("app_content", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: at("updated_at").notNull(),
  updatedBy: uuid("updated_by").references(() => users.id),
});

// The activity log (contract/src/analytics.ts; owner, 19 Nov 2026: "user analytics, mau, dau etc"): one row per person
// per IST day per platform, from their signed-in requests (activity.ts, markActive). Kept 90 days (owner: "90 days"):
// older days are summed into activityDays and deleted (server.ts). Deleted with the account (auth/deletion.ts).
export const activity = pgTable(
  "activity",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    day: date("day", { mode: "string" }).notNull(),
    platform: text("platform", { enum: ["ios", "android", "web", "app"] }).notNull(),
    version: text("version"), // the app's, "1.0.0"; none on the web or an older build
  },
  (t) => [primaryKey({ columns: [t.userId, t.day, t.platform] }), index("activity_day_idx").on(t.day)],
);

// Each day's totals once its activity rows are swept, with no people in them, so long-term charts outlive the 90 days.
export const activityDays = pgTable("activity_days", {
  day: date("day", { mode: "string" }).primaryKey(),
  active: integer("active").notNull(), // distinct people that day
  ios: integer("ios").notNull(),
  android: integer("android").notNull(),
  web: integer("web").notNull(),
  app: integer("app").notNull(),
});

// Careers (contract/src/careers.ts; owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link to galaxy", "Openings
// + applications"). `slug` is made from the first title and never changes, so a shared link never breaks.
export const openings = pgTable(
  "openings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    team: text("team").notNull(),
    place: text("place").notNull(),
    kind: text("kind", { enum: ["full", "intern", "part", "contract"] }).notNull(),
    pay: text("pay"),
    about: text("about").notNull(),
    does: jsonb("does").$type<string[]>().notNull(),
    needs: jsonb("needs").$type<string[]>().notNull(),
    status: text("status", { enum: ["draft", "open", "closed"] }).notNull().default("draft"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [index("openings_status_idx").on(t.status)],
);

// One per person per opening. No cascade: an opening can be deleted only while nobody has applied (the key refuses it
// otherwise), so applications are never lost with it.
// The résumé is a private file (resumes/<opening>/<random>.pdf), never under /media; `ip` is kept for abuse only.
export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    openingId: uuid("opening_id").notNull().references(() => openings.id),
    name: text("name").notNull(),
    email: text("email").notNull(), // lowercased
    phone: text("phone"),
    linkedin: text("linkedin"),
    link: text("link"),
    note: text("note"),
    resumeKey: text("resume_key").notNull(),
    status: text("status", { enum: ["new", "reviewing", "shortlisted", "rejected", "hired"] }).notNull().default("new"),
    ip: text("ip"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [unique("applications_opening_email_uq").on(t.openingId, t.email), index("applications_opening_idx").on(t.openingId, t.createdAt)],
);

// Notifications (contract/src/notifications.ts; build plan approved 26 Nov 2026). The kinds are code; these hold what
// changes at run time and what was sent.

// A kind's channel switched off by staff (kind "*" is the whole channel). No row means on. Read from Galaxy's slice.
export const notificationSwitches = pgTable(
  "notification_switches",
  {
    kind: text("kind").notNull(),
    channel: text("channel", { enum: ["email", "push", "inbox"] }).notNull(),
    offBy: uuid("off_by").notNull().references(() => users.id),
    offAt: at("off_at").notNull(),
    reason: text("reason").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.channel] })],
);

// Staff's rewording of a kind on one channel. Read from the templates slice.
export const notificationTemplates = pgTable(
  "notification_templates",
  {
    kind: text("kind").notNull(),
    channel: text("channel", { enum: ["email", "push", "inbox"] }).notNull(),
    subject: text("subject"),
    title: text("title"),
    body: text("body").notNull(),
    updatedBy: uuid("updated_by").notNull().references(() => users.id),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.channel] })],
);

// What a person can find later in one app's inbox, written even when nothing interrupts them. Gone after 180 days
// (server.ts) and with the account on day 30 (auth/deletion.ts).
export const inboxItems = pgTable(
  "inbox_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    app: text("app", { enum: ["orbit", "launch", "station", "hq"] }).notNull(),
    kind: text("kind").notNull(),
    type: text("type").notNull(),
    fromName: text("from_name").notNull(), // "Orbit", or the host's name
    text: text("text").notNull(),
    picture: jsonb("picture"),
    opens: jsonb("opens"), // the app's Opens shape, e.g. {"to":"security"}
    dedupeKey: text("dedupe_key").notNull(),
    readAt: at("read_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("inbox_items_user_dedupe_uq").on(t.userId, t.dedupeKey),
    index("inbox_items_user_app_idx").on(t.userId, t.app, t.createdAt),
    index("inbox_items_created_idx").on(t.createdAt),
  ],
);

// The queue and the delivery log in one: a row per send on one channel to one address or device. The worker
// (notifications.ts) claims due rows; a skipped row is written on purpose, with its reason. Gone after 180 days.
export const deliveries = pgTable(
  "deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    contact: text("contact"), // the contact a notice was addressed to, when it was
    kind: text("kind").notNull(),
    channel: text("channel", { enum: ["email", "push", "inbox"] }).notNull(), // inbox: only a kill switch's skipped row
    target: text("target").notNull().default(""), // the email address; '' on a skipped row that has none
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status", { enum: ["queued", "held", "sending", "sent", "delivered", "failed", "dropped", "skipped"] }).notNull(),
    reason: text("reason"),
    tries: integer("tries").notNull().default(0),
    runAt: at("run_at").notNull(),
    lockedUntil: at("locked_until"),
    providerId: text("provider_id"),
    broadcastId: uuid("broadcast_id").references((): AnyPgColumn => broadcasts.id, { onDelete: "set null" }),
    inboxItemId: uuid("inbox_item_id").references(() => inboxItems.id, { onDelete: "set null" }),
    createdAt: at("created_at").notNull().defaultNow(),
    sentAt: at("sent_at"),
  },
  (t) => [
    unique("deliveries_dedupe_uq").on(t.dedupeKey, t.channel, t.target),
    index("deliveries_due_idx").on(t.runAt).where(sql`${t.status} in ('queued', 'held', 'sending')`),
    index("deliveries_user_idx").on(t.userId, t.createdAt),
    index("deliveries_created_idx").on(t.createdAt),
    index("deliveries_provider_idx").on(t.providerId).where(sql`${t.providerId} is not null`), // SES bounce lookups
  ],
);

// Notices a transaction decides on but mustn't write itself (API30): a cancel holds its event's lock, and a notice's
// rows name their person (inbox_items, deliveries), so writing one takes that person's row, which a booking locks before
// the event. Written with the cancel, with no key to users; run after the commit and by the notice-jobs worker until
// each person is told (notifications.ts runNoticeJobs). `data`: who to tell, the cancel's refunds and the words. An act
// leaving (EVENT25, shows.ts) writes the same, with its own `key` for the notices, as it can leave one event twice.
export const noticeJobs = pgTable(
  "notice_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["eventCancelled", "actLeft"] }).notNull(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    data: jsonb("data").$type<{ holders: string[]; back: string[]; key?: string; title: string; hostName?: string; reason?: string; actName?: string; start?: string | null; later?: number }>().notNull(),
    runAt: at("run_at").notNull(), // due, or claimed until
    attempts: integer("attempts").notNull().default(0),
    doneAt: at("done_at"),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index("notice_jobs_due_idx").on(t.runAt).where(sql`${t.doneAt} is null`)],
);

// Addresses SES told us bounced for good or complained (ses-hook.ts), stored lower-case. Notification emails to them are
// skipped (notifications.ts); sign-in codes still go.
export const emailSuppressions = pgTable("email_suppressions", {
  address: text("address").primaryKey(),
  reason: text("reason", { enum: ["bounce", "complaint"] }).notNull(),
  at: at("at").notNull(),
});

// The person's notification settings. No row means every default (me-notifications.ts); `switches` holds only the keys
// that differ from theirs ("push.near", "email.follows").
export const notificationPrefs = pgTable("notification_prefs", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  push: boolean("push").notNull().default(true),
  switches: jsonb("switches").$type<Record<string, boolean>>().notNull().default({}),
  quiet: boolean("quiet").notNull().default(true), // quiet hours, 22:00 to 07:00 India time
  updatedAt: at("updated_at").notNull().defaultNow(),
});

// A sign-in's push token, one per session: a sign-out ends the session and so the device. A token lives on one row.
// Gone after 270 days unseen.
export const pushDevices = pgTable(
  "push_devices",
  {
    sessionId: uuid("session_id").primaryKey().references(() => sessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    app: text("app", { enum: ["orbit", "launch", "station", "hq"] }).notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    env: text("env", { enum: ["sandbox", "production"] }).notNull(),
    token: text("token").notNull().unique(),
    seenAt: at("seen_at").notNull(),
  },
  (t) => [index().on(t.userId)],
);

// What Live Activities a sign-in's iPhone runs (live.ts, API44), as its app last told: `onId` a booking, a station claim,
// an event (its door) or a venue's host (its next booking due). `start`: iOS's push-to-start token. `started`: no token,
// the mark that this ticket's activity was started here, once. Once a session ends the
// worker's next pass ends what it runs, then they go; the rest 12 hours after the app last sent them, longer than iOS keeps one.
export const liveActivityTokens = pgTable(
  "live_activity_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
    app: text("app", { enum: ["orbit", "launch", "station"] }).notNull(),
    env: text("env", { enum: ["sandbox", "production"] }).notNull(),
    kind: text("kind", { enum: ["start", "started", "ticket", "slot", "door", "due"] }).notNull(),
    onId: uuid("on_id"),
    token: text("token").unique(), // never logged
    startsAt: at("starts_at"), // a ticket's start when the phone sent it, to say it moved; the start a `due` one is on
    sent: text("sent"), // the card as the phone has it, less its age; null: not known, so it's sent
    sentAt: at("sent_at"), // the last push tried: the claim two workers race for. `sent` is written once Apple has it
    seenAt: at("seen_at").notNull(),
  },
  (t) => [
    index().on(t.sessionId),
    uniqueIndex("live_activity_tokens_started_once").on(t.sessionId, t.onId).where(sql`${t.kind} = 'started'`),
    check("live_activity_tokens_whole", sql`(${t.kind} = 'started') = (${t.token} is null) and (${t.kind} = 'start') = (${t.onId} is null)`),
  ],
);

// Event Requests (contract/src/requests.ts; Hosts flow H1.1–H1.7): asking to host, answered by staff. Approving makes
// the host and its draft event and keeps their ids here. Rows stay, so a person's past requests stay known.
// EVENT23: `kind` verify is a host's Admin asking Orbit to verify it: `hostId` is that host, `link` the page staff check, and
// `host` its name, kind, city and about as they were. Every reader says which kind it means.
// EVENT27: `kind` owner is a change of a host's owner (hosts/owner.ts): `fromUserId` its owner when sent, `toUserId` who
// gets it. An offer is the owner's (`why` null); an ask to Orbit is sent by the Admin who'd get it, with `why`.
export const eventRequests = pgTable(
  "event_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    kind: text("kind", { enum: ["host", "verify", "owner"] }).notNull().default("host"),
    status: text("status", { enum: ["open", "changes", "approved", "declined", "withdrawn"] }).notNull().default("open"),
    note: text("note"), // staff's, to the requester, on changes or decline
    host: jsonb("host").$type<RequestHost>().notNull(),
    event: jsonb("event").$type<RequestEvent>(),
    link: text("link"),
    toUserId: uuid("to_user_id").references(() => users.id),
    fromUserId: uuid("from_user_id").references(() => users.id),
    why: text("why", { enum: ["left", "unreachable", "lostAccount"] }),
    undoneAt: at("undone_at"), // when staff undid a change that had landed; it stays approved
    hostId: uuid("host_id").references(() => hosts.id),
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }), // a draft may be deleted later
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: at("decided_at"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // One open request to host per person: open, or sent back for changes. One open verify ask per host, whoever sent it.
    uniqueIndex("event_requests_one_open_per_user").on(t.userId).where(sql`${t.kind} = 'host' and ${t.status} in ('open', 'changes')`),
    uniqueIndex("event_requests_one_verify_per_host").on(t.hostId).where(sql`${t.kind} = 'verify' and ${t.status} = 'open'`),
    // One open change of owner per host, an offer or an ask.
    uniqueIndex("event_requests_one_owner_per_host").on(t.hostId).where(sql`${t.kind} = 'owner' and ${t.status} = 'open'`),
    check("event_requests_kind", sql`${t.kind} in ('host', 'verify', 'owner')`),
    // A verify ask names its host and its link; an approved one's link goes with its asker's account (auth/deletion.ts).
    check("event_requests_verify", sql`${t.kind} <> 'verify' or (${t.hostId} is not null and (${t.link} is not null or ${t.status} = 'approved'))`),
    // A change of owner is whole, sent by the owner (an offer) or by who'd get it (an ask), and never sent back; no other
    // kind has any of it. `is not null` in the parts: a check that comes out null passes.
    check(
      "event_requests_owner",
      sql`case when ${t.kind} = 'owner' then ${t.hostId} is not null and ${t.toUserId} is not null and ${t.fromUserId} is not null and ${t.toUserId} <> ${t.fromUserId} and ${t.status} <> 'changes'
        and (${t.undoneAt} is null or ${t.status} = 'approved')
        and case when ${t.why} is null then ${t.userId} = ${t.fromUserId} else ${t.why} in ('left', 'unreachable', 'lostAccount') and ${t.userId} = ${t.toUserId} end
        else ${t.toUserId} is null and ${t.fromUserId} is null and ${t.why} is null and ${t.undoneAt} is null end`,
    ),
    index("event_requests_status_idx").on(t.status, t.createdAt),
    index("event_requests_user_idx").on(t.userId, t.createdAt),
  ],
);

// A host's message to an event's ticket holders (notifications PR 10): everyone, or those not yet checked in. At most 3
// a day per event, counted from these rows. Rows stay with their event.
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").notNull().references(() => users.id),
    text: text("text").notNull(),
    audience: text("audience", { enum: ["everyone", "notCheckedIn"] }).notNull(),
    reached: integer("reached").notNull().default(0), // ticket holders at send time
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.eventId, t.createdAt)],
);

// ---------- Money (Orbit flows: Money; X2): Razorpay payments, refunds and payouts. Whole paise, always integers ----------

// A QR the Door made for one walk-in to pay on their own phone (EVENT15; door.ts). `userId`: whoever took it, by the first
// Pay; `bookingId`: their ticket, once it's booked. A ticket type nobody ever ordered takes its QRs with it when it goes; the
// demo events' reset deletes bookings, which its QRs let go of.
export const doorSales = pgTable(
  "door_sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    ticketTypeId: uuid("ticket_type_id").notNull().references(() => ticketTypes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    link: text("link").notNull().unique(), // never logged, as a ticket's
    madeBy: uuid("made_by").notNull().references(() => users.id),
    createdAt: at("created_at").notNull(),
    closedAt: at("closed_at"), // the Door closed it before anyone took it
    userId: uuid("user_id").references(() => users.id),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
  },
  (t) => [check("door_sales_quantity", sql`${t.quantity} between 1 and 10`), index().on(t.ticketTypeId, t.createdAt)],
);

// One Razorpay order and the payment that lands on it, with the terms frozen at the moment it was made. `created` until
// money lands (verify, webhook or the poller all settle it once); `refundPending` when it landed but no seat could be
// given. `merchant`: which Razorpay account took it (a new company takes over later). Rows stay for good.
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["ticket", "slot"] }).notNull(),
    userId: uuid("user_id").notNull().references(() => users.id),
    hostId: uuid("host_id").notNull().references(() => hosts.id),
    eventId: uuid("event_id").references(() => events.id),
    ticketTypeId: uuid("ticket_type_id").references(() => ticketTypes.id),
    claimId: uuid("claim_id").references(() => stationClaims.id),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    plan: text("plan", { enum: ["3+2", "5+0"] }).notNull(),
    buyerFeeBps: integer("buyer_fee_bps").notNull(),
    buyerFeePaise: integer("buyer_fee_paise").notNull(),
    commissionBps: integer("commission_bps").notNull(),
    commissionPaise: integer("commission_paise").notNull(),
    feeIncluded: boolean("fee_included").notNull(),
    gstFeePaise: integer("gst_fee_paise").notNull().default(0), // GST waits (Money decision 12)
    gstCommissionPaise: integer("gst_commission_paise").notNull().default(0),
    amountPaise: integer("amount_paise").notNull(), // what the buyer pays
    merchant: text("merchant").notNull().default("orbit"),
    razorpayOrderId: text("razorpay_order_id").notNull().unique(),
    razorpayPaymentId: text("razorpay_payment_id").unique(),
    razorpayFeePaise: integer("razorpay_fee_paise"), // Razorpay's own fee and tax, once it reports them
    razorpayTaxPaise: integer("razorpay_tax_paise"),
    status: text("status", { enum: ["created", "paid", "refundPending", "refunded", "expired", "failed"] }).notNull().default("created"),
    bookingId: uuid("booking_id").references(() => bookings.id),
    names: jsonb("names").$type<string[]>().notNull().default([]), // bookings.names, until the money lands and they move there
    teamName: text("team_name"), // bookings.teamName, likewise
    answers: jsonb("answers").$type<Answer[]>().notNull().default([]), // bookings.answers, likewise
    // EVENT19: the coupon it was made on, and what that takes off each ticket; unitPricePaise is the price after it.
    couponId: uuid("coupon_id").references(() => coupons.id),
    couponOffPaise: integer("coupon_off_paise").notNull().default(0),
    doorSaleId: uuid("door_sale_id").references(() => doorSales.id), // the door's QR it was paid on (EVENT15)
    // A slot payment that booked its claim (settle's success): the venue's sale. Paid twice or too late, it stays false.
    slotBooked: boolean("slot_booked").notNull().default(false),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("payments_amounts", sql`${t.amountPaise} > 0 and ${t.quantity} > 0 and ${t.unitPricePaise} > 0`),
    check("payments_status", sql`${t.status} in ('created', 'paid', 'refundPending', 'refunded', 'expired', 'failed')`),
    check("payments_coupon", sql`${t.couponOffPaise} >= 0 and (${t.couponId} is not null or ${t.couponOffPaise} = 0)`),
    check("payments_plan", sql`${t.plan} in ('3+2', '5+0')`),
    // A ticket is for an event's ticket type; a slot for a Station claim.
    check(
      "payments_kind",
      sql`(${t.kind} = 'ticket' and ${t.eventId} is not null and ${t.ticketTypeId} is not null) or (${t.kind} = 'slot' and ${t.claimId} is not null)`,
    ),
    // One open order per person per ticket type: a second tap gets the same order ("You're already paying").
    uniqueIndex("payments_one_open_per_type").on(t.userId, t.ticketTypeId).where(sql`${t.status} = 'created'`),
    index().on(t.status, t.createdAt),
    index().on(t.hostId, t.createdAt),
    index().on(t.eventId),
    index().on(t.couponId).where(sql`${t.couponId} is not null`),
    index().on(t.doorSaleId).where(sql`${t.doorSaleId} is not null`),
  ],
);

// Money going back. The row is written first with its own id, which goes to Razorpay as the receipt, so a retry finds the
// refund it already made instead of sending twice. `razorpayPaymentId`: the Razorpay payment it refunds (a second payment
// on one order is refunded on its own).
export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id").notNull().references(() => payments.id),
    razorpayPaymentId: text("razorpay_payment_id").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    reason: text("reason").notNull(),
    kind: text("kind", { enum: ["auto", "staff", "request"] }).notNull(),
    status: text("status", { enum: ["requested", "sent", "processed", "failed"] }).notNull().default("requested"),
    razorpayRefundId: text("razorpay_refund_id").unique(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: at("next_attempt_at"), // null: not retried on its own (sent, done, or out of retries)
    by: uuid("by").references(() => users.id), // the staff member, for kind staff
    idemKey: uuid("idem_key"), // a staff refund's form key (API28): the same key again answers this one
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("refunds_amount_positive", sql`${t.amountPaise} > 0`),
    check("refunds_status", sql`${t.status} in ('requested', 'sent', 'processed', 'failed')`),
    check("refunds_kind", sql`${t.kind} in ('auto', 'staff', 'request')`),
    index().on(t.paymentId),
    index().on(t.status, t.nextAttemptAt),
    uniqueIndex("refunds_one_per_key").on(t.by, t.idemKey).where(sql`${t.idemKey} is not null`),
  ],
);

// Payments a buyer's bank is questioning (HQ23, payments/disputes.ts), by Razorpay's dispute id; a later round is a dispute of
// its own. `paymentId` null: not a sale of ours, or not settled yet. `phase` and `status` are Razorpay's words with no check,
// so a new one is kept; any status but won, lost and closed is open. `submittedAt`: when evidence last
// went, kept if the bank then wants more. `submittedBy`, `acceptedBy`: staff. `orbitBears`: Orbit takes the loss, not the host. `syncedAt`: when
// Razorpay was last read for it, null until the first time. `notedAt`: when we first heard of it; `createdAt` is Razorpay's.
export const disputes = pgTable(
  "disputes",
  {
    id: text("id").primaryKey(),
    razorpayPaymentId: text("razorpay_payment_id").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id),
    parentId: text("parent_id"),
    phase: text("phase"),
    status: text("status").notNull().default("open"),
    reasonCode: text("reason_code"),
    reasonText: text("reason_text"),
    amountPaise: integer("amount_paise").notNull(),
    deductedPaise: integer("deducted_paise").notNull().default(0),
    fee: jsonb("fee").$type<DisputeFee>(),
    respondBy: at("respond_by"),
    submittedAt: at("submitted_at"),
    submittedBy: uuid("submitted_by").references(() => users.id),
    acceptedBy: uuid("accepted_by").references(() => users.id),
    orbitBears: boolean("orbit_bears").notNull().default(false),
    closedAt: at("closed_at"),
    syncedAt: at("synced_at"),
    notedAt: at("noted_at").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [index().on(t.paymentId)],
);

// A buyer's ask for a paid ticket's price back (B9, payments/refund-requests.ts), one per ticket, with their reason.
// The host's Admins answer it, then Orbit (who decides is worked out when it's read, never stored). Approved: the
// booking is cancelled and `refundId` sends the price, less anything already refunded (`amountPaise`, set again then);
// the buyer fee stays Orbit's. `answer`: the decider's reason, which the buyer reads; `decidedAs`: host or Orbit staff.
export const refundRequests = pgTable(
  "refund_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id").notNull().unique().references(() => bookings.id),
    paymentId: uuid("payment_id").notNull().references(() => payments.id),
    eventId: uuid("event_id").notNull().references(() => events.id),
    reason: text("reason").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    status: text("status", { enum: ["open", "approved", "declined"] }).notNull().default("open"),
    answer: text("answer"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAs: text("decided_as", { enum: ["host", "orbit"] }),
    decidedAt: at("decided_at"),
    refundId: uuid("refund_id").references(() => refunds.id),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("refund_requests_amount_positive", sql`${t.amountPaise} > 0`),
    check("refund_requests_status", sql`${t.status} in ('open', 'approved', 'declined')`),
    // Answered all at once: who, as what and when, or none of it while open.
    check("refund_requests_decided", sql`(${t.status} = 'open') = (${t.decidedAt} is null) and (${t.decidedAt} is null) = (${t.decidedAs} is null)`),
    check("refund_requests_refund_if_approved", sql`(${t.refundId} is not null) = (${t.status} = 'approved')`),
    check("refund_requests_declined_why", sql`${t.status} <> 'declined' or ${t.answer} is not null`), // the buyer reads why
    index().on(t.eventId, t.status),
    index().on(t.status, t.createdAt),
  ],
);

// Bank transfers to hosts, by hand, each with its UTR once paid (6 to 40 characters, stored upper case, never reused).
// `eventId` null: a Venue's slot money, asked for as one (X4). `askedBy`: who asked, a host Admin (`fromHost`) or staff.
export const payouts = pgTable(
  "payouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hostId: uuid("host_id").notNull().references(() => hosts.id),
    eventId: uuid("event_id").references(() => events.id),
    amountPaise: integer("amount_paise").notNull(),
    status: text("status", { enum: ["requested", "paid", "cancelled"] }).notNull().default("requested"),
    utr: text("utr").unique(),
    reason: text("reason"),
    askedBy: uuid("asked_by").references(() => users.id),
    fromHost: boolean("from_host").notNull().default(false),
    by: uuid("by").notNull().references(() => users.id), // who last changed it
    at: at("at").notNull(),
    createdAt: at("created_at").notNull(),
    // The ask's form key (API28), on its first payout only: the ask's others share its asked_by, host and created_at.
    idemKey: uuid("idem_key"),
    // API29, on the ask's last payout, the one `spread` left short (holdOf):
    // `hold`, how much of the hold for the host's cancel charges (B50's min(owed, cover)) asks have accounted for, and
    // each charged event's owed; `heldPaise`, the part of its rise since the last ask still standing that this ask left
    // behind on what it asked from, for `heldFor` (event ids). The ask's other payouts: 0, none and null.
    heldPaise: integer("held_paise").notNull().default(0),
    heldFor: uuid("held_for").array().notNull().default(sql`'{}'::uuid[]`),
    hold: jsonb("hold").$type<{ paise: number; owed: Record<string, number> }>(),
  },
  (t) => [
    check("payouts_amount_positive", sql`${t.amountPaise} > 0`),
    check("payouts_utr", sql`${t.utr} is null or (length(${t.utr}) between 6 and 40 and ${t.utr} = upper(${t.utr}))`),
    check("payouts_status", sql`${t.status} in ('requested', 'paid', 'cancelled')`),
    index().on(t.eventId),
    index().on(t.hostId),
    index().on(t.hostId, t.createdAt),
    uniqueIndex("payouts_one_per_key").on(t.askedBy, t.idemKey).where(sql`${t.idemKey} is not null`),
  ],
);

// Where Orbit pays a host (Money flow, bank account): an account number and IFSC, or a UPI ID. It starts `checking`;
// staff check it by hand in Galaxy (no penny drop) and verify or reject it; a replacement starts checking again. The
// full number and UPI ID are for Galaxy's Money holders alone: never logged, never sent to the host apps, which see the
// bank's name and the last 4.
export const payoutAccounts = pgTable(
  "payout_accounts",
  {
    hostId: uuid("host_id")
      .primaryKey()
      .references(() => hosts.id),
    kind: text("kind", { enum: ["bank", "upi"] }).notNull(),
    holder: text("holder").notNull(),
    accountNumber: text("account_number"),
    ifsc: text("ifsc"),
    upi: text("upi"),
    bankName: text("bank_name").notNull(),
    last4: text("last4").notNull(),
    state: text("state", { enum: ["checking", "verified", "rejected"] }).notNull().default("checking"),
    reason: text("reason"), // staff's why, on a rejection
    checkedBy: uuid("checked_by").references(() => users.id),
    checkedAt: at("checked_at"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("payout_accounts_kind", sql`(${t.kind} = 'bank' and ${t.accountNumber} is not null and ${t.ifsc} is not null and ${t.upi} is null) or (${t.kind} = 'upi' and ${t.upi} is not null and ${t.accountNumber} is null and ${t.ifsc} is null)`),
    check("payout_accounts_state", sql`${t.state} in ('checking', 'verified', 'rejected')`),
  ],
);

// Every Razorpay webhook event we took, by Razorpay's event id: a repeat is a no-op. `handledAt` null: nothing to match yet
// (a refund we don't know), left for the poller.
export const razorpayEvents = pgTable("razorpay_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: at("received_at").notNull(),
  handledAt: at("handled_at"),
});

// Webhooks refused (a bad signature, a body we can't read), for Galaxy. `excerpt`: the event and ids only, never the body.
export const failedWebhooks = pgTable(
  "failed_webhooks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    receivedAt: at("received_at").notNull(),
    reason: text("reason").notNull(),
    excerpt: text("excerpt").notNull(),
  },
  (t) => [index().on(t.receivedAt)],
);

// A staff message to a segment (notifications build plan PR 9, broadcasts.ts). `cursor`: the last user id sent to, so a
// restart resumes after it; `sent` and `failed` count people.
export const broadcasts = pgTable(
  "broadcasts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type", { enum: ["news", "notice"] }).notNull(),
    segment: jsonb("segment").$type<BroadcastSegment>().notNull(),
    channels: jsonb("channels").$type<BroadcastChannel[]>().notNull(), // the inbox always
    content: jsonb("content").$type<{ title: string; text: string }>().notNull(),
    status: text("status", { enum: ["waiting", "scheduled", "sending", "sent", "cancelled"] }).notNull(),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    confirmedBy: uuid("confirmed_by").references(() => users.id),
    sendAt: at("send_at"),
    audienceCount: integer("audience_count").notNull().default(0),
    sent: integer("sent").notNull().default(0),
    failed: integer("failed").notNull().default(0),
    cursor: uuid("cursor"),
    reason: text("reason"), // why it was cancelled
    autoAt: at("auto_at"), // history: the old 24 h self-send for a sole Platform holder; no longer set (27 Nov 2026)
    idemKey: uuid("idem_key"), // the form's key (API28): the same key again answers this one
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.status), index().on(t.createdAt), uniqueIndex("broadcasts_one_per_key").on(t.createdBy, t.idemKey).where(sql`${t.idemKey} is not null`)],
);

// Every Ask Orbit question and its reply, and every Orbit AI one in the HQ app (ask.ts), for Galaxy's log and cost per
// day (people's asks only). Tokens are what the model billed; `costMicroUsd` is them at the model's prices (ASK_PRICES).
// An error row has no reply and no tokens. Deleted with the account (auth/deletion.ts).
export const askLog = pgTable(
  "ask_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    at: at("at").notNull(),
    question: text("question").notNull(),
    reply: text("reply"),
    status: text("status", { enum: ["ok", "refused", "error"] }).notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
    // Where it was asked: people's Ask Orbit, or Orbit AI in the HQ app.
    surface: text("surface", { enum: ["orbit", "hq"] }).notNull().default("orbit"),
  },
  (t) => [index().on(t.at), index().on(t.userId, t.at)],
);

// A photo on an ended event's page (EVENT26, events/after.ts). Who added it and when is the record of the tick that the
// people in it agreed, so a removed one keeps its row; its file goes. Hidden: a report took it off the page until staff
// remove it or keep it, its file under a new link only staff and the host are given. `moveTo` is that new link until the
// file is there; `trash` the links whose files must still be deleted, never used again. Both are written with the change that
// needs them, done right after it, and tried again by the sweep until they are.
export const eventPhotos = pgTable(
  "event_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    link: text("link").notNull(),
    ratio: text("ratio", { enum: ["4:3", "3:4"] }).notNull(),
    tone: text("tone").notNull(),
    addedBy: uuid("added_by").notNull().references(() => users.id),
    addedAt: at("added_at").notNull(),
    hiddenAt: at("hidden_at"),
    removedAt: at("removed_at"),
    removedBy: uuid("removed_by").references(() => users.id),
    moveTo: text("move_to"),
    trash: text("trash").array().notNull().default([]),
  },
  (t) => [index().on(t.eventId), index("event_photos_untidy").on(t.id).where(sql`${t.moveTo} is not null or ${t.trash} <> '{}'`)],
);

// A person's report of an event or a host (X15, reports.ts): exactly one of the two. Staff with Queues resolve or
// dismiss it in Galaxy. Reports stay with their event or host, so neither can be deleted while one points at it.
export const reports = pgTable(
  "reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    eventId: uuid("event_id").references(() => events.id),
    hostId: uuid("host_id").references(() => hosts.id),
    // A person reported from that event's room (inRoom R2): always with the event, which says where they were seen.
    subjectUserId: uuid("subject_user_id").references(() => users.id),
    // A photo on that event's page (EVENT26): always with the event, never with a person.
    photoId: uuid("photo_id").references(() => eventPhotos.id),
    reason: text("reason", { enum: ["inPhoto", "under18", "misleading", "scam", "unsafe", "offensive", "spam", "other"] }).notNull(),
    note: text("note"),
    status: text("status", { enum: ["open", "resolved", "dismissed"] }).notNull().default("open"),
    staffNote: text("staff_note"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: at("decided_at"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("reports_one_subject", sql`(${t.eventId} is null) <> (${t.hostId} is null)`),
    check("reports_status", sql`${t.status} in ('open', 'resolved', 'dismissed')`),
    check("reports_person_in_event", sql`${t.subjectUserId} is null or ${t.eventId} is not null`),
    check("reports_photo_in_event", sql`${t.photoId} is null or (${t.eventId} is not null and ${t.subjectUserId} is null)`),
    index().on(t.status, t.createdAt),
    // One open report per person per subject: a second is answered with the first. A person is a subject per room
    // they were reported from; their room's event stays a subject of its own, as a photo's does.
    uniqueIndex("reports_one_open_event").on(t.userId, t.eventId).where(sql`${t.status} = 'open' and ${t.eventId} is not null and ${t.subjectUserId} is null and ${t.photoId} is null`),
    uniqueIndex("reports_one_open_host").on(t.userId, t.hostId).where(sql`${t.status} = 'open' and ${t.hostId} is not null`),
    uniqueIndex("reports_one_open_user").on(t.userId, t.eventId, t.subjectUserId).where(sql`${t.status} = 'open' and ${t.subjectUserId} is not null`),
    uniqueIndex("reports_one_open_photo").on(t.userId, t.photoId).where(sql`${t.status} = 'open' and ${t.photoId} is not null`),
    index().on(t.eventId),
    index().on(t.hostId),
    index().on(t.subjectUserId),
    index().on(t.photoId),
  ],
);

// Help and support (X16, support.ts): one thread per person per app at a time, from Help's Write to us. Staff with Queues
// read and answer them in Galaxy; a reply reaches the person as a supportReply notice. A thread that isn't closed takes
// the person's next message; once closed, the next one starts a new thread.
export const supportThreads = pgTable(
  "support_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id),
    app: text("app", { enum: ["orbit", "launch", "station"] }).notNull(),
    status: text("status", { enum: ["open", "answered", "closed"] }).notNull().default("open"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(), // the last message
  },
  (t) => [
    check("support_threads_app", sql`${t.app} in ('orbit', 'launch', 'station')`),
    check("support_threads_status", sql`${t.status} in ('open', 'answered', 'closed')`),
    index().on(t.status, t.updatedAt),
    // One thread that isn't closed per person per app, even for two sends at once.
    uniqueIndex("support_threads_one_live").on(t.userId, t.app).where(sql`${t.status} <> 'closed'`),
  ],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id").notNull().references(() => supportThreads.id, { onDelete: "cascade" }),
    from: text("from", { enum: ["person", "staff"] }).notNull(),
    staffId: uuid("staff_id").references(() => users.id),
    body: text("body").notNull(),
    createdAt: at("created_at").notNull(),
  },
  (t) => [check("support_messages_from", sql`${t.from} in ('person', 'staff')`), index().on(t.threadId, t.createdAt)],
);

// ---------- inRoom (rooms.ts): meetup guests who were let in meet in the app ----------

// A guest's card in an event's room. Leaving sets left_at and joining again clears it; staff removal is for good.
export const roomMembers = pgTable(
  "room_members",
  {
    id: uuid("id").primaryKey().defaultRandom(), // the only id the app ever sees for a member
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id),
    line: text("line").notNull(),
    reach: jsonb("reach").$type<RoomReach[]>().notNull(),
    joinedAt: at("joined_at").notNull(),
    leftAt: at("left_at"),
    removedAt: at("removed_at"),
    removedBy: uuid("removed_by").references(() => users.id),
  },
  (t) => [
    unique("room_members_one_per_event").on(t.eventId, t.userId),
    check("room_members_line", sql`char_length(${t.line}) between 1 and 120`),
    check("room_members_reach", sql`jsonb_typeof(${t.reach}) = 'array' and jsonb_array_length(${t.reach}) between 1 and 3`),
    index().on(t.userId),
  ],
);

// An ask to connect between two members of a room: one per pair, whoever asked first.
export const roomAsks = pgTable(
  "room_asks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    fromMember: uuid("from_member").notNull().references(() => roomMembers.id, { onDelete: "cascade" }),
    toMember: uuid("to_member").notNull().references(() => roomMembers.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted", "declined"] }).notNull().default("pending"),
    createdAt: at("created_at").notNull(),
    updatedAt: at("updated_at").notNull(),
  },
  (t) => [
    check("room_asks_not_self", sql`${t.fromMember} <> ${t.toMember}`),
    check("room_asks_status", sql`${t.status} in ('pending', 'accepted', 'declined')`),
    uniqueIndex("room_asks_one_per_pair").on(sql`least(${t.fromMember}, ${t.toMember})`, sql`greatest(${t.fromMember}, ${t.toMember})`),
    index().on(t.eventId),
    index().on(t.fromMember),
    index().on(t.toMember),
  ],
);

// One person blocking another: global, both ways, in every room. Only Support lifts it.
export const userBlocks = pgTable(
  "user_blocks",
  {
    blockerId: uuid("blocker_id").notNull().references(() => users.id),
    blockedId: uuid("blocked_id").notNull().references(() => users.id),
    createdAt: at("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index().on(t.blockedId), check("user_blocks_not_self", sql`${t.blockerId} <> ${t.blockedId}`)],
);

// ---------- Document signing (sign/routes.ts; Galaxy staff plan, PR 7) ----------

// One row per version of a document. The open draft is the slug's next version, with `published_at` null; publishing
// stamps it, and a published row is never edited again (the routes only update where published_at is null).
// `resign` is chosen at publish: true asks everyone to sign this version again.
export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    audience: text("audience", { enum: ["staff", "host"] }).notNull(),
    title: text("title").notNull(),
    version: integer("version").notNull(),
    body: text("body").notNull(),
    resign: boolean("resign").notNull().default(false),
    publishedAt: at("published_at"),
    publishedBy: uuid("published_by").references(() => users.id),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("documents_slug_version").on(t.slug, t.version),
    uniqueIndex("documents_one_draft").on(t.slug).where(sql`${t.publishedAt} is null`),
    check("documents_audience", sql`${t.audience} in ('staff', 'host')`),
    check("documents_version_positive", sql`${t.version} > 0`),
  ],
);

// One person asked to sign one version, filled in for them (`body`, as shown, with its SHA-256). Signing fills the
// rest in one step: the typed name, the phone the code went to, the address and browser, and the PDF's private key
// (signed/<user id>/<random>.pdf, never under /media). An unsigned request can be voided; a signed one is kept as is.
export const signatures = pgTable(
  "signatures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id").notNull().references(() => documents.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    hostId: uuid("host_id").references(() => hosts.id),
    inviteId: uuid("invite_id").references(() => staffInvites.id), // staff onboarding's invite (PR 8)
    fields: jsonb("fields").$type<SignFields>().notNull().default({}), // as given when asked, so a new version asks again with them
    body: text("body").notNull(),
    bodySha256: text("body_sha256").notNull(),
    requestedBy: uuid("requested_by").notNull().references(() => users.id),
    requestedAt: at("requested_at").notNull(),
    typedName: text("typed_name"),
    phone: text("phone"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    signedAt: at("signed_at"),
    pdfKey: text("pdf_key"),
    voidedAt: at("voided_at"),
    voidedBy: uuid("voided_by").references(() => users.id),
  },
  (t) => [
    index().on(t.userId),
    index().on(t.documentId),
    index().on(t.hostId),
    // One open request per person, version and host: asks at once, and a publish asking again, insert with on conflict
    // do nothing. The host as an expression, so no host counts as one value without NULLS NOT DISTINCT (Postgres 15).
    uniqueIndex("signatures_one_open")
      .on(t.documentId, t.userId, sql`coalesce(${t.hostId}, '00000000-0000-0000-0000-000000000000'::uuid)`)
      .where(sql`${t.signedAt} is null and ${t.voidedAt} is null`),
    // Signed whole or not at all, and never both signed and voided.
    check(
      "signatures_signed_whole",
      sql`(${t.signedAt} is null) = (${t.typedName} is null) and (${t.signedAt} is null) = (${t.phone} is null) and (${t.signedAt} is null) = (${t.ip} is null) and (${t.signedAt} is null) = (${t.pdfKey} is null)`,
    ),
    check("signatures_signed_or_voided", sql`${t.signedAt} is null or ${t.voidedAt} is null`),
  ],
);
