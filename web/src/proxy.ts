import { type NextRequest, NextResponse } from "next/server";
import { API_URL } from "./app/api";
import { appLinkFor } from "./app/site";
import { domainMove, isOurs, slugOf } from "./domain";
import { ACCESS, apiFetch, forget, keep, REFRESH, type Tokens } from "./session";

// The Console's (console/src/proxy.ts), for the pages behind sign-in, /account, booking an event
// (/event/<slug>/book) and a venue's slot (/h/<slug>/book/<claim>), and the Door's QR (/door/<link>), their Server Actions too, for an event or host page's Server Actions (Save, Follow, holding a slot) and a claim link's (Claim my ticket), and for those of Home,
// Explore and every other page (who's looking, for the navbar and what's 21+: _shell/me.ts), never
// those pages themselves. Tokens are renewed here, because only a proxy or a Server Action can
// set cookies: a page that renewed the refresh token couldn't keep the new one. Every other request skips this, so the
// site's pages stay prerendered and cached at Cloudflare.
export async function proxy(req: NextRequest) {
  // A host's own domain (WEB28): their page, or on to heyorbit.in. Before anything that reads or sets a cookie.
  const name = req.headers.get("host") ?? "";
  if (!name) return NextResponse.next();
  if (!isOurs(name)) {
    const { pathname, search } = req.nextUrl;
    const to = domainMove(name, await slugOf(name, API_URL), pathname, search);
    return to ? new NextResponse(null, { status: 307, headers: { location: to, "cache-control": "no-store" } }) : NextResponse.next();
  }

  // heyorbit.in/app: a phone to the app or its store (site.ts), anything else to the page. Never cached anywhere, as the
  // answer depends on the phone; the page's own response must not be cached by Cloudflare either (it isn't: no HTML is).
  if (req.nextUrl.pathname === "/app") {
    const to = appLinkFor(req.headers.get("user-agent"));
    const res = to ? new NextResponse(null, { status: 307, headers: { location: to } }) : NextResponse.next();
    res.headers.set("cache-control", "private, no-store");
    return res;
  }

  if (req.cookies.get(ACCESS)?.value) return NextResponse.next();

  const refresh = req.cookies.get(REFRESH)?.value;
  const r = refresh ? await apiFetch<Tokens>("POST", "/auth/refresh", { body: { refresh }, xff: req.headers.get("x-forwarded-for") }) : null;
  if (!r?.ok) {
    // The Door's QR (EVENT15) is read signed out too: its page and its actions run without a token, never sent to /login.
    // One the API didn't answer for keeps its refresh token, so the page can tell (src/account.ts tell).
    const door = req.nextUrl.pathname.startsWith("/door/");
    // A Server Action that can't be renewed runs without a token rather than being sent to /login, where its page's
    // actions aren't (console/src/proxy.ts says why). `signedIn` (src/account.ts) still sends signed-in work to sign-in.
    if (door || (req.method === "POST" && req.headers.has("next-action"))) {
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
    // Every address on a host's own domain: any name but Orbit's (domain.ts, OURS)
    { source: "/:path*", missing: [{ type: "host", value: "(?:(?:www\\.)?heyorbit\\.in|localhost|.*\\.local(?:host)?|orbit-web|\\d+\\.\\d+\\.\\d+\\.\\d+)" }] },
    "/app",
    "/account",
    "/account/:path*",
    "/event/:slug/book",
    "/h/:slug/book/:claim",
    "/door/:link", // signed in or not: renewed when it can be, never sent to sign in (above)
    // Only a Server Action carries next-action (Save, Follow); a signed-out one runs without a token (above) and the
    // button says to sign in.
    { source: "/event/:slug", has: [{ type: "header", key: "next-action" }] },
    // Every other page asks only who's signed in (the navbar, and what someone under 21 isn't shown: who.tsx).
    { source: "/", has: [{ type: "header", key: "next-action" }] },
    { source: "/explore", has: [{ type: "header", key: "next-action" }] },
    { source: "/p/:id", has: [{ type: "header", key: "next-action" }] },
    { source: "/h/:slug", has: [{ type: "header", key: "next-action" }] },
    { source: "/claim/:link", has: [{ type: "header", key: "next-action" }] },
    { source: "/for-hosts", has: [{ type: "header", key: "next-action" }] },
    { source: "/careers", has: [{ type: "header", key: "next-action" }] },
    { source: "/careers/:slug", has: [{ type: "header", key: "next-action" }] },
    { source: "/delete-account", has: [{ type: "header", key: "next-action" }] },
    { source: "/terms", has: [{ type: "header", key: "next-action" }] },
    { source: "/privacy", has: [{ type: "header", key: "next-action" }] },
  ],
};
