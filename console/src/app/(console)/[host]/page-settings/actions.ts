"use server";

import { revalidatePath } from "next/cache";
import { AskVerify, SetDomain, VERIFY_GONE } from "@orbit/contract";
import { call } from "../../../../api";
import { isUuid } from "../../../../home";
import { ACTIONS, BUSY, pageEdit, pictureProblem } from "../../../../hostpage";

// The Host page's writes (WEB22). Public endpoints: every id is checked as a UUID and every input against the contract's
// own schema before the API is called. Each done write re-reads the page (revalidatePath).

export type Said = { ok: true } | { ok: false; message: string; error?: string };
const FAIL = "Couldn't save. Try again.";
const again = (host: string) => revalidatePath(`/${host}/page-settings`);

// Only the changed fields, and only this page's eight (pageEdit: those keys, then EditHost). `error`: the API's code, so a taken link shows under Link.
export async function saveHost(host: unknown, changes: unknown): Promise<Said> {
  const b = pageEdit(changes);
  if (!isUuid(host) || !b) return { ok: false, message: FAIL };
  const r = await call("PATCH", `/hosts/${host}`, b);
  if (!r.ok) return { ok: false, message: r.error.message, error: r.error.error };
  again(host);
  return { ok: true };
}

// A logo or banner, sent on at once as multipart (field `image`). The API checks the bytes and the shape.
export async function uploadPicture(host: unknown, which: unknown, form: unknown): Promise<Said> {
  const file = form instanceof FormData ? form.get("image") : null;
  if (!isUuid(host) || (which !== "logo" && which !== "banner") || !(file instanceof File)) return { ok: false, message: "Couldn't upload. Try again." };
  const problem = pictureProblem(file.size, file.type);
  if (problem) return { ok: false, message: problem };
  const body = new FormData();
  body.set("image", file);
  const r = await call("PUT", `/hosts/${host}/${which}`, body);
  if (!r.ok) return { ok: false, message: r.error.message };
  again(host);
  return { ok: true };
}

// Pause, resume, archive or restore: the owner's. Busy (something still in the way) reads again, so Not yet shows.
export async function moveHost(host: unknown, action: unknown): Promise<Said> {
  if (!isUuid(host) || !ACTIONS.includes(action as never)) return { ok: false, message: "Couldn't do that. Try again." };
  const r = await call("POST", `/hosts/${host}/${action as string}`, {});
  if (r.ok || r.status === 409) again(host);
  if (r.ok) return { ok: true };
  return { ok: false, message: r.error.error === "busy" ? BUSY : r.error.message };
}

// Asking Orbit to verify the host, or taking the ask back (EVENT23). Refused because it stands otherwise now (409, or an
// ask no longer open, 404), the page reads again: `moved`.
export type Asked = Said & { moved?: boolean };
export async function askVerify(host: unknown, link: unknown): Promise<Asked> {
  if (!isUuid(host)) return { ok: false, message: FAIL };
  const b = AskVerify.safeParse({ link });
  if (!b.success) return { ok: false, message: FAIL };
  return asked(host, await call("POST", `/hosts/${host}/verification`, b.data));
}
export async function withdrawVerify(host: unknown): Promise<Asked> {
  if (!isUuid(host)) return { ok: false, message: FAIL };
  const r = await call("DELETE", `/hosts/${host}/verification`);
  const said = asked(host, r);
  return !r.ok && r.status === 404 ? { ok: false, message: VERIFY_GONE, moved: true } : said;
}
function asked(host: string, r: Awaited<ReturnType<typeof call>>): Asked {
  const moved = r.ok || r.status === 409 || r.status === 404;
  if (moved) again(host);
  return r.ok ? { ok: true } : { ok: false, message: r.error.message, moved };
}

// The host's own domain (WEB28): asked for, or taken off. Its DNS and Cloudflare are the API's to check.
export async function setDomain(host: unknown, domain: unknown): Promise<Said> {
  if (!isUuid(host)) return { ok: false, message: FAIL };
  const b = SetDomain.safeParse({ domain });
  if (!b.success) return { ok: false, message: "Use a name like www.myclub.com." };
  const r = await call("PUT", `/hosts/${host}/domain`, b.data);
  if (!r.ok) return { ok: false, message: r.error.message };
  again(host);
  return { ok: true };
}
export async function removeDomain(host: unknown): Promise<Said> {
  if (!isUuid(host)) return { ok: false, message: FAIL };
  const r = await call("DELETE", `/hosts/${host}/domain`);
  if (!r.ok) return { ok: false, message: r.error.message };
  again(host);
  return { ok: true };
}
