import { CLIENT_HEADER } from "@orbit/contract";
import type { NextRequest } from "next/server";
import { ACCESS, API_URL } from "./session.ts";

// A file from the API (a signed PDF), passed through as the API sends it: an attachment that's never cached. Galaxy's
// own API helper reads JSON only, so a file comes through a route handler that calls this. proxy.ts has already renewed
// the access token; signed out goes to sign-in.
export async function passFile(req: NextRequest, path: string) {
  const { cookies } = await import("next/headers"); // here, not at the top, so file.test.ts loads this file outside Next
  return relay(req, path, (await cookies()).get(ACCESS)?.value);
}

// The fetch and what goes back, given the access token.
export async function relay(req: Request, path: string, access: string | undefined) {
  if (!access) return Response.redirect(new URL("/login", req.url), 303);
  const xff = req.headers.get("x-forwarded-for");
  const res = await fetch(API_URL + path, {
    headers: { authorization: `Bearer ${access}`, [CLIENT_HEADER]: "galaxy", ...(xff ? { "x-forwarded-for": xff } : {}) },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (res?.status === 401) return Response.redirect(new URL("/login", req.url), 303);
  if (!res?.ok || !res.body) return new Response(res ? "There's nothing here." : "Can't reach the API. Try again.", { status: res ? 404 : 502 });
  const keep = ["content-type", "content-disposition", "content-length"].flatMap((h) => {
    const v = res.headers.get(h);
    return v ? [[h, v] as [string, string]] : [];
  });
  return new Response(res.body, { headers: [...keep, ["cache-control", "private, no-store"], ["x-content-type-options", "nosniff"]] });
}
