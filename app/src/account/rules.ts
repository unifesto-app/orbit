// What the Account screens work out from the account's data. Pure, so it runs on Node in rules.test.ts; the screens in
// src/app/account only draw what this returns. Rules: the User, Booking and Money flow docs (defaults accepted 15 Nov
// 2026).
import { layoutOf } from '../window.ts';

export type Way = 'phone' | 'email' | 'google' | 'apple' | 'passkey';

const DAY = 86_400_000;
const india = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const indiaYear = new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' });

// "20 Nov", in India time.
export const day = (at: string | number) => india.format(new Date(at));
// "2025", in India time.
export const year = (at: string | number) => indiaYear.format(new Date(at));

// "+91 98••• ••210": enough to recognise your own number, not enough to read someone else's.
export function maskPhone(e164: string) {
  const local = e164.replace(/^\+91/, '');
  return `+91 ${local.slice(0, 2)}••• ••${local.slice(-3)}`;
}

// "k•••@example.com".
export function maskEmail(email: string) {
  const at = email.indexOf('@');
  return at < 1 ? email : `${email[0]}•••${email.slice(at)}`;
}

// Sign-in and security: the phone can be changed but never removed, and nothing removes the last way in. Passkeys are
// ways in too (User flow, Managing sign-in methods).
export const canRemove = (way: Way, ways: readonly Way[]) => way !== 'phone' && ways.length > 1;

// The day a deletion asked for now runs: 30 days later.
export const deletesOn = (now: number) => day(now + 30 * DAY);

// "OM7Q 2M9X": the 8-character code in two halves, easier to read out at the gate.
export const spacedCode = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;

// A Google Calendar link for an event: it opens in the browser or the Calendar app, with no permission to ask and no
// native module (expo-calendar would need a rebuild).
// It runs to the event's end, or 2 hours when there's none after its start.
export function calendarLink({ title, startsAt, endsAt, place }: { title: string; startsAt: string; endsAt?: string; place: string }) {
  const start = Date.parse(startsAt);
  const ends = Date.parse(endsAt ?? '');
  const end = ends > start ? ends : start + 2 * 3_600_000;
  const stamp = (t: number) => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const q = (s: string) => encodeURIComponent(s);
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${q(title)}&dates=${stamp(start)}/${stamp(end)}&location=${q(place)}`;
}

// Uber's link to a ride from where you are to the venue: its app, or its site without it. The venue's point goes along
// when the event has one, else Uber looks the address up.
export function cabLink({ name, address, lat, lng }: { name: string; address: string; lat?: number | null; lng?: number | null }) {
  const to = {
    action: 'setPickup',
    pickup: 'my_location',
    'dropoff[nickname]': name,
    'dropoff[formatted_address]': [name, address].filter(Boolean).join(', '),
    ...(typeof lat === 'number' && typeof lng === 'number' && { 'dropoff[latitude]': lat, 'dropoff[longitude]': lng }),
  };
  return `https://m.uber.com/ul/?${Object.entries(to).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`;
}

// What Edit profile's Save sends to PATCH /me: only what changed, the name trimmed. Null when nothing changed or the
// name is empty, which the API refuses (a name can't be cleared; gender can, with null).
export function profileChanges(was: { name: string | null; gender: string | null }, form: { name: string; gender: string | null }) {
  const name = form.name.trim();
  if (!name) return null;
  const changes = { ...(name !== was.name && { name }), ...(form.gender !== was.gender && { gender: form.gender }) };
  return Object.keys(changes).length ? changes : null;
}

// Changing your number or email (User flow; api/src/auth/security.ts): what comes first, from GET /me/security.
// - 'new': this phone confirmed it's you in the last 10 minutes and no hold stands, so straight to the new one.
// - 'prove': a code to one of your own first. In the 7 days after "Is this you?" an email change needs your email's,
//   which lifts the hold only if that email was on the account before then; the phone is never held.
// - 'wait': the hold stands even after your email's code (an email added since), until `until`.
// `provedByEmail` is whether this screen just had your email's code.
export type Security = { phone: string | null; email: string | null; fresh: boolean; heldUntil: string | null };
export function changeStart(way: 'phone' | 'email', s: Security, provedByEmail: boolean) {
  // Only changing an email that's there is held; adding one never is (the API's hold covers Google, Apple and passkeys
  // too, so it can stand on an account with no email).
  const held = way === 'email' && s.email ? s.heldUntil : null;
  if (held && provedByEmail) return { next: 'wait' as const, until: held };
  if (s.fresh && !held) return { next: 'new' as const };
  const via = s.email && (held || !s.phone) ? ('email' as const) : s.phone ? ('phone' as const) : null;
  return via && { next: 'prove' as const, via, to: via === 'email' ? s.email! : s.phone! };
}

// Account on a tablet: the menu's width, and the page beside it (src/account/page.tsx).
// Narrower on the smallest tablets, so the page is never tighter than a small phone's.
export const menuWidth = (width: number) => (layoutOf(width).layout === 'landscape' ? 340 : width < 700 ? 240 : 300);
/** How wide an Account page's content is, its margins left out, in a window `width` wide. */
export function columnWidth(width: number) {
  const { layout } = layoutOf(width);
  return layout === 'phone' ? width - 40 : Math.min(width - menuWidth(width), 640) - 64;
}
/** How many folders fit across it: two on a phone. */
export const foldersAcross = (column: number) => Math.max(2, Math.floor((column + 8) / 179));
/** How many of Interests' tiles sit side by side in a window `width` wide: two on a phone, as many as fit on a tablet. */
export const tilesAcross = (width: number) => (layoutOf(width).layout === 'phone' ? 2 : Math.max(2, Math.floor((columnWidth(width) + 8) / 128)));
/** How many of Account's screens are at the top of the stack, given its routes' names: what Back closes from a tablet's
 * menu. */
export const accountDepth = (names: readonly string[]) => names.length - 1 - names.findLastIndex((n) => !n.startsWith('account/'));
