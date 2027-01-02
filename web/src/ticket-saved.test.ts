import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { BOX, forgetTickets, MINE, PAGE, UNTIL } from "./app/(new)/_ticket/forget.ts";
import { filesIn, fontsIn, forget, has, keep, keepNothing, type Kept, keptOf, load, nameOf, open, seal } from "./app/(new)/_ticket/keep.ts";
import type { Shown } from "./app/(new)/_ticket/rules.ts";
import { NO_WORKER, WORKER } from "./app/(new)/_ticket/worker.ts";

// A ticket kept on the device, for when there's no signal: what's stored, who can open it, when it goes, and the worker.
const LINK = "Ab3_-x".padEnd(32, "z"), OTHER = "Cd4_-y".padEnd(32, "z");
const at = (s: string) => Date.parse(`${s}:00+05:30`);
const SHUT = at("2027-01-02T01:00"); // 3 hours after the end
const ticket = (x: Partial<Shown> = {}): Shown => ({
  title: "Friday Night Stand-up", slug: "friday", host: { name: "Punchline", slug: "punchline", verified: true, logo: "/logo.webp" }, place: { venue: "The Courtyard", address: "Road No. 36", lat: 1, lng: 2 },
  startsAt: "2027-01-01T20:00:00+05:30", endsAt: "2027-01-01T22:00:00+05:30", photo: "/photo.webp", poster: "/poster.webp", minAge: null, quantity: 2, admitted: 0, qr: "orbit:SECRETQR", code: "7K4MQ2XB",
  type: "Early bird", team: null, teamOpen: 2, paidPaise: 61594, says: { text: "Doors at 7", at: "2026-12-31T11:00:00+05:30" }, join: null, ...x,
});

/** The browser's Cache Storage, as much of it as is used here. */
function storage() {
  const all = new Map<string, Map<string, Response>>();
  const key = (x: string | { url: string }) => new URL(typeof x === "string" ? x : x.url, "https://site.example").pathname;
  const boxOf = (m: Map<string, Response>) => ({
    match: async (x: string | { url: string }) => m.get(key(x))?.clone(),
    put: async (x: string, r: Response): Promise<void> => void m.set(key(x), r),
    delete: async (x: string | { url: string }) => m.delete(key(x)),
    keys: async () => [...m.keys()].map((k) => ({ url: `https://site.example${k}` })),
    addAll: async (list: string[]) => { for (const f of list) { const r = await globalThis.fetch(f); if (!r.ok) throw new TypeError("not kept"); m.set(key(f), r); } },
  });
  const caches = {
    has: async (n: string) => all.has(n),
    open: async (n: string) => boxOf(all.get(n) ?? all.set(n, new Map()).get(n)!),
    delete: async (n: string) => all.delete(n),
    keys: async () => [...all.keys()],
    match: async (x: string, o: { cacheName: string }) => all.get(o.cacheName)?.get(key(x))?.clone(),
  };
  return { caches, all, names: (n: string) => [...(all.get(n)?.keys() ?? [])] };
}
const site: Record<string, string> = {
  "/t/saved": `<link href="/_next/static/a.css"><script src="/_next/static/a.js"></script><script>x="[\\"/_next/static/b.js\\"]"</script>`,
  "/_next/static/a.css": "@font-face{src:url(../static/media/f.woff2) format('woff2')}", "/_next/static/a.js": "a", "/_next/static/b.js": "b", "/_next/static/media/f.woff2": "f",
};
/** Runs it in a browser with storage and a worker, and the site answering. */
async function browser(run: (b: ReturnType<typeof storage> & { registered: string[]; asked: string[]; kept: Map<string, string> }) => Promise<void>) {
  const b = { ...storage(), registered: [] as string[], asked: [] as string[], kept: new Map<string, string>() };
  const { kept } = b;
  const workers = () => b.registered.map((x) => ({ scope: `https://site.example${x.split(" ")[1]}`, unregister: async () => void b.registered.splice(b.registered.indexOf(x), 1) }));
  const was = { caches: Object.getOwnPropertyDescriptor(globalThis, "caches"), navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"), localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"), fetch: globalThis.fetch };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
  Object.defineProperty(globalThis, "caches", { configurable: true, value: b.caches });
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serviceWorker: { register: async (f: string, o: { scope: string }) => void b.registered.push(`${f} ${o.scope}`), getRegistrations: async () => workers() } } });
  globalThis.fetch = (async (f: string) => { b.asked.push(f); return new Response(site[f] ?? "", { status: site[f] === undefined ? 404 : 200 }); }) as typeof fetch;
  try {
    await run(b);
  } finally {
    globalThis.fetch = was.fetch;
    for (const k of ["caches", "navigator", "localStorage"] as const) if (was[k]) Object.defineProperty(globalThis, k, was[k]); else delete (globalThis as Record<string, unknown>)[k];
  }
}
const HERE = { signedIn: true, first: true };
/** The next page to load here begins now. */
const reload = async () => {
  await new Promise((r) => setTimeout(r, 2));
  Object.defineProperty(performance, "timeOrigin", { configurable: true, value: Date.now() });
  await new Promise((r) => setTimeout(r, 2));
};

test("a copy has only what its page shows, and never the photo, the host's word or a link to join", () => {
  assert.deepEqual(Object.keys(keptOf(ticket())!).sort(), ["admitted", "code", "endsAt", "host", "minAge", "paidPaise", "place", "qr", "quantity", "slug", "startsAt", "team", "title", "type"]);
  assert.doesNotMatch(JSON.stringify(keptOf(ticket())), /webp|Doors at 7/);
  assert.equal(keptOf(ticket({ place: null, join: "https://meet.example/x" })), null);
});

test("only the ticket's own link opens its copy", async () => {
  const k = keptOf(ticket()) as Kept;
  const sealed = await seal(LINK, k);
  assert.deepEqual(await open(LINK, sealed.buffer), k);
  assert.equal(await open(OTHER, sealed.buffer), null);
  for (const junk of [new Uint8Array(), sealed.slice(0, 20), sealed.map((x, i) => (i === 40 ? x ^ 1 : x))]) assert.equal(await open(LINK, junk.buffer), null);
  assert.notDeepEqual(await seal(LINK, k), sealed); // sealed afresh each time
});

test("nothing stored says the link, the code or whose ticket it is", () =>
  browser(async (b) => {
    await keep(LINK, ticket(), HERE, at("2026-12-31T12:00"));
    const [name] = b.names(BOX);
    const copy = b.all.get(BOX)!.get(name!)!;
    const all = [name, ...[...copy.headers].flat(), Buffer.from(await copy.clone().arrayBuffer()).toString("latin1")].join("\n");
    assert.equal(name, `/t/kept/v1/${await nameOf(LINK)}`);
    for (const secret of [LINK, "SECRETQR", "7K4M", "Friday", "Courtyard"]) assert.ok(!all.includes(secret), secret);
    assert.deepEqual([copy.headers.get(MINE), copy.headers.get(UNTIL)], ["1", String(SHUT)]);
    assert.deepEqual(b.registered, ["/t/sw.js /t/"]);
    assert.ok(!b.names(PAGE).some((x) => x.includes(LINK)));
  }));

test("it opens again till its door closes, and then it's gone", () =>
  browser(async (b) => {
    await keep(LINK, ticket(), HERE, at("2026-12-31T12:00"));
    const got = await load(LINK, SHUT);
    assert.equal(got?.ticket.qr, "orbit:SECRETQR");
    assert.deepEqual([got?.signedIn, got?.ticket.photo, got?.ticket.says, got?.ticket.join], [true, null, null, null]);
    assert.equal(await load(OTHER, SHUT), null);
    assert.equal(await load(LINK, SHUT + 1), null);
    assert.deepEqual(b.names(BOX), []);
  }));

test("it goes once everyone is in, and another ticket's with a closed door goes as this one is opened", () =>
  browser(async (b) => {
    const now = at("2027-01-01T19:00");
    await keep(OTHER, ticket({ endsAt: "2026-12-30T22:00:00+05:30", startsAt: "2026-12-30T20:00:00+05:30" }), HERE, at("2026-12-30T12:00"));
    await keep(LINK, ticket(), HERE, now);
    assert.equal(b.names(BOX).length, 1);
    await keep(LINK, ticket({ admitted: 1 }), { signedIn: true, first: false }, now);
    assert.equal((await load(LINK, now))?.ticket.admitted, 1);
    await keep(LINK, ticket({ admitted: 2 }), { signedIn: true, first: false }, now);
    assert.equal(await has(LINK), false);
    await keep(LINK, ticket({ place: null }), HERE, now);
    assert.deepEqual(b.names(BOX), []);
  }));

test("signing out or in takes them all, and being found signed out takes those kept signed in", () =>
  browser(async (b) => {
    const now = at("2026-12-31T12:00");
    await keep(OTHER, ticket(), { signedIn: false, first: true }, now);
    await reload();
    await keep(LINK, ticket(), HERE, now);
    assert.equal(b.names(BOX).length, 2);
    await forgetTickets("mine");
    assert.deepEqual([await has(LINK), await has(OTHER)], [false, true]);
    await reload();
    await keep(LINK, ticket(), HERE, now);
    assert.equal(await has(LINK), true);
    await keep(OTHER, ticket(), { signedIn: false, first: true }, now); // a ticket opened here with nobody signed in
    assert.deepEqual([await has(LINK), await has(OTHER)], [false, true]);
    await forgetTickets();
    assert.equal(b.all.has(BOX), false);
    // A page still open in another tab brings nothing back
    await keep(OTHER, ticket({ admitted: 1 }), { signedIn: true, first: false }, now);
    assert.deepEqual(b.names(BOX), []);
    // Nor does one that was just opening as they signed out, till it's loaded again. It still takes one away, once everyone is in
    await keep(LINK, ticket(), HERE, now);
    assert.deepEqual(b.names(BOX), []);
    await reload();
    await keep(LINK, ticket(), HERE, now);
    assert.equal(b.names(BOX).length, 1);
    const began = performance.timeOrigin;
    await forgetTickets();
    await reload();
    await keep(LINK, ticket(), HERE, now); // opened again, in a newer tab
    Object.defineProperty(performance, "timeOrigin", { configurable: true, value: began });
    await keep(LINK, ticket({ admitted: 2 }), { signedIn: true, first: false }, now); // and the older one hears that they're in
    assert.deepEqual(b.names(BOX), []);
    await reload();
  }));

test("a copy being written as they sign out goes too", () =>
  browser(async (b) => {
    for (const only of [undefined, "mine"] as const) {
      await reload();
      const plain = b.caches.open;
      b.caches.open = async (n: string) => {
        const box = await plain(n);
        if (n !== BOX) return box;
        const put = async (x: string, r: Response) => {
          b.caches.open = plain;
          await forgetTickets(only); // the clearing comes first, and the write lands after it
          await (await plain(BOX)).put(x, r);
        };
        return { ...box, put };
      };
      await keep(LINK, ticket(), HERE, at("2026-12-31T12:00"));
      assert.deepEqual([await has(LINK), b.registered], [false, []], String(only));
    }
  }));

test("with the switch off, an opened ticket takes away all there was, and nobody else's worker", () =>
  browser(async (b) => {
    await keep(LINK, ticket(), HERE, at("2026-12-31T12:00"));
    await b.caches.open("another-cache");
    b.registered.push("/other.js /other/");
    await forgetTickets();
    assert.equal(b.kept.size, 1);
    await keepNothing();
    assert.deepEqual([[...b.all.keys()], b.registered, [...b.kept]], [["another-cache"], ["/other.js /other/"], []]);
  }));

test("where no ticket was ever kept, signing out, signing in and every other page leave nothing at all", () =>
  browser(async (b) => {
    await forgetTickets();
    await forgetTickets("mine");
    await forget(LINK);
    await keepNothing();
    assert.deepEqual([[...b.all.keys()], [...b.kept], b.registered], [[], [], []]);
  }));

test("a browser with no storage, or that allows none, keeps nothing and breaks nothing", async () => {
  await keep(LINK, ticket(), HERE, 0);
  await forgetTickets();
  assert.deepEqual([await has(LINK), await load(LINK, 0)], [false, null]);
  await browser(async (b) => {
    b.caches.open = async () => { throw new DOMException("no", "SecurityError"); };
    await keep(LINK, ticket(), HERE, at("2026-12-31T12:00"));
    assert.deepEqual([await has(LINK), await load(LINK, 0), b.registered], [false, null, []]);
  });
});

test("the saved page is kept whole, with its scripts, styles and fonts, and swapped whole by the next deploy", () =>
  browser(async (b) => {
    const now = at("2026-12-31T12:00");
    await keep(LINK, ticket(), HERE, now);
    const first = ["/_next/static/a.css", "/_next/static/a.js", "/_next/static/b.js", "/_next/static/media/f.woff2", "/t/saved"];
    assert.deepEqual(b.names(PAGE).sort(), first);
    const was = { ...site };
    try {
      site["/t/saved"] = was["/t/saved"]!.replace("a.js", "c.js");
      await keep(LINK, ticket(), HERE, now); // c.js doesn't come: the old page stays, with all of its files
      assert.deepEqual(b.names(PAGE).sort(), first);
      assert.equal(await (await b.caches.match("/t/saved", { cacheName: PAGE }))!.text(), was["/t/saved"]);
      site["/_next/static/c.js"] = "c";
      await keep(LINK, ticket(), HERE, now);
      assert.deepEqual(b.names(PAGE).sort(), first.map((f) => f.replace("a.js", "c.js")).sort());
    } finally {
      for (const k of Object.keys(site)) delete site[k];
      Object.assign(site, was);
    }
  }));

test("the files a page and a stylesheet name", () => {
  assert.deepEqual(filesIn(`"/_next/static/x/a~b.js" \\"/_next/static/c.js\\",/img/x.png /_next/static/c.js?v=1`), ["/_next/static/x/a~b.js", "/_next/static/c.js"]);
  assert.deepEqual(fontsIn(`url("../media/a.woff2") url(/_next/static/media/b.woff2) url(data:x) url(https://evil.example/c)`, "/_next/static/css/x.css"), ["/_next/static/media/a.woff2", "/_next/static/media/b.woff2"]);
});

// ---------- The worker, run as the browser would ----------

type Ask = { method?: string; mode?: string; url: string };
function worker(src: string, net: (url: string) => Promise<Response>, now = at("2026-12-31T12:00"), wait = 30) {
  const s = storage(), on: Record<string, (e: unknown) => void> = {}, done: string[] = [], work: Promise<unknown>[] = [];
  const self = { location: new URL("https://site.example/t/sw.js"), addEventListener: (k: string, f: (e: unknown) => void) => (on[k] = f), skipWaiting: () => done.push("skip"), clients: { claim: async () => done.push("claim") }, registration: { unregister: async () => done.push("gone") } };
  class Clock extends Date { static now = () => now; }
  const text = src.replace("const WAIT = 8000;", `const WAIT = ${wait};`);
  vm.runInNewContext(text, { self, caches: s.caches, crypto, TextEncoder, URL, Uint8Array, Date: Clock, setTimeout, Promise, fetch: (r: Ask) => net(r.url) });
  const ask = async (x: Ask): Promise<string | null> => {
    let answer: Promise<Response> | undefined;
    on.fetch!({ request: { method: "GET", mode: "navigate", ...x }, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => void work.push(p) });
    return answer ? answer.then((r) => r.text(), () => "no signal") : null;
  };
  return { ...s, ask, on, done, work };
}
const PAGE_AT = `https://site.example/t/${LINK}`;
const withCopy = async (w: ReturnType<typeof worker>, until = SHUT) => {
  await (await w.caches.open(BOX)).put(`/t/kept/v1/${await nameOf(LINK)}`, new Response("sealed", { headers: { [UNTIL]: String(until) } }));
  await (await w.caches.open(PAGE)).put("/t/saved", new Response("saved page"));
};
const offline = async () => { throw new TypeError("Failed to fetch"); };

test("the worker answers with the network's own page, whatever it says, and with the saved one only when none comes", async () => {
  for (const [net, copy, want] of [
    [async () => new Response("live"), true, "live"],
    [async () => new Response("down", { status: 500 }), true, "down"],
    [async () => new Response("gone", { status: 404 }), true, "gone"],
    [offline, true, "saved page"],
    [offline, false, "no signal"],
    [() => new Promise<Response>(() => {}), true, "saved page"], // a bar of signal, and nothing comes
    [() => new Promise<Response>((r) => setTimeout(r, 60, new Response("late"))), false, "late"],
  ] as const) {
    const w = worker(WORKER, net);
    if (copy) await withCopy(w);
    assert.equal(await w.ask({ url: PAGE_AT }), want, want);
  }
});

test("a copy whose door has closed isn't shown, and another ticket's never is", async () => {
  const w = worker(WORKER, offline);
  await withCopy(w, at("2026-12-31T11:00"));
  assert.equal(await w.ask({ url: PAGE_AT }), "no signal");
  assert.deepEqual(w.names(BOX), []);
  await withCopy(w);
  assert.equal(await w.ask({ url: `https://site.example/t/${OTHER}` }), "no signal");
});

test("the worker takes away every copy whose door has closed, as it starts and with each ticket it's asked for", async () => {
  for (const how of ["starts", "asked"]) {
    const w = worker(WORKER, async () => new Response("live"));
    await withCopy(w);
    await (await w.caches.open(BOX)).put("/t/kept/v1/old", new Response("sealed", { headers: { [UNTIL]: String(at("2026-12-30T01:00")) } }));
    if (how === "asked") await w.ask({ url: PAGE_AT });
    else w.on.activate!({ waitUntil: (p: Promise<unknown>) => void w.work.push(p) });
    await Promise.all(w.work);
    assert.deepEqual(w.names(BOX), [`/t/kept/v1/${await nameOf(LINK)}`], how);
  }
});

test("the worker leaves everything else alone", async () => {
  const w = worker(WORKER, offline);
  await withCopy(w);
  for (const x of [{ url: PAGE_AT, method: "POST" }, { url: PAGE_AT, mode: "cors" }, { url: "https://site.example/t/again", method: "POST", mode: "cors" }, { url: "https://site.example/t/saved" }, { url: "https://site.example/" }, { url: "https://site.example/account" }, { url: `https://evil.example/t/${LINK}` }, { url: "https://site.example/img/x.webp", mode: "no-cors" }, { url: `${PAGE_AT}/x` }]) assert.equal(await w.ask(x), null, JSON.stringify(x));
  // The saved page's own files, by their names
  await (await w.caches.open(PAGE)).put("/_next/static/a.js", new Response("kept a"));
  assert.equal(await w.ask({ url: "https://site.example/_next/static/a.js", mode: "no-cors" }), "kept a");
  assert.equal(await w.ask({ url: "https://site.example/_next/static/z.js", mode: "no-cors" }), "no signal");
  assert.deepEqual(w.names(BOX).length, 1);
  assert.doesNotMatch(WORKER, /\.put\(|\.add\(|addAll|postMessage|importScripts/); // it keeps nothing, and hears nothing
});

test("with the switch off the worker takes everything away, itself last", async () => {
  const w = worker(NO_WORKER, offline);
  await withCopy(w);
  let work: Promise<unknown> = Promise.resolve();
  w.on.activate!({ waitUntil: (p: Promise<unknown>) => (work = p) });
  await work;
  assert.deepEqual([...w.all.keys()], []);
  assert.deepEqual(w.done, ["gone"]);
  assert.equal(w.on.fetch, undefined);
});

// Each way out of an account, and into one, takes the copies with it. The account page is redrawn later: its new one must too.
test("signing out, being signed out, deleting the account and signing in each clear the copies", () => {
  const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const account = read("(home)/account/controls.tsx");
  assert.match(account, /await signOut\(\);\n\s*await forgetTickets\(\);/);
  assert.match(account, /DELETED, r\.dueAt\);\n\s*await forgetTickets\(\);/);
  assert.match(account, /forgetTickets\("mine"\)\.then\(\(\) => location\.replace\("\/login/);
  assert.match(read("(new)/_login/sign-in.tsx"), /if \(o\.questions\) \{\n\s*void forgetTickets\(\);/);
  assert.match(read("(new)/_shell/who.tsx"), /if \(!x\) void forgetTickets\("mine"\);/);
  // The switch is read for each request, so turning it takes no build, and the worker is never kept on the way
  assert.match(read("(new)/_ticket/read.ts"), /process\.env\.TICKET_SAVED === "1"/);
  assert.match(read("(plain)/t/sw.js/route.ts"), /await connection\(\);\n\s*return new Response\(keepsTickets\(\) \? WORKER : NO_WORKER, .*no-store/);
});
