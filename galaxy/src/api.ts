import type { Me } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ACCESS, apiFetch, type Result } from "./session";

// A signed-in call to the Orbit API, from a page or a Server Action. proxy.ts has already renewed the access token.
// Signed out or suspended goes to sign-in. Every Galaxy route answers 404 to staff without its feature, as if it
// didn't exist (api/src/roles/access.ts, requireFeature).
export async function galaxy<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<Result<T>> {
  const access = (await cookies()).get(ACCESS)?.value;
  if (!access) redirect("/login");
  const h = await headers();
  const r = await apiFetch<T>(method, path, { body, access, xff: h.get("x-forwarded-for"), ua: h.get("user-agent") });
  if (!r.ok && (r.status === 401 || r.error.error === "suspended")) redirect("/login");
  return r;
}

// A page's read: what isn't there, or isn't theirs to see, is "Page not found".
export async function read<T>(path: string): Promise<Result<T>> {
  const r = await galaxy<T>("GET", path);
  if (!r.ok && r.status === 404) notFound();
  return r;
}

// /me, as the console layout and every page read it. The hq app's App Review account (Staff.demo) has no staff access
// here: the console shows it No access, and no page or nav opens anything for it. Sign-in already refuses it
// (login/actions.ts), and the API answers it 404 on every staff route; this is the layer between.
export const me = async (): Promise<Result<Me>> => {
  const r = await read<Me>("/me");
  return r.ok && r.data.staff?.demo ? { ok: true, data: { ...r.data, staff: null } } : r;
};
