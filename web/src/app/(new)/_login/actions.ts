"use server";

import { type AuthStep, QR_BROWSERS, QR_SYSTEMS, type QrStarted, type QrWait } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { userAgent } from "next/server";
import { signedIn } from "../../../account";
import { ACCESS, apiFetch, DEVICE, forget, keep, keepDevice, REFRESH, type Result, safeNext } from "../../../session";

// The app's sign-in (app/src/app/login.tsx, User flow doc) on the site, as the Console has it (console/src/app/login):
// signing in and signing up are the same steps, and the Orbit API decides each next one (api/src/auth/routes.ts). Every
// action answers only what the page shows next; the tokens go into httpOnly cookies here and never reach the browser's
// scripts.

// What the page shows next. `go`: signed in, with any questions to ask first, then this path.
export type Next =
  | { at: "code"; to: string; signup?: string; wait: number }
  | { at: "whose"; ticket: string; name: string; since: number }
  | { at: "phone"; signup: string }
  | { at: "about"; signup: string; name: string | null };
export type Question = { at: "link"; email: string; token: string } | { at: "keep"; due: string };
// `me`: who signed in, sent only once they have. `code`, `until` and `opensOn` are the API's own, beside its message.
export type Outcome = {
  error?: string;
  code?: string;
  until?: string | null;
  opensOn?: string;
  expired?: boolean;
  retryIn?: number;
  next?: Next;
  questions?: Question[];
  go?: string;
  me?: { name: string | null; since: string };
};

const xff = async () => (await headers()).get("x-forwarded-for");

// This browser, as Sign-in and security in the app lists it: "heyorbit.in · Chrome on macOS".
async function device() {
  const h = await headers();
  const { browser, os } = userAgent({ headers: h });
  const name = ["heyorbit.in", browser.name && `${browser.name}${os.name ? ` on ${os.name}` : ""}`].filter(Boolean).join(" · ");
  return { id: (await cookies()).get(DEVICE)?.value, name, client: "web" as const };
}

// The API's no, as the page shows it. `expired`: a step token or ticket ran out, so the page starts again.
const no = ({ error: e }: Extract<Result<unknown>, { ok: false }>): Outcome => ({ error: e.message, code: e.error, until: e.until, opensOn: e.opensOn, expired: e.error === "expired", retryIn: e.retryIn });

// A code to a phone (WhatsApp) or an email. `turnstile`: the page's Turnstile token, which the API checks. A code sent
// there under 30 seconds ago still works, so "too soon" goes on to it, as the app does.
export async function sendCode(to: string, signup: string | undefined, turnstile: string | undefined): Promise<Outcome> {
  const r = await code(to, turnstile);
  if (r.ok) return { next: { at: "code", to, signup, wait: r.data.retryIn } };
  if (r.error.error === "tooSoon") return { next: { at: "code", to, signup, wait: r.error.retryIn ?? 30 } };
  return no(r);
}

// "Send a new code": the wait until the next one, or why not.
export async function resendCode(to: string, turnstile: string | undefined): Promise<Outcome> {
  const r = await code(to, turnstile);
  return r.ok ? { retryIn: r.data.retryIn } : no(r);
}

const code = async (to: string, turnstile: string | undefined) =>
  apiFetch<{ retryIn: number }>("POST", "/auth/code", { body: { to, proof: turnstile ? { kind: "web", token: turnstile } : undefined }, xff: await xff() });

export async function verifyCode(to: string, code: string, signup: string | undefined, next: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/code/verify", { body: { to, code, device: await device(), ...(signup && { signup }) }, xff: await xff() });
  return r.ok ? finish(r.data, next) : no(r);
}

// "Is this you?": yes signs in; "Not me, start fresh" goes on to About you for a new account.
export async function confirm(ticket: string, me: boolean, next: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/confirm", { body: { ticket, me, device: await device() }, xff: await xff() });
  return r.ok ? finish(r.data, next) : no(r);
}

// About you: Continue makes the account (or finishes one), with the terms accepted.
export async function signUp(signup: string, name: string, dob: string, next: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/signup", { body: { signup, name, dob, device: await device() }, xff: await xff() });
  return r.ok ? finish(r.data, next) : no(r);
}

// Signing in by scanning (WEB9, api/src/auth/qr.ts). The page gets what the code shows; `poll`, which fetches the
// sign-in, goes into a cookie its scripts can't read, so what's on the screen is never enough to take it.
// One cookie a code, so two tabs don't take each other's.
const pollOf = (scan: string) => `ob_q_${scan.slice(0, 8)}`;
const known = <T extends string>(list: readonly T[], name = ""): T | undefined => list.find((x) => name === x || name === `Mobile ${x}` || (x === "macOS" && name === "Mac OS") || (x === "Chrome OS" && name === "Chromium OS"));

export async function startQr(): Promise<{ scan: string } | null> {
  const { browser, os } = userAgent({ headers: await headers() });
  const r = await apiFetch<QrStarted>("POST", "/auth/qr", { body: { browser: known(QR_BROWSERS, browser.name), os: known(QR_SYSTEMS, os.name) }, xff: await xff() });
  if (!r.ok) return null;
  (await cookies()).set(pollOf(r.data.scan), r.data.poll, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/login", maxAge: r.data.endsIn });
  return { scan: r.data.scan };
}

// Where the scan stands, or on to signed in. `lost`: no answer this time, so ask again.
// `refused`: the account can't sign in, with the API's word why.
export async function claimQr(scan: string, next: string): Promise<Outcome & { qr?: QrWait["step"] | "lost" | "refused" }> {
  if (typeof scan !== "string") return { qr: "over" };
  const poll = (await cookies()).get(pollOf(scan))?.value;
  if (!poll) return { qr: "over" };
  const r = await apiFetch<AuthStep | QrWait>("POST", "/auth/qr/claim", { body: { poll, device: await device() }, xff: await xff() });
  if (!r.ok) return r.status === 0 || r.status >= 500 ? { qr: "lost" } : { ...no(r), qr: "refused" };
  const s = r.data;
  if (s.step === "waiting" || s.step === "scanned" || s.step === "no" || s.step === "over") return { qr: s.step };
  return finish(s, next);
}

// Where the API says to go next. Signed in keeps the tokens at once, so leaving at a question after it stays signed in.
async function finish(step: AuthStep, next: string): Promise<Outcome> {
  if (step.step === "confirm") return { next: { at: "whose", ticket: step.ticket, name: step.name, since: step.since } };
  if (step.step === "phone") return { next: { at: "phone", signup: step.signup } };
  if (step.step === "aboutYou") return { next: { at: "about", signup: step.signup, name: step.name } };
  const jar = await cookies();
  keep(jar, step);
  keepDevice(jar, step.device);
  // Asked once each, as in the app: add the email they started with (their number was already on Orbit), and Keep my
  // account when it's set to be deleted.
  const questions: Question[] = [
    ...(step.addEmail ? [{ at: "link" as const, email: step.addEmail.email, token: step.addEmail.token }] : []),
    ...(step.me.deletionDue ? [{ at: "keep" as const, due: step.me.deletionDue }] : []),
  ];
  // The page says who's in, asks what there is to ask, and goes where this says: never anywhere it was told itself.
  return { questions, go: safeNext(next), me: { name: step.me.name, since: step.me.since } };
}

// The questions after signing in post to /login, which the proxy never renews (sign-in has to work signed out). Past the
// access token's 14.5 minutes they can't run, so they say so rather than send someone still signed in back to the start.
const LATE: Outcome = { error: "This question timed out. You’re signed in.", code: "late" };
const late = async () => !(await cookies()).has(ACCESS);

// "Add this email to your account?": signed in already, by the number.
export async function addEmail(token: string): Promise<Outcome> {
  if (await late()) return LATE;
  const r = await signedIn("POST", "/me/email", { token });
  return r.ok ? {} : no(r);
}

export async function keepAccount(): Promise<Outcome> {
  if (await late()) return LATE;
  const r = await signedIn("POST", "/me/deletion/keep");
  return r.ok ? {} : no(r);
}

// Whether this browser holds a sign-in, for the header's link (me-link.tsx). Only what it says: /account still checks.
export async function isIn() {
  return !!(await cookies()).get(REFRESH)?.value; // not has(): one the proxy just ended reads as empty
}

// The page then loads the homepage afresh (account/controls.tsx).
export async function signOut() {
  const jar = await cookies();
  const access = jar.get(ACCESS)?.value;
  if (access) await apiFetch("POST", "/auth/signout", { access, xff: await xff() });
  forget(jar);
}
