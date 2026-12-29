import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS, apiFetch, OFFLINE, REFRESH, type Result } from "./session";

// A call to the Orbit API as whoever is signed in, from the account page or a Server Action (the Console's src/api.ts).
// proxy.ts has already renewed the access token. Null without one.
export async function ask<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<Result<T> | null> {
  const access = (await cookies()).get(ACCESS)?.value;
  if (!access) return null;
  return apiFetch<T>(method, path, { body, access, xff: (await headers()).get("x-forwarded-for") });
}

// The API no longer takes this session: ended (signed out elsewhere, or the account deleted) or suspended.
export const isOut = (r: Result<unknown>) => !r.ok && (r.status === 401 || r.error.error === "suspended");

// The same, telling signed out from not reached. proxy.ts lets an action through with no access token both when the API
// refused to renew it (the refresh token is forgotten, and reads as empty here) and when the API gave no answer (it's
// kept): only the first is signed out.
export async function tell<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<Result<T> | "out"> {
  const r = await ask<T>(method, path, body);
  if (r) return isOut(r) ? "out" : r;
  return (await cookies()).get(REFRESH)?.value ? { ok: false, status: 0, error: OFFLINE } : "out";
}

// For Server Actions: signed out goes to sign-in. The page itself leaves another way (account/page.tsx).
export async function signedIn<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T>> {
  const r = await ask<T>(method, path, body);
  if (!r || isOut(r)) redirect("/login");
  return r;
}
