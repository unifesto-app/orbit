import { ADULT, ageOn, type EventCard, indiaDay } from "@orbit/contract";
import { dayWord } from "../_home/rules.ts";
import { indiaDate } from "../../(home)/slots.ts";
import { timeUp } from "../../format.ts";
import { longDay, said } from "../../words.ts";

// Sign-in's rules (docs/design/website/login/), pure so sign-in.test.ts runs them on Node: what someone came for, what
// each of the API's answers says and leads to, and what a date of birth may say while it's typed.

// ---------- What they came for ----------

export type Came = {
  kind: "event" | "host" | "claim" | "door" | "none";
  key: string; // the event's or host's slug, or the link
  title: string;
  done: string; // once they're signed in, while the page goes on
};

const DONE = { booking: "Back to your booking.", back: "Back to where you were.", account: "Opening your account." };
export const SIGN_IN = "Sign in or sign up";
export const CARRY_ON = "Sign in to carry on";

/** From `next` as safeNext lets it through. Only its shape is read: a slug or a link is checked before anything asks for
 * it (data.ts). */
export function cameFor(next: string): Came {
  const { pathname, search } = new URL(next, "http://site.invalid");
  const [, a, key = "", book, hold, more] = pathname.split("/");
  const is = (kind: Came["kind"], title: string, done: string): Came => ({ kind, key, title, done });
  if (more === undefined && key) {
    if (a === "event" && book === "book" && hold === undefined) return is("event", "Sign in to book", DONE.booking);
    if (a === "event" && book === undefined) return is("event", CARRY_ON, DONE.back); // Save, or the waitlist
    if (a === "h" && book === "book" && hold) return is("host", CARRY_ON, DONE.booking);
    // A venue's picked hour is in the address; Follow is the page's alone
    if (a === "h" && book === undefined) return search ? is("host", "Sign in to book", DONE.booking) : is("host", "Sign in to follow", DONE.back);
    if (a === "claim" && book === undefined) return is("claim", "Sign in to claim it", DONE.back);
    if (a === "door" && book === undefined) return is("door", "Sign in to pay", DONE.back);
  }
  return { kind: "none", key: "", title: SIGN_IN, done: pathname === "/account" ? DONE.account : DONE.back };
}

/** "Tonight, 9 PM, The Courtyard", "Fri 8 Jan, 8 PM, The Courtyard", and "On now, The Courtyard" once it has started. */
export function whenLine(e: Pick<EventCard, "startsAt" | "place">, now: number): string {
  const start = Date.parse(e.startsAt);
  const where = e.place?.venue || e.place?.area || "Online";
  if (start <= now) return `On now, ${where}`;
  const days = (Date.parse(indiaDate(start)) - Date.parse(indiaDate(now))) / 86_400_000;
  const word = days === 0 ? dayWord(now) : days === 1 ? "tomorrow" : indiaDay(e.startsAt);
  return `${word[0]!.toUpperCase()}${word.slice(1)}, ${timeUp(e.startsAt)}, ${where}`;
}

/** What stands beside the field. Anyone can open a host and put any picture on an event, and here one could say "send us
 * your code" in Orbit's own voice: so only a verified host's picture is shown, and the others have their words alone. */
export type Shown = { picture: string | null; poster: boolean; name: string; line: string };
export const eventShown = (e: Pick<EventCard, "title" | "wide" | "poster" | "host">, line: string): Shown => ({
  picture: e.host.verified ? (e.wide ?? e.poster) : null,
  poster: !e.wide && !!e.poster,
  name: e.title,
  line,
});

/** One event on today, for someone who came for nothing in particular: still on or to come, with a picture that may be
 * shown, and never a 21+ one, as nobody knows yet who's looking. */
export const tonightsPick = (events: readonly EventCard[], now: number) =>
  events.find((e) => {
    const start = Date.parse(e.startsAt);
    return Date.parse(e.endsAt) > now && (start <= now || indiaDate(start) === indiaDate(now)) && e.minAge !== 21 && !!eventShown(e, "").picture;
  });

/** "On tonight, 7 PM, Clay Corner Studio". */
export const onTonight = (e: Pick<EventCard, "startsAt" | "place">, now: number) => {
  const line = whenLine(e, now);
  return line.startsWith("On ") ? line : `On ${line[0]!.toLowerCase()}${line.slice(1)}`;
};

// ---------- What an answer says ----------

/** Where the question stands when an answer comes: `number` is adding a WhatsApp number to a sign-in begun by email. */
export type At = "start" | "number" | "code" | "whose" | "name" | "born" | "link" | "keep";
/** From the page's own step. A code sent to a number on its way to an account is that number's. */
export const atOf = (step: "start" | "phone" | "code" | "whose" | "name" | "born" | "link" | "keep" | "in" | "shut", signup: boolean): At =>
  step === "in" || step === "shut" ? "start" : step === "phone" || (step === "code" && signup) ? "number" : step;
/** What the actions answer with when something's in the way (actions.ts, use-send.ts). */
export type Refusal = { error: string; code?: string; until?: string | null; opensOn?: string; retryIn?: number };

/** What the step's one button does instead of sending the field: `off` is off until something changes. */
export type Act = "email" | "phone" | "again" | "reload" | "resend" | "renumber" | "restart" | "on" | "off";
export type Says = {
  bold: string;
  text?: string;
  /** "Sent to X." first */
  sent?: true;
  /** "Have an email on your account?": `email` is the button, and on a phone the question stands beside it */
  ask?: true;
  act?: Act;
  /** the other way on, as words beside the button */
  link?: "email" | "phone";
  /** the field waits, with no ring, until it's tapped */
  still?: true;
  /** seconds until the button comes back */
  wait?: number;
};

export const ASK = "Have an email on your account? Use it instead.";
export const ASK_SHORT = "Email on your account?"; // a phone's, beside the button that answers it

/** The API's sentences told apart by their words, as their codes are shared (sign-in.test.ts holds them to its source). */
export const SENTENCES = {
  tooManyCodes: "Too many codes sent. Try again tomorrow, or sign in another way.",
  tooManyTries: "Too many tries. Wait 15 minutes, then send a new code.",
  paused: "Codes by WhatsApp are paused until midnight. Use your email instead.",
  noWhatsapp: "Codes by WhatsApp aren't working right now. Use your email instead.",
  noEmail: "Codes by email aren't working right now. Use your phone number instead.",
  notOnWhatsapp: "We couldn't send a WhatsApp message to that number. Check it's on WhatsApp, or use your email instead.",
  badEmail: "We couldn't send an email to that address. Check it, or use your phone number instead.",
} as const;
const TIMED_OUT = "This question timed out.";

/** What the page says to an answer, and the way on it offers. The words are the API's own; where the drawings say one of
 * its sentences another way (owner, 2 Jan 2027), theirs are shown, and only for that exact sentence. `to`: where the code
 * went, or was to go. `resend`: it was a new code that couldn't be sent, and the last one may still work, so the field
 * stays as it was. */
export function saysOf(r: Refusal, at: At, to: "phone" | "email", resend = false): Says {
  const [first, rest] = said(r.error);
  const own: Says = { bold: first, text: rest || undefined };
  const byPhone = to === "phone" && at !== "number"; // an email is another way in only to someone who began by number
  const ask = byPhone ? ({ ask: true, act: "email" } as const) : {};
  const say = (x: Partial<Says>): Says => {
    const all = { ...own, ...x };
    if (!resend) return all;
    return { ...all, act: undefined, still: undefined, link: all.ask ? "email" : all.link };
  };
  switch (r.error) {
    case SENTENCES.tooManyCodes:
      return say({ text: "Try again tomorrow.", ...(byPhone ? ask : at === "number" ? { act: "off" } : { act: "phone" }) });
    case SENTENCES.tooManyTries:
      return say({ still: true, ...(byPhone ? ask : { act: at === "number" ? "off" : "phone" }) });
    case SENTENCES.paused:
      return say(byPhone ? { text: undefined, ...ask } : { text: "Come back after that, and sign in again.", act: "off", still: true });
    case SENTENCES.noWhatsapp:
      return say(byPhone ? { text: undefined, ...ask } : { text: "Come back later, and sign in again.", act: "off", still: true });
    case SENTENCES.noEmail:
      return say({ act: "phone" });
    case SENTENCES.notOnWhatsapp:
      return say(byPhone ? { link: "email" } : { text: "Check it’s on WhatsApp." });
    case SENTENCES.badEmail:
      return say({ link: "phone" });
  }
  // They're signed in by now, so a question is never in the way: too late for it, or the site updated under it, they go on
  if ((at === "link" || at === "keep") && (r.code === "late" || r.code === "stale"))
    return say({ bold: TIMED_OUT, text: at === "keep" ? "You’re signed in. You can still keep your account from its page." : "You’re signed in. You can add the email in the app.", act: "on" });
  switch (r.code) {
    case "wrongCode":
      return say({ sent: true });
    case "codeExpired":
      return say({ sent: true, text: "A code lasts 10 minutes.", act: "resend", still: true });
    case "unproven":
      return say({ text: "Reload the page, and try again.", act: "reload", still: true });
    case "stale": // the site was updated under this page (use-send.ts)
      return say({ act: "reload", still: true });
    case "notOpen":
      return say({ act: "off", still: true });
    case "tryLater":
      return say({ text: undefined, act: "off", wait: r.retryIn ?? 60 });
    case "offline":
    case "server":
      // "Is this you?" has two answers, and only they can say which to send again: both buttons stay as they are
      return say(at === "whose" ? {} : { act: "again" });
    case "phoneTaken":
      return say({ act: "renumber", still: true });
    case "notAllowed":
      return say({ text: "Use the name you go by.", act: "off" });
    case "taken":
      return say({ act: "restart", still: true });
    case "emailTaken":
      return say({ text: "You’re signed in with your number.", act: "on" });
  }
  // A question after signing in never holds them up: its token ran out, or it's been answered in the app meanwhile
  return say(at === "link" || at === "keep" ? { act: "on" } : {});
}

/** The question an answer leads back to, or null to stay at this one: a step that ran out can't be finished, a taken number
 * is said at the number, and a refused name at the name. `signup`: this sign-in is making an account, or finishing one. */
export function backTo(r: Refusal, at: At, signup: boolean): "start" | "phone" | "name" | null {
  if (r.code === "expired") return at === "link" || at === "keep" ? null : "start"; // signed in already, those go on
  if (r.code === "phoneTaken" && signup) return "phone";
  return r.code === "notAllowed" && signup ? "name" : null;
}

/** Where to go once signed in: what the server said, already held to this site (session.ts, safeNext). From here to here
 * would never leave. */
export const onwards = (go: string | undefined) => (go && !/^\/login\/*(\?|$)/.test(go) ? go : "/account");

/** An account that can't be signed in to, and what's said of it: only ever after its code was right. */
export type Shut = { kind: "suspended" | "closed" | "young"; title: string; bold?: string; text?: string };

export function shutOf(r: Refusal, now: number): Shut | null {
  if (r.code === "suspended") {
    const why = said(r.error)[1] || undefined; // staff's own words, as sent
    return r.until ? { kind: "suspended", title: "Account suspended", bold: `Until ${dayMonth(r.until, now)}`, text: why } : { kind: "closed", title: "Account closed", text: why };
  }
  if (r.code === "under18" && r.opensOn)
    return { kind: "young", title: "You’re under 18", text: `Orbit is for people 18 and over. This account opens on ${longDay(r.opensOn)}. Till then, a host can still add you to their event as a guest.` };
  return null;
}

/** "15 January", with the year when it isn't this one. */
const dayMonth = (at: string, now: number) => {
  const day = longDay(at);
  return day.slice(-4) === indiaDate(now).slice(0, 4) ? day.slice(0, -5) : day;
};

// ---------- The date of birth ----------

export type Born = { ok: boolean; age?: number; bold?: string; text?: string };

const CHECK = { ok: false, bold: "Check the date.", text: "It needs a real day, month and year." };

/** What a date says. The browser's own field gives the page a whole, real date or nothing; `bad` is its word that what's
 * typed isn't one, half-typed or 31 February alike. So nothing is said of it until they've `left` the field. */
export function bornSays(value: string, bad: boolean, left: boolean, now: number): Born {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return bad && left ? CHECK : { ok: false };
  if (value > indiaDate(now)) return { ok: false, bold: "That day hasn’t come yet.", text: "Check the year." };
  if (value < "1900-01-01") return left ? CHECK : { ok: false }; // "0019" on the way to 1999
  const age = ageOn(value, now);
  if (age < ADULT) return { ok: false, age, bold: `You’re ${age}, and Orbit is for people 18 and over.`, text: "A host can still add you to their event as a guest." };
  return { ok: true, age };
}

/** "12 / 04 / 1999", as the field draws it on a phone. */
export const bornShown = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split("-").reverse().join(" / ") : "dd / mm / yyyy");

// ---------- Signed in ----------

/** "On Orbit since March 2026". */
export const sinceLine = (at: string) => `On Orbit since ${new Date(at).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" })}`;

/** "Welcome, Venkata" on an account made just now, else "Welcome back, Aarav". */
export function welcome(name: string | null, since: string, now: number): string {
  const first = name?.trim().split(/\s+/)[0];
  const hello = now - Date.parse(since) < 3_600_000 ? "Welcome" : "Welcome back";
  return first ? `${hello}, ${first}` : hello;
}
