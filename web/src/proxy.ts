import { type NextRequest, NextResponse } from "next/server";
import { appLinkFor } from "./app/site";
import { ACCESS, apiFetch, forget, keep, REFRESH, type Tokens } from "./session";

// The Console's (console/src/proxy.ts), for the pages behind sign-in, /account and booking an event
// (/event/<slug>/book, its Server Actions too), and for an event or host page's Server Actions (Save, Follow), never
// those pages themselves. Tokens are renewed here, because only a proxy or a Server Action can
// set cookies: a page that renewed the refresh token couldn't keep the new one. Every other request skips this, so the
// site's pages stay prerendered and cached at Cloudflare.
export async function proxy(req: NextRequest) {
  // heyorbit.in/app: a phone to the app or its store (site.ts), anything else to the page. Never cached anywhere, as the
  // answer depends on the phone; the page's own response must not be cached by Cloudflare either (it isn't: no HTML is).
  if (req.nextUrl.pathname === "/app") {
    const to = appLinkFor(req.headers.get("user-agent"));
    const res = to ? new NextResponse(null, { status: 307, headers: { location: to } }) : NextResponse.next();
    res.headers.set("cache-control", "private, no-store");
    res.headers.set("vary", "user-agent");
    return res;
  }

  if (req.cookies.get(ACCESS)?.value) return NextResponse.next();

  const refresh = req.cookies.get(REFRESH)?.value;
  const r = refresh ? await apiFetch<Tokens>("POST", "/auth/refresh", { body: { refresh }, xff: req.headers.get("x-forwarded-for") }) : null;
  if (!r?.ok) {
    // A Server Action that can't be renewed runs without a token rather than being sent to /login, where its page's
    // actions aren't (console/src/proxy.ts says why). `signedIn` (src/account.ts) still sends signed-in work to sign-in.
    if (req.method === "POST" && req.headers.has("next-action")) {
      const res = NextResponse.next();
      if (r && r.status !== 0 && r.status < 500) forget(res.cookies);
      return res;
    }
    const login = new URL("/login", req.url);
    login.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
    const res = NextResponse.redirect(login);
    // Only the API saying so ends the sign-in; no answer keeps the token to try again.
    if (r && r.status !== 0 && r.status < 500) forget(res.cookies);
    return res;
  }

  // Renewed: the browser keeps the new tokens on a redirect to the same address (307 keeps a Server Action's POST), and
  // the page renders on the request that brings them back. Rendering with them here would use the new access token
  // before the browser had the refresh token that goes with it, and a lost answer would then make the old token look
  // stolen and end every session the person has, the app's too (api/src/auth/sessions.ts).
  const res = NextResponse.redirect(req.nextUrl, 307);
  keep(res.cookies, r.data);
  return res;
}

export const config = {
  matcher: [
    "/app",
    "/account",
    "/account/:path*",
    "/event/:slug/book",
    // Only a Server Action carries next-action (Save, Follow); a signed-out one runs without a token (above) and the
    // button says to sign in.
    { source: "/event/:slug", has: [{ type: "header", key: "next-action" }] },
    { source: "/h/:slug", has: [{ type: "header", key: "next-action" }] },
  ],
};
