import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PAGES } from "@orbit/contract";
import { FOOTER_LINKS, pageOf } from "./app/site.ts";
import config from "../next.config.ts";

// An address with no page is not found (app/global-not-found.tsx), never Home; only two old pages' links still open it.
test("only the two old links are sent to Home", async () => {
  assert.deepEqual(await config.redirects!(), [
    { source: "/coming-soon", destination: "/", permanent: false },
    { source: "/waitlist", destination: "/", permanent: false },
  ]);
});

// A ticket's link is the ticket: its page sends no Referer, is never indexed, and can't be framed, as headers from the first byte.
test("a ticket's page goes out with no-referrer and noindex headers, and can't be framed", async () => {
  const [rule] = await config.headers!();
  assert.equal(rule!.source, "/t/:link");
  assert.deepEqual(Object.fromEntries(rule!.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": "frame-ancestors 'none'" });
});

test("a claim link's page is never indexed, sends its address to no other site, and can't be framed", async () => {
  const rule = (await config.headers!()).find((r) => r.source === "/claim/:link")!;
  assert.deepEqual(Object.fromEntries(rule.headers.map((h) => [h.key, h.value])), { "Referrer-Policy": "same-origin", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": "frame-ancestors 'none'" });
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

// Whoever has a ticket's link has the ticket, and a claim's gives one: each goes to the API in a body, where no log has it,
// and the one thing a ticket's page shares is its event.
test("a ticket's and a claim's pages are never indexed, and share no ticket's link", () => {
  const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8");
  for (const f of ["(plain)/t/[link]/page.tsx", "(plain)/claim/[link]/page.tsx"]) {
    assert.match(read(f), /robots: \{ index: false, follow: false \}/, f);
    assert.doesNotMatch(read(f), /<(?:Who|Navbar)\b/, f);
  }
  assert.match(read("(plain)/t/[link]/page.tsx"), /referrer: "no-referrer"/);
  assert.match(read("(plain)/claim/[link]/page.tsx"), /referrer: "same-origin"/);
  const shares = (f: string) => [...read(f).matchAll(/useShare\((.*)\);/g)].map((m) => m[1]!.split(", ").at(-1));
  assert.deepEqual(shares("(new)/_ticket/view.tsx"), ["`/event/${t.slug}`"]);
  assert.deepEqual(shares("(new)/_claim/claim.tsx"), ["`/claim/${link}`"]); // their own, to send to a friend
  assert.match(read("(new)/_ticket/ask.ts"), /post\("\/public\/ticket", \{ link \}\)/);
  assert.match(read("(new)/_ticket/read.ts"), /apiFetch<LinkedTicket>\("POST", path, \{ body, xff \}\)/);
  assert.match(read("(new)/_claim/ask.ts"), /"POST", "\/me\/claims", \{ link \}/);
  // Each way to a ticket's page on the site is a full load, as its headers don't come with the router's
  for (const f of ["(new)/_home/ticket-banner.tsx", "(new)/_book/book.tsx", "(new)/_claim/claim.tsx"]) assert.doesNotMatch(read(f), /<Link href=\{`\/t\//, f);
  assert.match(read("(plain)/claim/[link]/page.tsx"), /"POST", "\/public\/claim", \{ body: \{ link \}/);
});

// An open ticket asks for itself again and again, signed in or not: nothing there needs a session, so it must never renew one.
test("the proxy has nothing to do with a ticket's page, and its re-read takes only the page's own kind of question", () => {
  const read = (f: string) => readFileSync(new URL(`./app/${f}`, import.meta.url), "utf8");
  const proxy = read("../proxy.ts");
  assert.ok(proxy.includes("matcher: ["));
  assert.doesNotMatch(proxy.slice(proxy.indexOf("matcher: [")), /"\/t\//);
  const again = read("(plain)/t/again/route.ts");
  assert.match(again, /startsWith\("application\/json"\)\) return new Response\(null, \{ status: 415 \}\)/);
  assert.match(again, /size > 0 && size < 1024 \?/);
  assert.match(again, /"cache-control": "no-store"/);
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
  const read = (f: string) => readFileSync(new URL(`./app/(new)/_shell/${f}.tsx`, import.meta.url), "utf8");
  // A ticket's and a claim's corner: those pages are made for each request, so it's drawn from the cookie, and neither word
  // stands there till it's read
  assert.match(read("plain"), /signedIn === undefined \?/);
  assert.match(read("plain"), /\{signedIn \? "Account" : "Sign in"\}/);
  assert.match(read("plain"), /<a href="\/account"/); // a full load, so the ticket they come back to after signing in is kept again
  assert.match(readFileSync(new URL("./app/(new)/_ticket/frame.tsx", import.meta.url), "utf8"), /<Mine signedIn=\{await signedIn\(\)\} \/>/);
  // The navbar and its menu: one file has the link, and it asks who's looking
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
  // Each page in the site's frame, by its folder. /account and /app are in the proxy's list whole. An address with no page
  // can't be listed: there, a lapsed sign-in reads as signed out until the next page.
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
