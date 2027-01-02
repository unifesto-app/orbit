// How sign-in, the account page and others say numbers, places and days, as the app does (app/src/signin.ts, account/rules.ts).

// "+91 98765 43210"
export const showPhone = (e164: string) => `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;
// Where a code went.
export const sentTo = (to: string) => (to.startsWith("+") ? `On WhatsApp to ${showPhone(to)}` : `Emailed to ${to}`);
// "6 January 2027", in India.
export const longDay = (at: string | number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
// Where "Confirm it's you" sends a code before Delete, from the API's refusal: the number (the email without one). Held
// for a week after signing in with the number on a new phone: the email, once; a way in from before then lifts the hold
// (api/src/auth/security.ts heldUntil), one added since doesn't, and the API says so. Null: nowhere left to send one.
// `tried`: where the last code went.
export function codeTo(refusal: string | undefined, tried: string | undefined, phone: string | null, email: string | null) {
  if (refusal === "needsFresh") return phone ?? email;
  if (refusal === "held" && tried !== email) return email;
  return null;
}
// The day an account just deleted goes, kept for this tab's sign-in page: in the address, anyone could link a scare.
export const DELETED = "orbit.deleted";
// Where someone was sent to sign in from while their payment was being confirmed, kept the same way and for the same
// reason: sign-in then says it's about their ticket. For half an hour, as it's settled by then.
export const PAYING = "orbit.paying";
export const payingNote = (path: string, now: number) => `${now} ${path}`;
export function payingAt(note: string | null, now: number) {
  const [, at, path] = /^(\d+) (\/.*)$/.exec(note ?? "") ?? [];
  return path && now - Number(at) < 30 * 60_000 ? path : null;
}
// The day a deletion asked for now runs: 30 days on (api/src/auth/deletion.ts, GRACE_DAYS).
export const deletesOn = () => longDay(Date.now() + 30 * 24 * 3600 * 1000);
// The API's fixed lines (the delete lists; its messages from W40) send straight apostrophes; the web shows curly ones (owner, plan
// F53 question 1). Only for Orbit's own words: never a host's or a person's name.
export const curly = (s: string) => s.replace(/'/g, "’");
// An error said in two lines (W40): the first sentence bold, the rest quiet under it. Cuts only at a full stop, question
// or exclamation mark followed by a space, so "(+91)", an address or a closing "15 January 2027." never cut a line.
export function twoLines(message: string): [string, string] {
  const m = /^([\s\S]*?[.?!])\s+(\S[\s\S]*)$/.exec(message);
  return m ? [m[1], m[2]] : [message, ""];
}
// What Alert draws: twoLines over the curled message, except a suspended or closed account's reason (api/src/http.ts
// suspended()), which is staff-typed text from HQ: it goes in the quiet line exactly as sent, never curled or cut.
export function said(message: string): [string, string] {
  const m = /^(Your account is (?:suspended until [^:]+|closed)): ([\s\S]+)$/.exec(message);
  return m ? [m[1] + ".", m[2]] : twoLines(curly(message));
}
