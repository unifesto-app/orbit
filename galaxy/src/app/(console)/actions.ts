"use server";

import { refresh } from "next/cache";
import { CLIP_WHY, type ContentAdmin, detailsOf, type GalaxyHostRow, type GalaxyPeople, type GalaxyPerson, saveRoles, typedClip } from "@orbit/contract";
import { galaxy } from "../../api";
import { languagesBody } from "./events/languages";

// Galaxy's risky actions (Roles flow): each carries a written reason the other side sees, and the API writes the change,
// its audit row and the email to that feature's holders together. Each answers with the API's message when it says no.

// `code`: the API's error code, where the form acts on it (a keyed form's keyUsed).
export type Done = { error?: string; ok?: number; code?: string; repeat?: true }; // repeat: done earlier, nothing new (API33)

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const path = (f: FormData, k: string) => encodeURIComponent(text(f, k));

async function run(method: "POST" | "PUT" | "PATCH" | "DELETE", url: string, body: unknown): Promise<Done> {
  const r = await galaxy(method, url, body);
  if (!r.ok) return { error: r.error.message };
  refresh(); // the page reads again, so it shows what changed
  return { ok: Date.now() };
}

// ─── People ───
export type Person = GalaxyPerson;
export type Found = { q: string; found?: GalaxyPeople; error?: string };

// A Server Action (a POST), never a link: what's typed is often a phone number or an email, and a page address would
// carry it into Caddy's access log (kept 180 days), Cloudflare's and the browser's history. Galaxy's server reaches the
// API directly, past Caddy's log, and the API logs who searched, never what was typed. `page`: 1 unless the form says,
// so a new search starts at its first.
export async function searchPeople(_: Found, f: FormData): Promise<Found> {
  const q = text(f, "q");
  if (!q) return { q }; // Clear: back to the list
  const r = await galaxy<GalaxyPeople>("GET", `/galaxy/people?${new URLSearchParams({ q, page: text(f, "page") || "1" })}`);
  return r.ok ? { q, found: r.data } : { q, error: r.error.message };
}

// "Until" is a day, in India's time: suspended to the end of it. Empty closes the account for good.
const endOfDay = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T23:59:59+05:30`).toISOString() : null);

export async function suspendPerson(_: Done, f: FormData) {
  const until = text(f, "until");
  if (until && !endOfDay(until)) return { error: "Pick a day, or leave it empty to close the account for good." };
  return run("POST", `/galaxy/people/${path(f, "id")}/suspend`, { reason: text(f, "reason"), until: endOfDay(until) });
}
export async function liftPerson(_: Done, f: FormData) {
  return run("POST", `/galaxy/people/${path(f, "id")}/lift`, { reason: text(f, "reason") });
}

// ─── Reports ───
// The note is optional and only staff see it.
export async function resolveReport(_: Done, f: FormData) {
  return run("POST", `/galaxy/reports/${path(f, "id")}/resolve`, { note: text(f, "reason") || undefined });
}
export async function dismissReport(_: Done, f: FormData) {
  return run("POST", `/galaxy/reports/${path(f, "id")}/dismiss`, { note: text(f, "reason") || undefined });
}

// ─── Rooms ───
// Removing a card and barring tell the person why; lifting a bar is from their People page.
export async function removeRoomCard(_: Done, f: FormData) {
  return run("POST", `/galaxy/rooms/${path(f, "eventId")}/members/${path(f, "memberId")}/remove`, { reason: text(f, "reason") });
}
export async function barFromRooms(_: Done, f: FormData) {
  return run("POST", `/galaxy/rooms/${path(f, "eventId")}/members/${path(f, "memberId")}/bar`, { reason: text(f, "reason") });
}
export async function unbarFromRooms(_: Done, f: FormData) {
  return run("POST", `/galaxy/rooms/unbar/${path(f, "id")}`, { reason: text(f, "reason") });
}

// ─── Support ───
// A reply reaches the person by push, inbox and email; close and reopen are logged.
export async function replySupport(_: Done, f: FormData) {
  return run("POST", `/galaxy/support/${path(f, "id")}/reply`, { body: text(f, "body") });
}
export async function setSupportStatus(_: Done, f: FormData) {
  return run("POST", `/galaxy/support/${path(f, "id")}/status`, { status: text(f, "status") });
}

// ─── Hosts ───
// Verify carries the name staff saw, so the badge can't land on a name nobody checked; from a
// host's ask to be verified, that ask's id too, so only the ask on screen is answered.
export async function verifyHost(_: Done, f: FormData) {
  return run("POST", `/galaxy/hosts/${path(f, "id")}/verify`, { reason: text(f, "reason"), name: String(f.get("name") ?? ""), askId: text(f, "askId") || undefined });
}
export async function unverifyHost(_: Done, f: FormData) {
  return run("DELETE", `/galaxy/hosts/${path(f, "id")}/verify`, { reason: text(f, "reason") });
}
export async function suspendHost(_: Done, f: FormData) {
  return run("POST", `/galaxy/hosts/${path(f, "id")}/suspend`, { reason: text(f, "reason") });
}
export async function liftHost(_: Done, f: FormData) {
  return run("POST", `/galaxy/hosts/${path(f, "id")}/lift`, { reason: text(f, "reason") });
}
// The parent by its current link; empty takes it out from under one.
export async function setParent(_: Done, f: FormData) {
  // "https://heyorbit.in/h/jam-circle/?utm=x", "heyorbit.in/jam-circle" and "jam-circle" are all jam-circle.
  const slug = text(f, "parent")
    .toLowerCase()
    .replace(/^.*heyorbit\.in\/(h\/)?/, "")
    .split(/[?#]/)[0]!
    .replace(/^\/+|\/+$/g, "");
  let parentId: string | null = null;
  if (slug) {
    const r = await galaxy<GalaxyHostRow[]>("GET", `/galaxy/hosts?q=${encodeURIComponent(slug)}`);
    if (!r.ok) return { error: r.error.message };
    // The search matches names and old links too; only the current link picks a parent, so it's never a near miss.
    const hit = r.data.find((h) => h.slug === slug);
    if (!hit) return { error: "No host has that link now. Copy it from the host's page." };
    parentId = hit.id;
  }
  return run("PUT", `/galaxy/hosts/${path(f, "id")}/parent`, { parentId, reason: text(f, "reason") });
}

// ─── Event Requests ───
// Approve makes the host and its draft event; changes and decline send the reason to the requester.
export async function approveRequest(_: Done, f: FormData) {
  return run("POST", `/galaxy/event-requests/${path(f, "id")}/approve`, { reason: text(f, "reason") });
}
export async function askChanges(_: Done, f: FormData) {
  return run("POST", `/galaxy/event-requests/${path(f, "id")}/changes`, { reason: text(f, "reason") });
}
export async function declineRequest(_: Done, f: FormData) {
  return run("POST", `/galaxy/event-requests/${path(f, "id")}/decline`, { reason: text(f, "reason") });
}
// A change of owner (EVENT27): give the host to the Admin who asked, or back to whoever had it.
export async function approveOwner(_: Done, f: FormData) {
  return run("POST", `/galaxy/event-requests/${path(f, "id")}/owner`, { reason: text(f, "reason") });
}
export async function undoOwner(_: Done, f: FormData) {
  return run("POST", `/galaxy/event-requests/${path(f, "id")}/undo`, { reason: text(f, "reason") });
}

// ─── Events ───
// Unpublish takes a published event back to draft while nobody has booked; cancel cancels its bookings. The host's Admins get the reason;
// ticket holders aren't told yet (H13.5).
export async function unpublishEvent(_: Done, f: FormData) {
  return run("POST", `/galaxy/events/${path(f, "id")}/unpublish`, { reason: text(f, "reason") });
}
export async function cancelEvent(_: Done, f: FormData) {
  return run("POST", `/galaxy/events/${path(f, "id")}/cancel`, { reason: text(f, "reason") });
}
// A question the host asks at booking (EVENT18) goes, with every answer to it; logged, and nobody is told.
export async function removeQuestion(_: Done, f: FormData) {
  return run("POST", `/galaxy/events/${path(f, "id")}/questions/${path(f, "questionId")}/remove`, { reason: text(f, "reason") });
}
// Promote adds the event's link to App content's Promoted list (or takes it out), saved as that page saves it: the whole
// list, with when it was read, so a change made since is refused. Needs Platform as well as Hosts.
export async function promoteEvent(_: Done, f: FormData) {
  const href = `/event/${text(f, "slug")}`;
  const on = text(f, "on") === "1";
  const r = await galaxy<ContentAdmin>("GET", "/galaxy/app-content");
  if (!r.ok) return { error: r.error.message };
  const list = r.data.content.promoted.filter((p) => p.href !== href);
  if (on && list.length >= 10) return { error: "Promoted holds 10 events. Take one out in App content first." };
  return run("PUT", "/galaxy/app-content/promoted", { value: on ? [...list, { href }] : list, at: r.data.saved.promoted?.at ?? null });
}

// Kind details: the category's boxes, saved whole; inRoom only on a meetup, where the box is shown. No reason: page
// content, logged without telling anyone.
export async function setEventDetails(_: Done, f: FormData) {
  const category = text(f, "category");
  const age = text(f, "minAge");
  return run("PATCH", `/galaxy/events/${path(f, "id")}/details`, {
    details: detailsOf(category, (k) => text(f, k)),
    minAge: age ? Number(age) : null,
    ...languagesBody(f),
    ...(category === "meetups" ? { inRoom: f.get("inRoom") === "on" } : {}),
  });
}

// ─── An event's people and what's inside a fest (X14) ───
// Each move sends the lineup the page showed, changed: the API replaces the whole list, and refuses it when the list it
// has isn't the one the page showed (`shown`). No reason: these are page content, logged without telling anyone.
type Credit = { personId: string; role: string };
const isCredit = (x: unknown): x is Credit => typeof x === "object" && x !== null && typeof (x as Credit).personId === "string" && typeof (x as Credit).role === "string";
const isId = (x: unknown): x is string => typeof x === "string";
// A hidden field's JSON list, or null when it isn't one of the right things.
const list = <T,>(f: FormData, k: string, is: (x: unknown) => x is T): T[] | null => {
  try {
    const v: unknown = JSON.parse(text(f, k));
    return Array.isArray(v) && v.every(is) ? v : null;
  } catch {
    return null;
  }
};
const BROKEN = { error: "Something on this page didn't load right. Reload and try again." };
// A person picked from the list, or a new one made first from a name and a line.
export async function addEventPerson(_: Done, f: FormData): Promise<Done> {
  const people = list(f, "people", isCredit);
  if (!people) return BROKEN;
  let personId = text(f, "personId");
  const made = !personId;
  if (made) {
    const r = await galaxy<{ id: string }>("POST", "/galaxy/persons", { name: text(f, "name"), headline: text(f, "headline") });
    if (!r.ok) return { error: r.error.message };
    personId = r.data.id;
  }
  const r = await galaxy("PUT", `/galaxy/events/${path(f, "id")}/people`, { shown: people, people: [...people,{ personId, role: text(f, "role") }] });
  if (!r.ok && made) refresh(); // the new person is in the picker now
  if (!r.ok) return { error: made ? `${text(f, "name")} is saved but not on this event. ${r.error.message} Then pick them from the list.` : r.error.message };
  refresh();
  return { ok: Date.now() };
}
export async function setEventPeople(_: Done, f: FormData) {
  const shown = list(f, "shown", isCredit), people = list(f, "people", isCredit);
  if (!shown || !people) return BROKEN;
  const r = await galaxy("PUT", `/galaxy/events/${path(f, "id")}/people`, { shown, people });
  if (!r.ok && r.error.error === "stale") refresh(); // shows the list as it is now
  if (!r.ok) return { error: r.error.message };
  refresh();
  return { ok: Date.now() };
}
// Links: one a line, the label then the https address ("Website https://asha.in").
export async function editPerson(_: Done, f: FormData) {
  const links = text(f, "links")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const at = l.lastIndexOf(" ");
      return { label: l.slice(0, Math.max(at, 0)).trim(), url: l.slice(at + 1) };
    });
  const clip = typedClip(text(f, "clip"));
  if (clip === undefined) return { error: CLIP_WHY };
  return run("PATCH", `/galaxy/persons/${path(f, "personId")}`, { name: text(f, "name"), headline: text(f, "headline"), bio: text(f, "bio") || null, links,
    // Only when it's changed here, so saving a name never clears a clip someone else has just added.
    ...(clip !== typedClip(text(f, "clipWas")) && { clip }),
  });
}
const festItem = (f: FormData) => ({
  title: text(f, "title"), kind: text(f, "kind"), when: text(f, "when"), where: text(f, "where"), about: text(f, "about"),
  team: text(f, "team") || null, prize: text(f, "prize") || null, actHostId: text(f, "actHostId") || null,
});
export async function addFestItem(_: Done, f: FormData) {
  return run("POST", `/galaxy/events/${path(f, "id")}/fest-items`, festItem(f));
}
export async function editFestItem(_: Done, f: FormData) {
  return run("PATCH", `/galaxy/fest-items/${path(f, "itemId")}`, festItem(f));
}
export async function deleteFestItem(_: Done, f: FormData) {
  return run("DELETE", `/galaxy/fest-items/${path(f, "itemId")}`, undefined);
}
export async function orderFestItems(_: Done, f: FormData) {
  const ids = list(f, "ids", isId);
  return ids ? run("PUT", `/galaxy/events/${path(f, "id")}/fest-items/order`, { ids }) : BROKEN;
}
// Acts: the whole list of host ids in order, with the one typed in (`add`) at the end; `shown`, the list the page showed.
export async function setEventActs(_: Done, f: FormData) {
  const shown = list(f, "shown", isId), hostIds = list(f, "hostIds", isId);
  if (!shown || !hostIds) return BROKEN;
  const add = text(f, "add");
  const r = await galaxy("PUT", `/galaxy/events/${path(f, "id")}/acts`, { shown, hostIds: add ? [...hostIds, add] : hostIds });
  if (!r.ok && r.error.error === "stale") refresh(); // shows the list as it is now
  if (!r.ok) return { error: r.error.message };
  refresh();
  return { ok: Date.now() };
}

// ─── Staff ───
// What Change roles showed as changing: the grants to end and the roles to add, never the whole set, so a role someone
// else gave meanwhile isn't ended. A save that stops halfway reads the page again and the panel shows only what's left.
export async function changeRoles(_: Done, f: FormData): Promise<Done> {
  const add = list(f, "add", isId), end = list(f, "end", isId);
  if (!add || !end) return BROKEN;
  if (!add.length && !end.length) return { error: "Tick or untick a role first." };
  const { error } = await saveRoles(galaxy, text(f, "userId"), add, end, text(f, "reason"));
  refresh(); // refused too: some of it may have landed, or someone else changed them first
  return error ? { error: error.message } : { ok: Date.now() };
}
// Roles are the platform owner's to make, edit and retire; the API refuses anyone else.
const role = (f: FormData) => ({ name: text(f, "name"), permissions: f.getAll("permission").map(String), reason: text(f, "reason") });
export async function saveRole(_: Done, f: FormData) {
  const b = role(f);
  if (!b.permissions.length) return { error: "Tick at least one page." };
  return f.get("id") ? run("PATCH", `/galaxy/staff/roles/${path(f, "id")}`, b) : run("POST", "/galaxy/staff/roles", b);
}
export async function retireRole(_: Done, f: FormData) {
  return run("PATCH", `/galaxy/staff/roles/${path(f, "id")}`, { retire: true, reason: text(f, "reason") });
}
export async function confirmGrant(_: Done, f: FormData) {
  return run("POST", `/galaxy/staff/grants/${path(f, "id")}/confirm`, { reason: text(f, "reason") });
}
export async function endGrant(_: Done, f: FormData) {
  return run("DELETE", `/galaxy/staff/grants/${path(f, "id")}`, { reason: text(f, "reason") });
}
// Staff onboarding (Galaxy staff plan, PR 8): one role on the papers fills each paper's {{role}}.
export async function inviteStaff(_: Done, f: FormData) {
  const roleIds = f.getAll("roleId").map(String);
  if (!roleIds.length) return { error: "Pick at least one role." };
  const role = text(f, "paperRole");
  const papers = f.getAll("documentId").map((d) => ({ documentId: String(d), fields: role ? { role } : {} }));
  if (!papers.length) return { error: "Pick at least one paper to sign." };
  return run("POST", "/galaxy/staff/invites", { to: text(f, "to"), roleIds, papers, reason: text(f, "reason") });
}
export async function withdrawInvite(_: Done, f: FormData) {
  return run("POST", `/galaxy/staff/invites/${path(f, "id")}/withdraw`, { reason: text(f, "reason") });
}

// ─── Check-in ───
// Lowers who's in on a booking, to 0 or to the number given (never up). Logged with the reason.
export async function undoCheckIn(_: Done, f: FormData) {
  const total = Number(text(f, "total") || "0");
  if (!Number.isInteger(total) || total < 0) return { error: "Enter how many stay in, 0 or more." };
  // `from`: the count this page showed; the API refuses the undo if it has moved since.
  return run("POST", `/galaxy/check-in/${path(f, "id")}/undo`, { from: Number(text(f, "from")), total, reason: text(f, "reason") });
}
