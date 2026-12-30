import type { HostShows, Me } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { ACCESS, apiFetch, type Result } from "./session";

// A signed-in call to the Orbit API, from a page or a Server Action. proxy.ts has already renewed the access token.
// Signed out or suspended goes to sign-in. A FormData body goes as multipart (session.ts apiFetch), for uploads.
export async function call<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<Result<T>> {
  const access = (await cookies()).get(ACCESS)?.value;
  if (!access) redirect("/login");
  const r = await apiFetch<T>(method, path, { body, access, xff: (await headers()).get("x-forwarded-for") });
  if (!r.ok && (r.status === 401 || r.error.error === "suspended")) redirect("/login");
  return r;
}

// A page's read: what isn't there, or isn't theirs to see, is "Page not found".
export async function read<T>(path: string): Promise<Result<T>> {
  const r = await call<T>("GET", path);
  if (!r.ok && r.status === 404) notFound();
  return r;
}

// Once a request: the shell, a host's layout and its page all read it.
export const me = cache(() => read<Me>("/me"));

// The shows a host is on (EVENT25), for its Admins: the nav and Events both read it. Not `read`: an API without the route
// answers 404, which is no shows, never Page not found.
export const showsOf = cache(async (host: string): Promise<Result<HostShows>> => {
  const r = await call<HostShows>("GET", `/hosts/${encodeURIComponent(host)}/shows`);
  return !r.ok && r.status === 404 ? { ok: true, data: { upcoming: [], past: [] } } : r;
});
