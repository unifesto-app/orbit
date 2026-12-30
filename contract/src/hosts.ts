import { z } from "zod";
import { Clip } from "./clip.ts";
import { CityName, type GalaxyPerson, HostKind } from "./roles.ts";
import { Text, UNSEEN } from "./text.ts";

// Hosts without events (Orbit flows: Hosts, Galaxy and Discover): the profile, its edits, and what the app and web read.

// A hostname out on the web: dotted, each label well formed, ending in a real-looking domain (never an IP address).
// Lowercase ASCII, as DNS and URL have it.
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
const realHostname = (d: string) => {
  const labels = d.split(".");
  return d.length <= 253 && labels.length >= 2 && labels.every((l) => LABEL.test(l)) && /^([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels.at(-1)!);
};

// The host's link: heyorbit.in/h/<slug>.
export const HostSlug = z
  .string()
  .min(3)
  .max(100)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens, with no hyphen at either end");

// How Orbit's 5% fee splits on a host's paid tickets (owner, 25 Nov 2026), the host's pick from day one. Charging it is the
// payments slice's; this is only the choice.
export const FEE_PLANS = { "3+2": "3% from buyer + 2% from you", "5+0": "5% from buyer + 0% from you" } as const;
export const FeePlan = z.enum(Object.keys(FEE_PLANS) as [keyof typeof FEE_PLANS, ...(keyof typeof FEE_PLANS)[]]);
export type FeePlan = z.infer<typeof FeePlan>;

// PATCH /hosts/:id: Admins change any of these. Logo and banner are uploads: PUT /hosts/:id/logo (square) and
// PUT /hosts/:id/banner (4:3), each cleared by DELETE.
export const EditHost = z
  .object({
    name: z.string().trim().min(1).max(100),
    slug: HostSlug,
    kind: HostKind,
    city: CityName,
    about: z.string().max(2000).nullable(), // plain text
    website: z.url({ protocol: /^https$/ }).max(200).nullable(), // https only
    clip: Clip.nullable(), // Hear them first: shown only on an ACT_KINDS host's page
    visibility: z.enum(["public", "private"]),
    feePlan: FeePlan,
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, "Change at least one thing");

// PUT and DELETE /hosts/:id/logo and /banner: the saved link, null once cleared.
export type LogoSaved = { logo: string | null };
export type BannerSaved = { banner: string | null };

// PUT /galaxy/hosts/:id/parent: make it a club of another host, or null to clear. A risky action, so a reason.
export const SetParent = z.object({ parentId: z.uuid().nullable(), reason: z.string().trim().min(3).max(500) });

// POST /galaxy/hosts/:id/verify: carries the name the staff member saw, so the badge can't land on a name they never checked.
// `askId`: from a host's ask to be verified (EVENT23), the ask staff were reading: refused once it's answered or withdrawn, so
// a link sent since is never verified unseen. The host's own page, and older HQ apps, send none.
export const VerifyHost = z.object({ reason: z.string().trim().min(3).max(500), name: z.string(), askId: z.uuid().optional() });

// What anyone reads of a public, live host: GET /public/hosts/:slug. The slug is the current one, so a client that
// came by an old link redirects. `followers` is null under 10 (Discover decision 16); `following` is null signed out.
// `loves`: the all-time Loved its on its events and the ones it's an act on (APP13), null under 10. `clip`: Hear them
// first (APP24), null on a kind that has none (ACT_KINDS). Both optional, as older APIs don't send them.
const Link = z.object({ slug: z.string(), name: z.string() });
export const PublicHost = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  kind: HostKind,
  city: z.string(),
  verified: z.boolean(),
  about: z.string().nullable(),
  website: z.string().nullable(),
  logo: z.string().nullable(),
  banner: z.string().nullable(),
  parent: Link.nullable(),
  clubs: z.array(Link),
  followers: z.number().nullable(),
  following: z.boolean().nullable(),
  loves: z.number().nullable().optional(),
  clip: z.string().nullable().optional(),
});
export type PublicHost = z.infer<typeof PublicHost>;

// A host's status (Hosts flow): live, paused by its owner, archived, or suspended by staff or for want of an Admin.
export const HOST_STATUSES = ["live", "paused", "suspended", "archived"] as const;
export type HostStatus = (typeof HOST_STATUSES)[number];

// Asking Orbit to verify a host (EVENT23; api/src/hosts/requests.ts). POST /hosts/:id/verification { link }, DELETE withdraws.
// The link is a page of the host's own that shows its Orbit link; staff open it, the API never does. `https://` is added
// when there's no scheme. What staff read must be what opens, so the site is typed in plain letters (no lookalikes,
// %-codes, port or username; a name in another script as its punycode) and the link kept is the one a browser makes of it.
const SITE_WHY = "Type the site in plain letters, like https://myclub.com";
export const VerifyLink = Text(1, 200).transform((typed, ctx) => {
  const no = (message: string) => {
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  };
  const s = /^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!/^https:\/\//i.test(s)) return no("Give a link that starts with https://");
  if (!/^https:\/\/[a-z0-9.-]+(?=[/?#]|$)/i.test(s)) return no(SITE_WHY);
  if (/[\s\\]/.test(s) || UNSEEN.test(s)) return no("Take the spaces and hidden characters out of the link");
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return no(SITE_WHY);
  }
  if (!realHostname(u.hostname)) return no(SITE_WHY);
  // A host's own Orbit page has its Orbit link on it, and proves nothing.
  if (u.hostname === "heyorbit.in" || u.hostname.endsWith(".heyorbit.in")) return no("Give your own website or profile, not your Orbit page");
  return u.href.length > 200 ? no("That link is too long. Use a shorter one") : u.href;
});
export const AskVerify = z.object({ link: VerifyLink });
// What a host needs before it can ask: a logo, an about, a public page, and to be live.
export const VERIFY_NEEDS = ["logo", "about", "public", "live"] as const;
export type VerifyNeed = (typeof VERIFY_NEEDS)[number];
// Where a host stands. `at`: since when it's verified, when it asked, or when Orbit declined. `link`: the ask's, while it's
// asked or declined. `reason`: Orbit's, declined only.
export const HostVerification = z.object({
  state: z.enum(["none", "asked", "verified", "declined"]),
  at: z.string().nullable(),
  link: z.string().nullable(),
  reason: z.string().nullable(),
  missing: z.array(z.enum(VERIFY_NEEDS)),
});
export type HostVerification = z.infer<typeof HostVerification>;

// Changing a host's owner (EVENT27; api/src/hosts/owner.ts). The owner offers it to another Admin (POST /hosts/:id/owner),
// who accepts within 14 days (POST …/owner/accept). With the owner gone, an Admin asks Orbit for themselves (POST
// …/owner/ask), and staff decide after 7 days. DELETE /hosts/:id/owner withdraws, turns down or stops the open one.
export const OfferOwner = z.object({ to: z.uuid() });
export const OWNER_WHYS = ["left", "unreachable", "lostAccount"] as const; // the owner left, can't be reached, lost their account
export const OwnerWhy = z.enum(OWNER_WHYS);
export type OwnerWhy = z.infer<typeof OwnerWhy>;
export const AskOwner = z.object({ why: OwnerWhy });
// Why someone can't ask now: the host is archived or suspended, a demo, or has a change open already; their account is set
// to be deleted; under 30 days an Admin; stopped or declined in the last 30 days; or asked 3 times in them.
export const OWNER_ASK_BLOCKS = ["closed", "review", "leaving", "open", "tooNew", "cooldown", "tooMany"] as const;
export type OwnerAskBlock = (typeof OWNER_ASK_BLOCKS)[number];
const OwnerName = z.object({ id: z.string(), name: z.string().nullable() }); // null once their account is deleted
// Where a change stands, for the host's Admins. An offer shows only to its two people; to any other Admin it's `none`.
export const HostOwnership = z.object({
  state: z.enum(["none", "offered", "asked"]),
  from: OwnerName.nullable(), // the owner; this and the next five are null with none open
  to: OwnerName.nullable(),
  why: OwnerWhy.nullable(), // an ask's
  at: z.string().nullable(), // when it was sent
  until: z.string().nullable(), // an offer's last moment to accept
  decideFrom: z.string().nullable(), // when Orbit may first answer an ask
  mine: z.boolean(), // the reader sent it
  forMe: z.boolean(), // it's offered to the reader
  canStop: z.boolean(), // another Admin's ask, which the reader may stop
  canAsk: z.boolean(), // the reader may ask Orbit now; always false for the owner
  askBlock: z.enum(OWNER_ASK_BLOCKS).nullable(), // why not; null for the owner
  askFrom: z.string().nullable(), // when they may, for tooNew, cooldown and tooMany
  admins: z.array(OwnerName), // who the owner can offer it to; empty for anyone else
  lockedUntil: z.string().nullable(), // the owner just changed: till then the reader can't add or change the bank account. Null for the owner after Orbit undid a change
  handOverFrom: z.string().nullable(), // the owner just changed: when the owner may next hand the host over; null if now, and for anyone else
});
export type HostOwnership = z.infer<typeof HostOwnership>;

// The team's view: GET /hosts/:id and what PATCH returns.
export const HostPage = PublicHost.omit({ followers: true, following: true, loves: true }).extend({
  status: z.enum(HOST_STATUSES),
  visibility: z.enum(["public", "private"]),
  suspendReason: z.string().nullable(),
  followers: z.number(),
  owner: z.boolean(), // the person reading is the owner
  feePlan: FeePlan,
  verification: HostVerification.optional(), // Admins only; older APIs don't send it
  ownership: HostOwnership.optional(), // the same
});
export type HostPage = z.infer<typeof HostPage>;

// GET /hosts/:id/stats, for its Admins. India days ("YYYY-MM-DD"), in rolling windows that end today: `week` is today and
// the 6 days before, `lastWeek` the 7 before those; `days` the 30 ending today (oldest first), `lastDays` the 30 before;
// `weeks` 12 of 7 days, oldest first, the last being `week`. Tickets: confirmed bookings, on the day booked. Earnings:
// ticket sales less commission, any included fee and refunds, on the day sold (a refund lowers the day it was sold on).
// New followers and saves: in `week`, still following or saved now.
// `hours` (WEB46): the last 28 days' tickets, as `days` counts them, by when they were booked: 7 rows (Monday first) of 24
// hours, India time. Optional: older APIs don't send it.
export type HostStats = {
  week: { tickets: number; earningsPaise: number };
  lastWeek: { tickets: number; earningsPaise: number };
  days: { day: string; tickets: number; earningsPaise: number }[];
  lastDays: { tickets: number; earningsPaise: number };
  hours?: number[][];
  weeks: { from: string; earningsPaise: number }[];
  followers: number;
  newFollowers: number;
  saves: number;
  newSaves: number;
};

// GET /hosts/:id/closing (the owner only), and the body of the `busy` refusal from pause and archive: what stands between
// the owner and pausing or archiving. Nothing is in the way when `busy` is false.
export const ClosingBooking = z.object({
  kind: z.enum(["event", "slot"]),
  id: z.string(), // the event's, the slot booking's (its station claim), or the ask's of an event a venue holds hours for (kind slot)
  name: z.string(), // the event's title (a held one's too), or the station's name
  startsAt: z.string(), // ISO
  endsAt: z.string(),
  booked: z.number(), // tickets confirmed for the event, or stations the slot booking or held event takes
});
export const HostClosing = z.object({
  busy: z.boolean(),
  bookings: z.array(ClosingBooking), // the first three, soonest start first
  more: z.number(), // how many beyond those three
  lastEndsAt: z.string().nullable(), // when the last of them all ends (all, not just the three)
  refunds: z.number(), // refunds to buyers not yet processed, and refund asks not yet answered
  payout: z.object({ amountPaise: z.number(), count: z.number() }).nullable(), // asked, not yet paid or cancelled
});
export type HostClosing = z.infer<typeof HostClosing>;

// GET /galaxy/hosts?q=&page=: by exact slug or by name; with no q, every host, newest first. With no page, the first of
// them as GalaxyHostRow[]; with one, GalaxyHosts.
export type GalaxyHostRow = { id: string; slug: string; name: string; city: string; status: HostStatus; verified: boolean };
export type GalaxyHosts = { hosts: GalaxyHostRow[]; total: number; page: number; pageSize: number };
type HostRef = { id: string; slug: string; name: string };
// GET /galaxy/hosts/:id: the staff page. The owner's contacts stay masked. `kind` as stored (HOST_KINDS' keys).
export type GalaxyHostFile = HostRef & {
  kind: string;
  city: string;
  about: string | null;
  website: string | null;
  logo: string | null;
  banner: string | null;
  status: HostStatus;
  visibility: "public" | "private";
  suspendReason: string | null;
  verified: { at: string; by: string | null } | null;
  parent: HostRef | null;
  clubs: (HostRef & { status: HostStatus })[];
  followers: number;
  team: { userId: string; name: string | null; role: "admin" | "lead" | "crew"; owner: boolean }[];
  owner: GalaxyPerson; // contacts masked
  // Orbit's host agreement, signed by the owner; null with none published. Payouts wait while it isn't current.
  agreement: { current: boolean; signed: { id: string; version: number; at: string } | null } | null;
};
// GET /galaxy/teams?page=: every started seat on every host's team, newest first. `event`: the event a lead or Crew is on.
export type GalaxySeat = {
  id: string; userId: string; name: string | null; role: "admin" | "lead" | "crew"; since: string; hostId: string; host: string; status: HostStatus;
  owner: boolean; event: { id: string; title: string } | null;
};
export type GalaxySeats = { seats: GalaxySeat[]; total: number; page: number; pageSize: number };

// A host's own domain (WEB28, api/src/hosts/domains.ts): www.myclub.com shows its page. A subdomain only: a bare domain
// can't carry the CNAME, and nothing with Orbit's name in it. Lowercase ASCII, so a name in another script comes in as its
// punycode, as DNS has it.
export const OwnDomain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((d) => d.replace(/^https?:\/\//, "").replace(/\/$/, ""))
  .refine((d) => realHostname(d) && d.split(".").length >= 3 && !d.includes("heyorbit"));
export const SetDomain = z.object({ domain: OwnDomain });
/** What to add at the domain's DNS: a TXT that shows it's this host's, and the CNAME to Orbit. */
export type DomainRecord = { type: "CNAME" | "TXT"; name: string; value: string };
// GET, PUT {domain} and DELETE /hosts/:id/domain, the host's Admins. `on` false: Orbit hasn't switched domains on.
export type HostDomain = { on: boolean; domain: { name: string; live: boolean; records: DomainRecord[]; problem: string | null } | null };
