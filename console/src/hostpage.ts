// Console Host page's words and checks (WEB22, plan F42 B45; docs/context/web22-console-host-page.md, board
// HostPage.dc.html, Take 8): worked out here so they can be tested without a browser. The page reads; these only shape.
import {
  allCities, EditHost, hasClip, HOST_KINDS, HostSlug, type HostPage, type HostStats, type HostStatus, type HostVerification, indiaDay, PHOTO_MAX_BYTES, typedClip, type VerifyNeed,
} from "@orbit/contract";
import { count } from "./home.ts";

// ---------- The form ----------
// What the fields hold, as typed. About, Website and Clip are "" when empty.
export type Draft = {
  name: string;
  slug: string;
  about: string;
  kind: string;
  city: string;
  website: string;
  clip: string;
  visibility: "public" | "private";
};
export type Changes = Partial<Omit<Draft, "about" | "website" | "clip">> & { about?: string | null; website?: string | null; clip?: string | null };

// The page's eight fields; PATCH takes more (feePlan, Money's), which this page never sends. Checked by key, then by
// EditHost: zod refuses .pick() on EditHost (it has a refinement). Anything else refused, not dropped.
const PAGE_FIELDS: readonly string[] = ["name", "slug", "about", "kind", "city", "website", "clip", "visibility"];
export function pageEdit(c: unknown) {
  if (!c || typeof c !== "object" || Object.keys(c).some((k) => !PAGE_FIELDS.includes(k))) return null;
  const b = EditHost.safeParse(c);
  return b.success ? b.data : null;
}

export const draftOf = (h: HostPage): Draft => ({
  name: h.name,
  slug: h.slug,
  about: h.about ?? "",
  kind: h.kind,
  city: h.city,
  website: h.website ?? "",
  clip: h.clip ?? "",
  visibility: h.visibility,
});

// About as sent: blank is null. The stored one goes through it too, so a stored "  " doesn't turn Save on.
const aboutOf = (a: string | null) => (a?.trim() ? a : null);

// Only the fields that changed, as PATCH /hosts/:id takes them: the name trimmed, an empty About, Website or Clip as null.
export function changesOf(h: HostPage, d: Draft): Changes {
  const c: Changes = {};
  const name = d.name.trim();
  const about = aboutOf(d.about);
  const website = d.website.trim() || null;
  if (name !== h.name) c.name = name;
  if (d.slug !== h.slug) c.slug = d.slug;
  if (about !== aboutOf(h.about)) c.about = about;
  if (d.kind !== h.kind) c.kind = d.kind;
  if (d.city !== h.city) c.city = d.city;
  if (website !== h.website) c.website = website;
  // Only a performing kind has the field. One that isn't a clip goes as typed, so canSave refuses it.
  const clip = typedClip(d.clip);
  if (hasClip(d.kind) && clip !== (h.clip ?? null)) c.clip = clip === undefined ? d.clip : clip;
  if (d.visibility !== h.visibility) c.visibility = d.visibility;
  return c;
}

// Save is on when something changed and every change passes the API's own check.
export const canSave = (c: Changes) => pageEdit(c) !== null;

// A verified host's rename asks first: a new name loses the tick.
export const RENAME = "A new name loses the verified tick till Orbit checks it again.";
export const nameLine = (h: HostPage) => (h.verified ? RENAME : null);
export const confirmRename = (h: HostPage, c: Changes) => h.verified && c.name !== undefined;

// The line under Link: the first that holds.
export const slugOk = (slug: string) => HostSlug.safeParse(slug).success;
export function slugLine(h: HostPage, slug: string) {
  if (!slugOk(slug)) return { warn: true, text: "Lowercase letters, numbers and single hyphens, at least 3." };
  if (slug !== h.slug) return { warn: false, text: `The old link heyorbit.in/h/${h.slug} still leads here.` };
  return { warn: false, text: "Old links still lead here if you change it." };
}

// Website: optional, https only.
export const websiteOk = (w: string) => !w.trim() || pageEdit({ website: w.trim() }) !== null;
export const WEBSITE = "Use a link that starts with https://";

// Clip: optional, a link the contract reads (CLIP_WHY says what).
export const clipOk = (c: string) => typedClip(c) !== undefined;

// An event host picks any kind but Venue; a venue's kind isn't changed here.
export const EVENT_KINDS = Object.entries(HOST_KINDS).filter(([k]) => k !== "venue");
// The City field's list: each name once (a name can be in two states).
export const CITY_NAMES = [...new Set(allCities.map((c) => c.name))];

export const SEEN = {
  public: { label: "Public", line: "Shows in search and Discover, and people can follow it." },
  // GET /public/hosts/:slug serves only public, live hosts: a private host's page is hidden, its events open by link.
  private: { label: "Link only", line: "The page is hidden, and its events open only by link. Search and Discover leave them out." },
} as const;

// ---------- Pictures ----------
export type Which = "logo" | "banner";
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"];
// The API's own words for a file it would turn away; checked before the upload goes.
export function pictureProblem(size: number, type: string) {
  if (!PICTURE_TYPES.includes(type)) return "That file isn't an image we can use. Choose a JPG, PNG or WebP.";
  if (size > PHOTO_MAX_BYTES) return "That image is over 5 MB.";
  if (size === 0) return "That file isn't an image we can use. Choose a JPG, PNG or WebP.";
  return null;
}

// ---------- Followers ----------
export const followersLine = (s: Pick<HostStats, "newFollowers">) =>
  s.newFollowers > 0 ? `Followers · ${count(s.newFollowers)} new this week` : "Followers";

// ---------- Status ----------
// The API refuses every edit to an archived or suspended host (409 hostClosed); a paused one stays editable.
export const editable = (status: HostStatus) => status === "live" || status === "paused";
// View page: the public page answers only for a public, live host.
export const viewable = (h: Pick<HostPage, "visibility" | "status">) => h.visibility === "public" && h.status === "live";

export type Action = "pause" | "resume" | "archive" | "restore";
export const ACTIONS: readonly Action[] = ["pause", "resume", "archive", "restore"];
export type Move = { action: Action; label: string; notYet: boolean };
export const BUSY = "Pausing or archiving waits till every booking has ended and no refund or payout is open. Only you, the owner, can do it.";
export const NOT_OWNER = "Only the owner can pause or archive it.";

const LABEL: Record<Action, string> = { pause: "Pause host", resume: "Resume host", archive: "Archive host", restore: "Restore host" };
const BY_STATUS: Record<HostStatus, Action[]> = { live: ["pause", "archive"], paused: ["resume", "archive"], archived: ["restore"], suspended: [] };

// The owner's moves by status; while something is in the way, Pause and Archive read Not yet. Anyone else: none.
export function movesOf(status: HostStatus, owner: boolean, busy: boolean): { moves: Move[]; line: string | null } {
  if (!owner) return { moves: [], line: NOT_OWNER };
  const moves = BY_STATUS[status].map((action) => ({ action, label: LABEL[action], notYet: busy && (action === "pause" || action === "archive") }));
  return { moves, line: moves.some((m) => m.notYet) ? BUSY : null };
}

// Pause and Archive ask first; Resume and Restore go at once.
export function confirmOf(action: Action, name: string) {
  if (action === "pause") return { title: `Pause ${name}?`, line: "Its page and events stop showing till you resume it.", go: "Pause" };
  if (action === "archive") return { title: `Archive ${name}?`, line: "It closes till you restore it.", go: "Archive" };
  return null;
}

// ---------- Verification (EVENT23) ----------
// The line's word: "Asked 30 Dec" while Orbit has it.
export function verifyWord(v: HostVerification) {
  if (v.state === "asked") return v.at ? `Asked ${indiaDay(v.at).slice(4)}` : "Asked";
  return { none: "Not verified", declined: "Declined", verified: "Verified" }[v.state];
}

// Why it can't ask yet, in one line; null when it can. A host that isn't live comes first: Orbit's to lift when it's
// suspended, else the owner's, whose button is under it in Status. An archived host's page can't be edited, so what else is missing waits.
const NEED: Record<Exclude<VerifyNeed, "live">, string> = { logo: "add a logo", about: "say what you do", public: "make it public" };
export function verifyNeedsLine(missing: readonly VerifyNeed[], status: HostStatus, owner: boolean) {
  if (status === "suspended") return "Orbit suspended this host.";
  const back = status === "paused" ? "resume" : status === "archived" ? "restore" : null;
  if (back && !owner) return `Only the owner can ${back} this host.`;
  const all = missing.filter((m) => m !== "live").map((m) => NEED[m]);
  if (back && (!all.length || back === "restore")) return `Press ${LABEL[back]} first.`;
  if (back) all.push(`press ${LABEL[back]}`);
  return all.length ? `Finish your page first: ${all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]}.` : null;
}
