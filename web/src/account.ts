import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS, apiFetch, type Result } from "./session";

// A signed-in call to the Orbit API, from the account page or a Server Action (the Console's src/api.ts). proxy.ts has
// already renewed the access token. Signed out or suspended goes to sign-in.
export async function signedIn<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result<T>> {
  const access = (await cookies()).get(ACCESS)?.value;
  if (!access) redirect("/login");
  const r = await apiFetch<T>(method, path, { body, access, xff: (await headers()).get("x-forwarded-for") });
  if (!r.ok && (r.status === 401 || r.error.error === "suspended")) redirect("/login");
  return r;
}
