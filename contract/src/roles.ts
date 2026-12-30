import { z } from "zod";
import { allCities } from "./cities.ts";
import type { HostStatus } from "./hosts.ts";
import { RequestSignature } from "./sign.ts";

// Roles (Orbit flows: Roles, settled 16 Nov 2026): a person's host teams and staff access, as the API sends them.

// Orbit's staff: each holds roles the platform owner makes, and a role is a set of HQ pages, each its own permission
// (owner, 8 Dec 2026: "need each section/page access"). Each page is one of hqNav's items (hqNav.ts), and the API routes
// it reads are gated by it (requirePage in api/src). The platform owner holds every one.
export const STAFF_PAGES = [
  "analytics",
  "website",
  "users",
  "support",
  "reports",
  "rooms",
  "requests",
  "hosts",
  "teams",
  "events",
  "check-in",
  "venues",
  "slot-holds",
  "payments",
  "bookings",
  "refunds",
  "disputes",
  "payouts",
  "payout-accounts",
  "fees",
  "failed-webhooks",
  "app-content",
  "notifications",
  "staff",
  "careers",
  "activity",
] as const;
export const StaffPage = z.enum(STAFF_PAGES);
export type StaffPage = z.infer<typeof StaffPage>;
// Pages no role can hold: the platform owner's alone (owner, 23 Dec 2026: Activity, the audit log, is owner only).
// Never in a role's ticks, and the staff_roles check (api/src/db/schema.ts) refuses them.
export const OWNER_PAGES = ["activity"] as const satisfies readonly StaffPage[];
export const RolePage = StaffPage.exclude(OWNER_PAGES);
export type RolePage = z.infer<typeof RolePage>;
export const ROLE_PAGES = RolePage.options;

// The six permissions a role was until 8 Dec 2026, now only for HQ phone builds from before pages (1.0.0), which draw
// their sections from them. `FEATURE_PAGES`: the pages each one opened in full (the 0052 migration turned each role's
// features into these); /me lists a feature while the person holds any of its pages.
export const STAFF_FEATURES = ["people", "hosts", "queues", "money", "platform", "staff"] as const;
export const StaffFeature = z.enum(STAFF_FEATURES);
export type StaffFeature = z.infer<typeof StaffFeature>;
export const FEATURE_PAGES: Record<StaffFeature, readonly StaffPage[]> = {
  people: ["analytics", "website", "users", "careers"],
  hosts: ["requests", "hosts", "teams", "events", "check-in", "venues", "slot-holds"],
  queues: ["support", "reports", "rooms"],
  money: ["payments", "bookings", "refunds", "disputes", "payouts", "payout-accounts", "fees", "failed-webhooks"],
  platform: ["app-content", "notifications"],
  staff: ["staff"],
};
export const featuresOf = (pages: readonly string[]) => STAFF_FEATURES.filter((f) => FEATURE_PAGES[f].some((p) => pages.includes(p)));

// Hosts (Orbit flows: Hosts, "Becoming a host"): start one with a name, a kind and a city from the city list.
export const HOST_KINDS = {
  college: "College",
  "college-club": "College club",
  "comedy-group": "Comedy group",
  "jam-circle": "Jam circle",
  "cafe-meetup": "Café meetup",
  "startup-community": "Startup community",
  company: "Company",
  "housing-society": "Housing society",
  "workshop-studio": "Workshop studio",
  venue: "Venue",
  performer: "Performer",
  other: "Other",
} as const;
export const HostKind = z.enum(Object.keys(HOST_KINDS) as [keyof typeof HOST_KINDS, ...(keyof typeof HOST_KINDS)[]]);

// Only roles that have started: an invite not yet accepted, or an Admin or Event lead not yet confirmed, adds nothing.
// One per host the person has any seat on: on the host itself (`admin`, `desk`), or only on some of its events.
export const Team = z.object({
  hostId: z.string(),
  kind: z.string(), // a HostKind; plain text so an older app still reads a kind added later
  name: z.string(),
  owner: z.boolean(),
  admin: z.boolean(),
  desk: z.boolean(), // a Venue's counter seat: role crew with no event (Play: At the desk)
  // Always empty, as builds from before event seats read it: their contract allows only these names here, and the app
  // parses its kept /me on every start, so anything else would sign them out. Event seats are `eventRoles`.
  events: z.record(z.string(), z.enum(["Curator", "Co-curator", "Crew"])),
  // An event's id → their seat on it, Event lead or Crew, till its check-in closes (3 hours after its end); then it's
  // gone (B10). Missing from a /me kept before it, so it defaults. In order, soonest first (API1b): events not yet over by
  // their start, so the one on now leads; then those over whose door is still open; then those with no date yet;
  // cancelled last. The app lands a lead or Crew on the first.
  eventRoles: z.record(z.string(), z.enum(["lead", "crew"])).default({}),
  // The host's status (API22), so Play Partner keeps an owner's archived venue in You with Restore. Staff suspension
  // reads as archived if it was archived, else paused. Missing from an older API's /me, or a value added later: live.
  status: z.enum(["live", "paused", "archived"]).catch("live"),
});
export type Team = z.infer<typeof Team>;
// `demo`: the HQ app's App Review account (api/src/auth/review.ts). It looks like staff so the hq app shows Home, and
// holds nothing: every staff route answers it a fixed sample or 404 (api/src/auth/review-demo.ts). Galaxy refuses it.
// `pages`: plain text, so an older app still reads a page added later; none in an account saved before pages, until the
// app reads /me again. `features`: for HQ builds from before pages.
export const Staff = z.object({ owner: z.boolean(), pages: z.array(z.string()).default([]), features: z.array(StaffFeature), confirmed: z.boolean(), demo: z.boolean().optional() });
export type Staff = z.infer<typeof Staff>;
export const Roles = z.object({ teams: z.array(Team), staff: Staff.nullable() });
export type Roles = z.infer<typeof Roles>;

// POST /hosts
export const CityName = z.string().refine((c) => allCities.some((x) => x.name === c), "Pick a city from the list");
export const StartHost = z.object({
  name: z.string().trim().min(1).max(100),
  kind: HostKind,
  city: CityName,
});

// POST /hosts/:id/team: a phone number or email, the same field as sign-in.
// `role: "desk"` is for a Venue's counter; absent means Admin.
export const InviteAdmin = z.object({ to: z.string().min(1).max(254), role: z.enum(["admin", "desk"]).optional() });

// POST /events/:id/team (B10): an Admin adds the event's lead or its Crew; the lead adds Crew. A lead starts once
// whoever added them confirms (POST /events/:id/team/:seat/confirm), Crew on Accept (POST /invites/:id/accept).
export const InviteToEvent = z.object({ to: z.string().min(1).max(254), role: z.enum(["lead", "crew"]) });
// GET /events/:id/team, for its Admins and its lead: who's on it, and the invites waiting (an Admin sees every one, the
// lead Crew's). Empty once its check-in has closed, as every seat on it has ended.
export type EventTeam = {
  members: { id: string; userId: string; name: string | null; role: "lead" | "crew" }[];
  invites: { id: string; contact: string; role: "lead" | "crew"; sentAt: string; accepted: boolean; acceptedBy: string | null; addedBy: string }[];
};

// Galaxy, People: suspending needs a reason; no `until` closes the account for good.
export const Suspend = z.object({ reason: z.string().trim().min(3).max(500), until: z.iso.datetime().nullable() });
export const Lift = z.object({ reason: z.string().trim().min(3).max(500) });

// Galaxy, Platform › Staff. Each is a risky action, so each takes a written reason (Galaxy flow).
const reason = z.string().trim().min(3).max(500);
export const GrantRoles = z.object({ userId: z.uuid(), roleIds: z.array(z.uuid()).min(1).max(50), reason });
export const StaffReason = z.object({ reason }); // confirming or taking away a role, or retiring one
// A role, made, renamed and retired by the platform owner only. Its pages come back in STAFF_PAGES order, once each.
export const SaveRole = z.object({
  name: z.string().trim().min(1).max(60),
  permissions: z.array(RolePage).min(1).transform((ps) => ROLE_PAGES.filter((p) => ps.includes(p))),
  reason,
});
export const EditRole = z.union([SaveRole, StaffReason.extend({ retire: z.literal(true) })]); // PATCH: edit, or retire
// GET /galaxy/staff/roles: the open roles; `holders`: people with it, waiting or started.
export const StaffRole = z.object({ id: z.string(), name: z.string(), permissions: z.array(StaffPage), holders: z.number() });
export type StaffRole = z.infer<typeof StaffRole>;

// Galaxy, Staff › Invite (Galaxy staff plan, PR 8): a phone or email, the roles it gives, the staff papers to sign first
// (each the latest published version, with what fills its blanks; at least one, owner's Q4: "new invites always sign
// first") and a reason.
export const InviteStaff = z.object({
  to: z.string().min(1).max(254),
  roleIds: z.array(z.uuid()).min(1).max(50),
  papers: z.array(z.object({ documentId: z.uuid(), fields: RequestSignature.shape.fields })).min(1).max(10),
  reason,
});
// Where an invite is answered: the email's link, and the one the inviter sends a phone.
export const ONBOARDING_LINK = "https://hq.heyorbit.in/onboarding";
// Signed, by its grants: waiting for a second holder of Staff, active once started, ended once none is left. Lapsed:
// unsigned 14 days after it was sent. Deleted: the person deleted their account.
export type InviteState = "invited" | "accepted" | "waiting" | "active" | "ended" | "withdrawn" | "declined" | "lapsed" | "deleted";
// Under way, so Galaxy lets an account without access in to Onboarding.
export const inviteUnderWay = (s: InviteState) => s === "invited" || s === "accepted" || s === "waiting";
// GET /galaxy/staff/invites: newest first. `papers` to sign, `signed` of them.
export type StaffInvite = {
  id: string;
  contact: string;
  state: InviteState;
  roles: { id: string; name: string }[];
  papers: number;
  signed: number;
  invitedBy: { id: string; name: string | null };
  invitedAt: string;
  expiresAt: string;
  user: { id: string; name: string | null } | null;
};
// GET /me/staff-invite: the invite this account can answer or is onboarding through, or null. A paper's `id` is the
// signature to sign (/me/papers/:id), null until the invite is accepted.
export type MyStaffInvite = {
  id: string;
  state: InviteState;
  roles: string[];
  invitedBy: string | null;
  expiresAt: string;
  papers: { id: string | null; title: string; signedAt: string | null }[];
};

// GET /galaxy/staff: every open grant, waiting or active, with its role.
export type StaffGrant = {
  id: string;
  userId: string;
  name: string | null;
  role: { id: string; name: string; permissions: StaffPage[] };
  addedBy: string;
  status: "waitingConfirm" | "startsLater" | "active";
  startsAt: string | null;
};

// A person as GET /galaxy/people finds them: contacts in full for holders of Users, masked for holders of Staff alone.
// No q, a page of everyone (GalaxyPeople); a search, a page of who it found, or with no page the first as GalaxyPerson[].
export type GalaxyPerson = { id: string; name: string | null; phone: string | null; email: string | null; suspended: boolean; since: string };
export type GalaxyPeople = { people: GalaxyPerson[]; total: number; page: number; pageSize: number };
// GET /galaxy/people/:id. `owner` and `staff` are null for viewers without Staff.
export type GalaxyPersonFile = GalaxyPerson & {
  phoneVerified: boolean;
  emailVerified: boolean;
  dob: string | null;
  gender: string | null;
  suspendedUntil: string | null;
  suspensionReason: string | null;
  deletionDue: string | null;
  roomBarredAt: string | null;
  waitlistedAt: string | null; // joined the old heyorbit.in waitlist, merged by phone (4 Dec 2026)
  review: boolean; // an App Store or Play reviewer's account (api/src/auth/review.ts)
  owner: boolean | null;
  staff: StaffPage[] | null;
  hosts: { id: string; slug: string; name: string; status: HostStatus; owner: boolean }[];
  devices: { name: string; client: "app" | "web"; since: string; lastActive: string }[];
  history: { action: string; by: string | null; reason: string | null; at: string }[];
};
