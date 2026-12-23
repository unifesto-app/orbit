// Console Host page's words and checks (WEB22, plan F42 B45; docs/context/web22-console-host-page.md, board
// HostPage.dc.html, Take 8): worked out here so they can be tested without a browser. The page reads; these only shape.
import { allCities, EditHost, HOST_KINDS, HostSlug, type HostPage, type HostStats, type HostStatus, PHOTO_MAX_BYTES } from "@orbit/contract";
import { count } from "./home.ts";

// ---------- The form ----------
// What the fields hold, as typed. About and Website are "" when empty.
export type Draft = {
  name: string;
  slug: string;
  about: string;
  kind: string;
  city: string;
  website: string;
  visibility: "public" | "private";
};
export type Changes = Partial<Omit<Draft, "about" | "website">> & { about?: string | null; website?: string | null };

export const draftOf = (h: HostPage): Draft => ({
  name: h.name,
  slug: h.slug,
  about: h.about ?? "",
  kind: h.kind,
  city: h.city,
  website: h.website ?? "",
  visibility: h.visibility,
});

// Only the fields that changed, as PATCH /hosts/:id takes them: the name trimmed, an empty About or Website as null.
export function changesOf(h: HostPage, d: Draft): Changes {
  const c: Changes = {};
  const name = d.name.trim();
  const about = d.about.trim() ? d.about : null;
  const website = d.website.trim() || null;
  if (name !== h.name) c.name = name;
  if (d.slug !== h.slug) c.slug = d.slug;
  if (about !== h.about) c.about = about;
  if (d.kind !== h.kind) c.kind = d.kind;
  if (d.city !== h.city) c.city = d.city;
  if (website !== h.website) c.website = website;
  if (d.visibility !== h.visibility) c.visibility = d.visibility;
  return c;
}

// Save is on when something changed and every change passes the API's own check.
export const canSave = (c: Changes) => Object.keys(c).length > 0 && EditHost.safeParse(c).success;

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
export const websiteOk = (w: string) => !w.trim() || EditHost.safeParse({ website: w.trim() }).success;
export const WEBSITE = "Use a link that starts with https://";

// An event host picks any kind but Venue; a venue's kind isn't changed here.
export const EVENT_KINDS = Object.entries(HOST_KINDS).filter(([k]) => k !== "venue");
export const kindName = (k: string) => HOST_KINDS[k as keyof typeof HOST_KINDS] ?? k;
// The City field's list: each name once (a name can be in two states).
export const CITY_NAMES = [...new Set(allCities.map((c) => c.name))];

export const SEEN = {
  public: { label: "Public", line: "Shows in search and Discover, and people can follow it." },
  private: { label: "Link only", line: "Only people with the link see it. Search and Discover leave it out." },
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
export const STATUS_WORD: Record<HostStatus, string> = { live: "Live", paused: "Paused", archived: "Archived", suspended: "Suspended" };

export type Action = "pause" | "resume" | "archive" | "restore";
export const ACTIONS: readonly Action[] = ["pause", "resume", "archive", "restore"];
export type Move = { action: Action; label: string; notYet: boolean };
export const BUSY = "Pausing or archiving waits till every event with bookings has ended and no refund is open. Only you, the owner, can do it.";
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
