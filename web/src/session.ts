// Signing in on heyorbit.in (owner, 6 Dec 2026: "add login/signup to heyorbit.in website", landing on an account page).
// The Console's sign-in (console/src/session.ts), with the site's own cookies: the Orbit API's tokens in httpOnly
// cookies, set and read only by this Next server, so no script in the browser ever holds one. Shared by proxy.ts, the
// account page (src/account.ts) and the sign-in page's Server Actions. Nothing here imports next/headers, so proxy.ts
// can use it.
// ponytail: the third copy of this file (Galaxy's, the Console's); one shared package when they next change together.
import { type ApiError, CLIENT_HEADER } from "@orbit/contract";
import { API_URL } from "./app/api.ts";

export const ACCESS = "ob_a";
export const REFRESH = "ob_r";
export const DEVICE = "ob_d"; // the API's device id: a browser it knows skips "Is this you?"

// Signed out after 30 days unused, as on the Console: each renewal starts the 30 days again.
export const IDLE_DAYS = 30;

export type Tokens = { access: string; refresh: string; expiresIn: number };
export type Result<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

// What a browser sends a Server Action is anyone's to make up: an id goes into an API path only as a UUID.
export const isId = (x: unknown): x is string => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);

export const OFFLINE: ApiError = { error: "offline", message: "Can't reach Orbit right now. Try again in a minute." };
const BROKEN: ApiError = { error: "server", message: "Something went wrong on our side. Try again in a minute." };

export async function apiFetch<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  o: { body?: unknown; access?: string; xff?: string | null } = {},
): Promise<Result<T>> {
  try {
    const res = await fetch(API_URL + path, {
      method,
      headers: {
        ...(o.body === undefined ? {} : { "content-type": "application/json" }),
        ...(o.access ? { authorization: `Bearer ${o.access}` } : {}),
        [CLIENT_HEADER]: "web", // people on the site count as the web in Analytics (contract's readClient)
        // The API's rate limits read the visitor's address (api/src/http.ts, clientIp), never the site's.
        ...(o.xff ? { "x-forwarded-for": o.xff } : {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000), // past the API's own proof and WhatsApp waits (app/call.ts)
    });
    const data: unknown = res.status === 204 ? null : await res.json().catch(() => undefined);
    if (res.ok && data !== undefined) return { ok: true, data: data as T };
    const e = data as Partial<ApiError> | undefined;
    const error = typeof e?.error === "string" && typeof e.message === "string" ? (e as ApiError) : BROKEN;
    return { ok: false, status: res.ok ? 500 : res.status, error };
  } catch {
    return { ok: false, status: 0, error: OFFLINE };
  }
}

type Jar = {
  set(name: string, value: string, o: { httpOnly: boolean; secure: boolean; sameSite: "lax"; path: string; maxAge: number }): unknown;
  delete(name: string): unknown;
};
const cookie = (maxAge: number) => ({ httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge });

// The access cookie goes 30 seconds before the token does, so a page never renders with one about to be refused:
// proxy.ts renews whenever it's missing.
export function keep(jar: Jar, t: Tokens) {
  jar.set(ACCESS, t.access, cookie(t.expiresIn - 30));
  jar.set(REFRESH, t.refresh, cookie(IDLE_DAYS * 24 * 3600));
}
export const keepDevice = (jar: Jar, id: string) => jar.set(DEVICE, id, cookie(365 * 24 * 3600));
export function forget(jar: Jar) {
  jar.delete(ACCESS);
  jar.delete(REFRESH);
}

// Where to go after signing in: a path on this site only, the account page unless one was given. Parsed as the browser
// will parse it, since a URL parser drops tabs and newlines ("/\t/evil.example" is another site). Dot segments fold
// away too, so "/.//evil.example" parses on this site but its path is "//evil.example", another site again: a path
// starting "//" is refused.
export function safeNext(next: unknown) {
  if (typeof next !== "string") return "/account";
  try {
    const u = new URL(next, "http://site.invalid");
    return u.origin === "http://site.invalid" && !u.pathname.startsWith("//") ? u.pathname + u.search : "/account";
  } catch {
    return "/account";
  }
}
