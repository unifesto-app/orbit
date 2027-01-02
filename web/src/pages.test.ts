import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PAGES } from "@orbit/contract";
import { FOOTER_LINKS, pageOf } from "./app/site.ts";
import config from "../next.config.ts";

// next.config.ts sends every path not on its keep list to /. Each page's PR adds its path there; this holds the list to
// exactly what it means to let through.
test("the keep list lets the site's pages through and sends the rest to /", async () => {
  const rule = ((await config.redirects!()) as { source: string; destination: string }[]).find((r) => r.destination === "/");
  const inner = rule!.source.slice("/:path(".length, -1);
  const sent = (path: string) => new RegExp(`^${inner}$`).test(path.slice(1));
  for (const path of ["/explore", "/for-hosts", "/privacy", "/event/x", "/event/x/book", "/h/x", "/h/x/book/0f8fad5b-d9cb-469f-a165-70867728950e", "/p/0f8fad5b-d9cb-469f-a165-70867728950e", "/t/Ab3_-x", "/claim/Ab3_-x", "/door/Ab3_-x", "/app", "/careers/x", "/.well-known/ard.json", "/share/event/x/abc.jpg"])
    assert.equal(sent(path), false, `${path} should be kept`);
  for (const path of ["/p", "/t", "/tickets", "/pricing", "/people/x", "/xp/y", "/coming-soon", "/waitlist", "/application", "/hx", "/explorer", "/share", "/door"]) assert.equal(sent(path), true, `${path} should go to /`);
});

// Next redirects before it looks in public/, so a file there that's off the list opens Home (the demo posters did, 29 Dec 2026).
test("every file in public/ is served, not sent to /", async () => {
  const rule = ((await config.redirects!()) as { source: string; destination: string }[]).find((r) => r.destination === "/")!;
  const sent = new RegExp(`^${rule.source.slice("/:path(".length, -1)}$`);
  const files = readdirSync(new URL("../public", import.meta.url), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith("."));
  assert.ok(files.length > 16);
  const root = fileURLToPath(new URL("../public/", import.meta.url));
  for (const f of files) assert.ok(!sent.test(relative(root, join(f.parentPath, f.name)).replaceAll("\\", "/")), f.name);
});

// A ticket's link is the ticket: its page sends no Referer and is never indexed, as headers from the first byte.
test("a ticket's page goes out with no-referrer and noindex headers", async () => {
  const [rule] = await config.headers!();
  assert.equal(rule!.source, "/t/:link");
  assert.deepEqual(Object.fromEntries(rule!.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" });
});

test("a claim link's page is never indexed and sends its address to no other site", async () => {
  const rule = (await config.headers!()).find((r) => r.source === "/claim/:link")!;
  assert.deepEqual(Object.fromEntries(rule.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow" });
});

// As a claim's, but Razorpay hears the site's name, as it only takes payments from the website it knows (WEB53).
test("the Door's QR page is never indexed and sends its link to no other site", async () => {
  const rule = (await config.headers!()).find((r) => r.source === "/door/:link")!;
  assert.deepEqual(Object.fromEntries(rule.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex, nofollow" });
});

test("a held or booked slot's page is never indexed and sends its address to no other site", async () => {
  const rule = (await config.headers!()).find((r) => r.source === "/h/:slug/book/:claim")!;
  // The site's name alone goes with a request to another, as Razorpay only takes payments from the website it knows (WEB53).
  assert.deepEqual(Object.fromEntries(rule.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex, nofollow" });
});

// Every hold counts toward 3 an hour and ends the one before, so a page that loads must never make one (WEB52).
test("only the hold action makes a hold, and only the two buttons' files name it", () => {
  const app = fileURLToPath(new URL("./app/", import.meta.url));
  const src = readdirSync(app, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f.replaceAll("\\", "/"), readFileSync(join(app, f), "utf8")] as const);
  const who = (re: RegExp) => src.filter(([, s]) => re.test(s)).map(([f]) => f).sort();
  assert.deepEqual(who(/\/holds`/), ["(home)/h/[slug]/actions.ts"]);
  assert.deepEqual(who(/import \{[^}]*\bhold\b[^}]*\} from "[^"]*actions"/), ["(flow)/h/[slug]/book/[claim]/hold.tsx", "(home)/h/[slug]/booker.tsx"]);
  // Nor an order (WEB53): hold.tsx asks for a slot's once it's open, and only its first draw is the server's.
  // The Door's QR page asks for one on Pay (EVENT15), and so does event Book, or for a code that's applied.
  assert.deepEqual(who(/\/pay`/), ["(flow)/door/[link]/ask.ts", "(flow)/h/[slug]/book/[claim]/look.ts", "(new)/_book/ask.ts"]);
  assert.deepEqual(who(/\b(?:look|paidFor)\(/), ["(flow)/h/[slug]/book/[claim]/actions.ts", "(flow)/h/[slug]/book/[claim]/hold.tsx", "(flow)/h/[slug]/book/[claim]/look.ts"]);
});

// Sign-in has no navbar and no Who: coming here lets go of the name the other pages had, as someone else may sign in. Its
// actions are never renewed by the proxy, as it has to work signed out (actions.ts, LATE).
test("sign-in is a page of its own frame, private, and the proxy leaves it alone", async () => {
  const rule = (await config.headers!()).find((h) => h.source === "/login");
  assert.deepEqual(Object.fromEntries(rule!.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": "frame-ancestors 'none'" });
  const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("(new)/_shell/plain.tsx"), /<(?:Who|Navbar|MeLink)\b/);
  assert.doesNotMatch(read("(plain)/login/page.tsx"), /<(?:Who|Navbar)\b/);
  assert.match(read("(plain)/login/page.tsx"), /robots: \{ index: false \}/);
  assert.doesNotMatch(read("../proxy.ts"), /source: "\/login|^\s*"\/login/m);
});

// Booking is paid for on its page, so no other site may show it inside its own; Razorpay hears the site's name, as it only
// takes payments from the website it knows (WEB53).
test("booking an event has the plain frame, is never indexed, and can't be framed", async () => {
  const rule = (await config.headers!()).find((r) => r.source === "/event/:slug/book")!;
  assert.deepEqual(Object.fromEntries(rule.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "strict-origin-when-cross-origin", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": "frame-ancestors 'none'" });
  const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8");
  for (const f of ["(plain)/event/[slug]/book/page.tsx", "(new)/_book/states.tsx"]) assert.doesNotMatch(read(f), /<(?:Who|Navbar)\b/, f);
  assert.match(read("(plain)/event/[slug]/book/page.tsx"), /robots: \{ index: false, follow: false \}/);
  // Its actions are renewed by the proxy, and a signed-out visitor is sent to sign in
  assert.match(read("../proxy.ts"), /^\s*"\/event\/:slug\/book",/m);
});

// The web reports a view of every page it shows (app/visit.tsx), and the API keeps only paths in the contract's PAGES:
// a page the footer links to but PAGES leaves out is never counted (as /delete-account wasn't, until 7 Dec 2026).
test("visits name a page by its pattern, one the API counts, never its slug, id or link", () => {
  const cases = {
    "/": "/", "/explore": "/explore", "/careers/x": "/careers/[slug]", "/event/x": "/event/[slug]", "/event/x/book": "/event/[slug]/book",
    "/event/book": "/event/[slug]", "/h/x": "/h/[slug]", "/h/x/book/0f8fad5b": "/h/[slug]/book", "/h/book": "/h/[slug]", "/p/x": "/p/[id]", "/t/Ab3_-x": "/t/[id]", "/claim/Ab3_-x": "/claim/[id]",
  };
  for (const [path, page] of Object.entries(cases)) {
    assert.equal(pageOf(path), page, path);
    assert.ok((PAGES as readonly string[]).includes(page), `${page} is not in PAGES`);
  }
});

// Not in PAGES yet, so the API drops it: what matters here is that the link is never sent.
test("a visit to the Door's QR page never holds its link", () => assert.equal(pageOf("/door/Ab3_-x"), "/door/[id]"));

test("every page in the footer is one the API counts", () => {
  for (const [, path] of FOOTER_LINKS) assert.ok((PAGES as readonly string[]).includes(path), `${path} is not in PAGES`);
});

// Signed in, the header said Sign in (owner, 25 Dec 2026): each header draws the link that asks, never the words.
test("every header's sign-in link knows who is signed in", () => {
  const src = readFileSync(new URL("./app/(flow)/corner.tsx", import.meta.url), "utf8");
  assert.match(src, /<MeLink\b/);
  assert.doesNotMatch(src, /href="\/account"/);
  // The navbar and its menu: one file has the link, and it asks who's looking
  const read = (f: string) => readFileSync(new URL(`./app/(new)/_shell/${f}.tsx`, import.meta.url), "utf8");
  assert.equal(read("sign-in").match(/href="\/account"/g)?.length, 2);
  assert.match(read("sign-in"), /\{useMe\(\) \? "Account" : "Sign in"\}/);
  assert.match(read("sign-in"), /aria-label=\{mine \? "Your account" : undefined\}/);
  assert.match(read("navbar"), /<SignIn\b/);
  assert.match(read("menu"), /<SignInWord\b/);
  for (const f of ["navbar", "menu", "skin"]) assert.doesNotMatch(read(f), /href="\/account"/, f);
});

// A page asks who's looking through a Server Action posted to its own address, and the proxy renews a lapsed sign-in only
// on the addresses it lists.
test("the proxy renews the sign-in behind every page's ask", () => {
  const proxy = readFileSync(new URL("./proxy.ts", import.meta.url), "utf8");
  // Each page in the site's frame, by its folder. /account and /app are in the proxy's list whole.
  const root = fileURLToPath(new URL("./app/", import.meta.url));
  const pages = ["(new)", "(home)"].flatMap((g) => readdirSync(join(root, g), { recursive: true, encoding: "utf8" }).filter((f) => /(^|[\\/])page\.tsx$/.test(f)).map((f) => "/" + f.replaceAll("\\", "/").replace(/\/?page\.tsx$/, "").replace(/\[(\w+)\]/g, ":$1")));
  assert.ok(pages.includes("/") && pages.includes("/explore") && pages.includes("/careers/:slug"), pages.join(" "));
  for (const p of pages) if (p !== "/account" && p !== "/app") assert.ok(proxy.includes(`{ source: "${p}", has: [{ type: "header", key: "next-action" }] }`), `${p} isn't in proxy.ts's list`);
});

// Every "Get the app" goes to /#app: Home's ticket section.
test("/#app is on Home", () => {
  assert.match(readFileSync(new URL("./app/(new)/_home/ticket.tsx", import.meta.url), "utf8"), /<Section [^>]*\bid="app"/);
  assert.match(readFileSync(new URL("./app/(new)/page.tsx", import.meta.url), "utf8"), /<Ticket \/>/);
});
