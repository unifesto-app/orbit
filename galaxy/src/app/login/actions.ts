"use server";

import { type AuthStep, type MyPapers, type MyStaffInvite, inviteUnderWay } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { userAgent } from "next/server";
import { ACCESS, apiFetch, DEVICE, forget, joining, keep, keepDevice, safeNext } from "../../session";

// Signing in to Galaxy (Orbit flows: User, signing in by code): a code by WhatsApp or email, then "Is this you?" on a
// browser the account hasn't used. Only staff get in, and people onboarding. On the way to a staff invite's link
// (`joining`, a hint, not a check), Galaxy also makes or finishes the account, as the app does: a WhatsApp number, then
// About you. Anyone else is sent to the app for that.

export type Signup = { step: "phone"; token: string } | { step: "aboutYou"; token: string; name: string | null };
export type Outcome = { error?: string; retryIn?: number; confirm?: { ticket: string; name: string; since: number }; signup?: Signup };

const xff = async () => (await headers()).get("x-forwarded-for");

async function device() {
  const h = await headers();
  const { browser, os } = userAgent({ headers: h });
  const name = ["HQ", browser.name && `${browser.name}${os.name ? ` on ${os.name}` : ""}`].filter(Boolean).join(" · ");
  return { id: (await cookies()).get(DEVICE)?.value, name, client: "web" as const };
}

// `turnstile`: the page's Turnstile token, which the API checks (form.tsx).
export async function sendCode(to: string, turnstile?: string): Promise<Outcome> {
  const proof = turnstile ? { kind: "web", token: turnstile } : undefined;
  const r = await apiFetch<{ retryIn: number }>("POST", "/auth/code", { body: { to, proof }, xff: await xff() });
  return r.ok ? { retryIn: r.data.retryIn } : { error: r.error.message, retryIn: r.error.retryIn };
}

// `signup`: the phone step's token, when this code is for the mobile number being added.
export async function verifyCode(to: string, code: string, next: string, signup?: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/code/verify", { body: { to, code, device: await device(), signup }, xff: await xff() });
  return r.ok ? finish(r.data, next) : { error: r.error.message };
}

// About you: makes the account, or finishes one, with the terms accepted.
export async function aboutYou(signup: string, name: string, dob: string, next: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/signup", { body: { signup, name, dob, device: await device() }, xff: await xff() });
  return r.ok ? finish(r.data, next) : { error: r.error.message };
}

// "Yes, it's me". "Not me" never reaches the API from here: it moves the number off someone else's account onto a new
// one, which Galaxy leaves to the app.
export async function confirmMe(ticket: string, next: string): Promise<Outcome> {
  const r = await apiFetch<AuthStep>("POST", "/auth/confirm", { body: { ticket, me: true, device: await device() }, xff: await xff() });
  return r.ok ? finish(r.data, next) : { error: r.error.message };
}

async function finish(step: AuthStep, next: string): Promise<Outcome> {
  if (step.step === "confirm") return { confirm: { ticket: step.ticket, name: step.name, since: step.since } };
  if (step.step !== "signedIn") {
    if (!joining(next)) return { error: "Finish signing up in the Orbit app first, then sign in here. Invited to Orbit’s staff? Open the link in your invite email." };
    return { signup: step.step === "phone" ? { step: "phone", token: step.signup } : { step: "aboutYou", token: step.signup, name: step.name } };
  }
  // The hq app's App Review account (Staff.demo) looks like staff to that app only: its session ends here, as below.
  if (step.me.staff?.demo) {
    await apiFetch("POST", "/auth/signout", { access: step.access, xff: await xff() });
    return { error: "The demo account works in the Orbit HQ app only." };
  }
  // Their WhatsApp number signed in to an account without the email they started with: it goes onto that account, as
  // the app's "Add this email to your account?" answered yes, so an invite sent to that email is theirs. Both were
  // proven by a code just now.
  if (step.addEmail && joining(next)) await apiFetch("POST", "/me/email", { body: { token: step.addEmail.token }, access: step.access, xff: await xff() });
  if (!step.me.staff && !(await onboarding(step.access))) {
    // Not staff: the session the API just made ends at once, and nothing is kept here.
    await apiFetch("POST", "/auth/signout", { access: step.access, xff: await xff() });
    return {
      error: joining(next)
        ? "There’s no staff invite for this account. If your number is on an Orbit account with another email, sign in with that email, or ask for an invite to your number."
        : "Orbit HQ is for Orbit's staff. Sign in with your staff account.",
    };
  }
  const jar = await cookies();
  keep(jar, step);
  keepDevice(jar, step.device);
  redirect(safeNext(next));
}

// An account with no staff access still gets in to onboard (Galaxy staff plan, PR 8): a staff invite under way, or
// papers to sign.
async function onboarding(access: string) {
  const o = { access, xff: await xff() };
  const [invite, papers] = await Promise.all([apiFetch<MyStaffInvite | null>("GET", "/me/staff-invite", o), apiFetch<MyPapers>("GET", "/me/papers", o)]);
  return (invite.ok && !!invite.data && inviteUnderWay(invite.data.state)) || (papers.ok && papers.data.papers.some((p) => p.audience === "staff" && !p.signedAt));
}

export async function signOut() {
  const jar = await cookies();
  const access = jar.get(ACCESS)?.value;
  if (access) await apiFetch("POST", "/auth/signout", { access, xff: await xff() });
  forget(jar);
  redirect("/login");
}
