// Console Account's words (WEB23, plan F42 B46; docs/context/web23-console-inbox-account.md, boards Account.dc.html,
// AccountDelete.dc.html): worked out here so they can be tested without a browser. The page reads; these only shape.
import { FreshCheck, type Security, type Team } from "@orbit/contract";
import { count } from "./home.ts";
import { seatOf } from "./nav.ts";

// "+91 98765 43210", as the site and the app write an Indian number; anything else as stored.
export const showPhone = (e164: string) => (/^\+91\d{10}$/.test(e164) ? `+91 ${e164.slice(3, 8)} ${e164.slice(8)}` : e164);

// ---------- Ways in: only what the account has ----------
export function waysOf(s: Security) {
  const rows: { label: string; value: string }[] = [];
  if (s.phone) rows.push({ label: "Phone", value: showPhone(s.phone) });
  if (s.email) rows.push({ label: "Email", value: s.email });
  // ponytail: Google or Apple with no email on it reads "Added"; the plan names only its email.
  if (s.google) rows.push({ label: "Google", value: s.google.email ?? "Added" });
  if (s.apple) rows.push({ label: "Apple", value: s.apple.email ?? "Added" });
  if (s.passkeys.length) rows.push({ label: "Passkeys", value: count(s.passkeys.length) });
  return rows;
}

// ---------- Your hosts ----------
// A seat on the host itself (Admin, Desk) can leave unless it's the owner's; a seat on an event has no leave route.
export const canLeave = (t: Team) => !t.owner && (t.admin || t.desk);
const ROLE = { admin: "Admin", desk: "Desk", lead: "Event lead", crew: "Crew" } as const;
export const hostRows = (teams: readonly Team[]) =>
  teams.map((t) => ({
    hostId: t.hostId,
    name: t.name,
    letter: [...t.name.trim()][0]?.toUpperCase() ?? "",
    role: t.owner ? "Owner · Admin" : ROLE[seatOf(t)],
    canLeave: canLeave(t),
  }));
// The lines under the list.
export const hostNotes = (teams: readonly Team[]) =>
  [
    teams.some((t) => t.owner) ? "The owner can't leave. Hand the host to another Admin first, in the Console's Team." : "",
    teams.some((t) => seatOf(t) === "lead" || seatOf(t) === "crew") ? "An Admin takes you off an event." : "",
  ].filter(Boolean);
export const leftLine = (name: string) => `You left ${name}. Its Admins have been told.`;

// ---------- Delete your account? (GET /me/deletion) ----------
export type Blocker = { kind: "ownsHost"; hostId: string; name: string } | { kind: "onlyStaffHolder" };
export type Deletion = { deleted: string[]; scrubbed: string[]; kept: string[]; blockers: Blocker[]; dueAt: string | null };

export function blockerOf(b: Blocker) {
  return b.kind === "ownsHost"
    ? { text: `Archive ${b.name}, or hand it to another Admin`, links: [{ href: `/${b.hostId}/page-settings`, text: "Archive it on its Host page" }, { href: `/${b.hostId}/team`, text: "Hand it over in Team" }] }
    : { text: "Give Staff to someone else first", links: [] };
}
// Confirm it's you is off while anything is in the way.
export const blocked = (d: Pick<Deletion, "blockers">) => d.blockers.length > 0;

const DAY = 24 * 3600 * 1000;
export const GRACE_DAYS = 30; // api/src/auth/deletion.ts
// "22 January 2027", in India.
export const longDay = (at: string | number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
// The day a deletion asked for now runs.
export const deletesOn = (now: number) => longDay(now + GRACE_DAYS * DAY);
export const goneLine = (day: string) => `Every device signs out now, and the account goes from every Orbit app on ${day}. Sign in before then to keep it.`;
export const dueLine = (dueAt: string) => `Set to be deleted on ${longDay(dueAt)}.`;

// ---------- The steps after Confirm it's you (written apart: auth) ----------
// The code goes to the account's own phone on WhatsApp, else its email. Held (signed in with the number on a new phone
// this week): only a way in from before lifts it (api heldUntil), so only the email; with none there's no way on here.
export type Via = "phone" | "email";
export type Ways = { phone: string | null; email: string | null };
export const codeVia = (w: Ways, held = false): Via | null => (held ? (w.email ? "email" : null) : w.phone ? "phone" : w.email ? "email" : null);
export const sentTo = (via: Via, w: Ways) => (via === "phone" ? `On WhatsApp to ${showPhone(w.phone ?? "")}` : `Emailed to ${w.email ?? ""}`);

// The step after Confirm it's you: a sign-in under 10 minutes old is fresh already, so the code is skipped, never the
// question, which always comes last. Held, the API refuses the delete however fresh the sign-in is, until a way in from
// before confirms: so the code to the email first. `null`: no way to send a code.
export type Step = { at: "list" } | { at: "code"; via: Via } | { at: "ask" };
export const afterConfirm = (fresh: boolean, w: Ways, held = false): Step | null => {
  if (fresh && !held) return { at: "ask" };
  const via = codeVia(w, held);
  return via ? { at: "code", via } : null;
};
// No way to send a code here: held with no email (the other ways in are the app's), or no number or email at all.
export const noCodeLine = (held: boolean) =>
  held
    ? "You signed in with your number on a new phone. To delete your account this week, confirm it's you in the Orbit app."
    : "This account has no number or email for a code. Delete it from the Orbit app, under Account.";
// A refused delete: the 10 minutes ran out (back to the code, to the email when held), held (the code to the email), or
// anything else (the page reads again and shows what changed: blocked, already pending). `emailed`: an email code was
// confirmed already on this try, so held again means the email can't lift it (added after the hold): no loop.
export const afterRefused = (error: string | undefined, w: Ways, held = false, emailed = false): Step | "reload" | null => {
  if (error === "needsFresh") return afterConfirm(false, w, held);
  if (error === "held") {
    if (emailed) return null;
    const via = codeVia(w, true);
    return via ? { at: "code", via } : null;
  }
  return "reload";
};
// The actions' input checks (account/actions.ts): where a code goes, and the code sent back. Only the account's own
// number or email; the page never names an address.
export const isVia = (v: unknown): v is Via => v === "phone" || v === "email";
export const freshBody = (v: unknown, code: unknown) => {
  if (!isVia(v)) return null;
  const b = FreshCheck.safeParse({ via: v, code });
  return b.success ? b.data : null;
};

// Shown once on sign-in after a delete (the page keeps the day in sessionStorage, login/form.tsx).
export const DELETED_KEY = "orbit.deletedOn";
export const deletedLine = (day: string) => `Your account is set to be deleted on ${day}. Sign in before then to keep it.`;
