import { BOX, clearedSince, forgetTickets, forgetWhen, MINE, PAGE, UNTIL } from "./forget.ts";
import { type Shown, shutsAt, stateOf } from "./rules.ts";

// A ticket opened here once shows again without signal (docs/design/website/ticket/ticket-no-signal.html). Whoever has a
// ticket can get in, so the copy is locked with the ticket's own link: it's filed under a one-way hash of it, and sealed
// under a key made from it. Neither the link nor the code can be read from what's stored, and only someone who already has
// the page's address can open it, which is to have the ticket anyway. Nothing leaves this browser.
//
// It's gone when the door closes, once everyone is in, when its link stops, and when anyone signs out or in (forget.ts).
// Nothing can take it off a phone that's offline. The door always asks the API, so a copy of a cancelled ticket lets nobody in.

const AT = "/t/kept/v1/"; // never an address the site answers; v1 is the shape of Kept, so a new shape needs a new one
const enc = new TextEncoder();

/** What's kept: only what that page shows. Never the photo, the host's word or where to join online. */
export type Kept = Omit<Shown, "photo" | "poster" | "says" | "join" | "teamOpen" | "place"> & { place: NonNullable<Shown["place"]> };

/** Null for an event that's online: without signal there's nothing to join it with. */
export function keptOf(t: Shown): Kept | null {
  if (!t.place) return null;
  const { title, slug, host, place, startsAt, endsAt, minAge, quantity, admitted, qr, code, type, team, paidPaise } = t;
  return { title, slug, host: { name: host.name, slug: host.slug, verified: host.verified, logo: null }, place, startsAt, endsAt, minAge, quantity, admitted, qr, code, type, team, paidPaise };
}
export const shownAgain = (k: Kept): Shown => ({ ...k, photo: null, poster: null, says: null, join: null, teamOpen: 0 });

// ---------- The lock ----------

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
/** The name a copy is filed under. The worker makes the same (worker.ts). */
export const nameOf = async (link: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(`orbit.ticket.v1.id:${link}`)));
const keyOf = async (link: string) =>
  crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: enc.encode("orbit.ticket.v1.key") }, await crypto.subtle.importKey("raw", enc.encode(link), "HKDF", false, ["deriveKey"]), { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);

export async function seal(link: string, k: Kept): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyOf(link), enc.encode(JSON.stringify(k))));
  const out = new Uint8Array(iv.length + shut.length);
  out.set(iv);
  out.set(shut, iv.length);
  return out;
}
/** Null for anything that isn't this link's own copy. */
export async function open(link: string, sealed: ArrayBuffer): Promise<Kept | null> {
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.slice(0, 12) }, await keyOf(link), sealed.slice(12));
    const k = JSON.parse(new TextDecoder().decode(plain)) as Kept;
    return k?.place && typeof k.qr === "string" && typeof k.code === "string" && Number.isFinite(Date.parse(k.startsAt)) && Number.isFinite(Date.parse(k.endsAt)) ? k : null;
  } catch {
    return null;
  }
}

// ---------- On this device ----------

const can = () => typeof caches !== "undefined" && typeof navigator !== "undefined" && "serviceWorker" in navigator && !!globalThis.crypto?.subtle;

export async function forget(link: string) {
  if (!can()) return;
  try {
    if (await caches.has(BOX)) await (await caches.open(BOX)).delete(AT + (await nameOf(link)));
  } catch {}
}

/** Takes away every copy whose door has closed, and anything that isn't one of ours. */
async function sweep(box: Cache, now: number) {
  for (const copy of await box.keys()) {
    const until = Number((await box.match(copy))?.headers.get(UNTIL));
    if (!new URL(copy.url).pathname.startsWith(AT) || !(until >= now)) await box.delete(copy);
  }
}

/** Keeps the ticket as it is now, and what it takes to show it without signal. `first`: the page has just opened; after
 * that a copy is only brought up to date, so one that was taken away meanwhile, by signing out in another tab, stays away.
 * So does one being kept at that very moment: it's looked at again once it's written. */
export async function keep(link: string, t: Shown, { signedIn, first }: { signedIn: boolean; first: boolean }, now: number): Promise<void> {
  if (!can()) return;
  const cleared = () => clearedSince(performance.timeOrigin, signedIn); // since this page began to load
  try {
    const k = keptOf(t);
    const state = stateOf(t, now);
    if (!k || state === "in" || state === "shut") return await forget(link);
    if (cleared()) return;
    if (!signedIn) await forgetTickets("mine"); // whoever kept those has been signed out
    const box = await caches.open(BOX);
    await sweep(box, now);
    const at = AT + (await nameOf(link));
    if (!first && !(await box.match(at))) return;
    await box.put(at, new Response(await seal(link, k), { headers: { [MINE]: signedIn ? "1" : "0", [UNTIL]: String(shutsAt(t)) } }));
    if (cleared()) return await forget(link);
    if (!first) return;
    await keepPage();
    await navigator.serviceWorker.register("/t/sw.js", { scope: "/t/", updateViaCache: "none" });
  } catch {} // storage is off, full or not allowed: the page is as it was, and says nothing of a copy
}

/** Whether there's a copy to show. */
export async function has(link: string): Promise<boolean> {
  if (!can() || !(await caches.has(BOX).catch(() => false))) return false;
  return !!(await caches.open(BOX).then(async (box) => box.match(AT + (await nameOf(link)))).catch(() => undefined));
}

/** The copy, for the page that shows it. Null when there's none, or its door has closed, which takes it away. */
export async function load(link: string, now: number): Promise<{ ticket: Shown; signedIn: boolean } | null> {
  if (!can()) return null;
  try {
    const box = await caches.open(BOX);
    await sweep(box, now);
    const copy = await box.match(AT + (await nameOf(link)));
    const k = copy && (await open(link, await copy.arrayBuffer()));
    if (k && now <= shutsAt(k)) return { ticket: shownAgain(k), signedIn: copy.headers.get(MINE) === "1" };
    await forget(link);
  } catch {}
  return null;
}

/** The switch is off: everything goes, the worker too. */
export async function keepNothing() {
  if (!can()) return;
  try {
    forgetWhen();
    for (const name of await caches.keys()) if (name === BOX || name === PAGE) await caches.delete(name);
    for (const r of await navigator.serviceWorker.getRegistrations()) if (new URL(r.scope).pathname === "/t/") await r.unregister();
  } catch {}
}

// ---------- The page that shows it ----------

const FILE = /\/_next\/static\/[^"'\\()\s<>?#]+/g;
/** Every file of the site's own that a page or a stylesheet names. */
export const filesIn = (text: string) => [...new Set(text.match(FILE) ?? [])];
/** What a stylesheet asks for beside itself: its fonts, by an address of its own or one from where it is. */
export const fontsIn = (css: string, at: string) => [...new Set([...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((m) => new URL(m[1]!, `http://x${at}`).pathname).filter((p) => p.startsWith("/_next/static/")))];

/** Keeps the saved page (saved.tsx) with all it needs. Its files come first and the page last, and the old page's files go
 * after that, so whatever stops this half way, what's kept is whole. A file's name has its contents' hash in it, so a deploy
 * never mixes one page's with another's. */
async function keepPage() {
  const r = await fetch("/t/saved", { cache: "no-cache" });
  if (!r.ok || r.redirected) return;
  const html = await r.text();
  const box = await caches.open(PAGE);
  if ((await (await box.match("/t/saved"))?.text()) === html) return;
  const files = new Set(filesIn(html));
  for (const css of [...files].filter((f) => f.endsWith(".css"))) for (const font of fontsIn(await (await fetch(css)).text(), css)) files.add(font);
  const had = new Set((await box.keys()).map((x) => new URL(x.url).pathname));
  await box.addAll([...files].filter((f) => !had.has(f)));
  await box.put("/t/saved", new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } }));
  for (const old of had) if (old !== "/t/saved" && !files.has(old)) await box.delete(old);
}
