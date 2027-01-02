import { BOX, PAGE, UNTIL } from "./forget.ts";

// The worker behind a ticket's page without signal, served at /t/sw.js, so the browser gives it the pages under /t/ and no
// other. It has one rule: a ticket's page always comes from the network, as it is, and only when the network gives no answer
// does the saved page stand in, and only if this browser has a copy of that ticket. It keeps nothing itself: the page does
// (keep.ts), and it only takes away the copies whose door has closed. For that page it also answers with the files kept
// beside it, each named by its own contents. It's plain JavaScript in a string, as what runs there is exactly what's here, and ticket-saved.test.ts runs it.

const WAIT = 8000; // at a door with one bar, a page that hasn't begun by then isn't coming

export const WORKER = `
const WAIT = ${WAIT};
const TICKET = /^\\/t\\/([A-Za-z0-9_-]{32})$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(Promise.all([self.clients.claim(), sweep()])));
self.addEventListener("fetch", (e) => {
  const { method, mode, url } = e.request;
  const at = new URL(url);
  if (method !== "GET" || at.origin !== self.location.origin) return;
  const link = mode === "navigate" ? TICKET.exec(at.pathname)?.[1] : undefined;
  if (link) {
    e.respondWith(ticket(e.request, link));
    e.waitUntil(sweep());
  }
  // The saved page's own scripts, styles and fonts: a name there is for one content, so the kept one is the one
  else if (at.pathname.startsWith("/_next/static/")) e.respondWith(file(e.request, at.pathname));
});

async function ticket(request, link) {
  const net = fetch(request);
  net.catch(() => {});
  const saved = await page(link).catch(() => null);
  if (!saved) return net;
  const first = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(r, WAIT, null))]);
  return first ?? saved;
}

async function page(link) {
  if (!(await caches.has("${BOX}"))) return null;
  const id = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("orbit.ticket.v1.id:" + link));
  const name = "/t/kept/v1/" + [...new Uint8Array(id)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const box = await caches.open("${BOX}");
  const copy = await box.match(name);
  if (!copy) return null;
  if (!(Number(copy.headers.get("${UNTIL}")) >= Date.now())) return void (await box.delete(name));
  return (await (await caches.open("${PAGE}")).match("/t/saved")) ?? null;
}

async function sweep() {
  if (!(await caches.has("${BOX}").catch(() => false))) return;
  const box = await caches.open("${BOX}");
  for (const copy of await box.keys()) if (!(Number((await box.match(copy))?.headers.get("${UNTIL}")) >= Date.now())) await box.delete(copy);
}

const file = async (request, path) => (await caches.match(path, { cacheName: "${PAGE}", ignoreVary: true }).catch(() => null)) ?? fetch(request);
`;

/** With the switch off: whoever still has the worker gets this one in its place, which takes everything away, itself last. */
export const NO_WORKER = `
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(Promise.all(["${BOX}", "${PAGE}"].map((name) => caches.delete(name))).then(() => self.registration.unregister())));
`;
