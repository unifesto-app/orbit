import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { testApp } from "../testkit.ts";
import { hostDomains, hosts } from "../db/schema.ts";
import { cloudflareDomains, DOMAIN_TARGET, sweepDomains } from "./domains.ts";

// Hosts' own domains (WEB28), against a fake Cloudflare and a fake DNS.
let t: Awaited<ReturnType<typeof testApp>>;
const dns = new Map<string, string[]>();
const cfNames = new Map<string, { id: string; hostname: string; status: string; ssl: { status: string } }>();
let calls: string[] = [], down = false, silent = false, n = 0, looks = 0;
let during: (() => Promise<unknown>) | null = null; // runs once, while Cloudflare is making a hostname
const SECRET = "test-secret-that-is-at-least-32-characters";
const fake = (async (url: string | URL, init?: RequestInit) => {
  const u = new URL(String(url)), id = u.pathname.split("/custom_hostnames/")[1], method = init!.method!;
  calls.push(`${method} ${id ? "one" : u.search ? "find" : ""}`.trim());
  assert.equal((init!.headers as Record<string, string>).authorization, "Bearer cf-token");
  if (down) return Response.json({ success: false, errors: [{ code: 10000 }] }, { status: 500 });
  const ok = (result: unknown) => Response.json({ success: true, result });
  if (method === "POST") {
    const { hostname } = JSON.parse(String(init!.body)), go = during;
    during = null;
    await go?.();
    if ([...cfNames.values()].some((h) => h.hostname === hostname)) return Response.json({ success: false, errors: [{ code: 1406 }] }, { status: 409 });
    const h = { id: `cf-${++n}`, hostname, status: "pending", ssl: { status: "pending_validation" } };
    cfNames.set(h.id, h);
    return ok(h);
  }
  if (!id) return ok([...cfNames.values()].filter((h) => h.hostname === u.searchParams.get("hostname")));
  const h = cfNames.get(id);
  if (!h) return Response.json({ success: false, errors: [{ code: 1436 }] }, { status: 404 });
  if (method === "DELETE") cfNames.delete(id);
  return ok(h);
}) as typeof fetch;
const cf = cloudflareDomains({ zone: "z", token: "cf-token", fetch: fake, txt: async (name) => { looks++; const v = dns.get(name); if (silent || !v) throw Object.assign(new Error("dns"), { code: silent ? "ETIMEOUT" : "ENOTFOUND" }); return v.map((x) => [x.slice(0, 9), x.slice(9)]); } });
before(async () => (t = await testApp({ domains: cf })));
after(() => t.close());

let k = 0;
const host = async () => {
  const p = `7${String(6_000_000 + ++k * 13).padStart(9, "0")}`, device = { name: "x", client: "app" };
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  const h = (await t.call("POST", "/hosts", { name: "Punchline", kind: "comedy-group", city: "Hyderabad" }, s.body.access)).body;
  await t.db.update(hosts).set({ visibility: "public", status: "live" }).where(eq(hosts.id, h.id));
  const at = `/hosts/${h.id}/domain`;
  return {
    id: h.id as string, slug: h.slug as string,
    set: (domain: string) => t.call("PUT", at, { domain }, s.body.access),
    get: async () => (t.tick(16_000), (await t.call("GET", at, undefined, s.body.access)).body),
    off: () => t.call("DELETE", at, undefined, s.body.access),
  };
};
type H = Awaited<ReturnType<typeof host>>;
const shows = async (d: string) => { const r = await t.call("GET", `/public/domains/${d}`); return r.status === 200 ? r.body.slug : r.status; };
const prove = async (h: H) => { const [txt] = (await h.get()).domain.records; dns.set(txt.name, [...(dns.get(txt.name) ?? []), "v=other", txt.value]); };
const ready = (d: string) => { for (const h of cfNames.values()) if (h.hostname === d) (h.status = "active"), (h.ssl.status = "active"); };

test("a TXT, then the CNAME: Cloudflare hears of it only once proved, and it opens the page only once live", async () => {
  const h = await host();
  calls = [];
  const set = await h.set(" https://WWW.Punch-One.com/ ");
  assert.equal(set.status, 200);
  assert.deepEqual(set.body.domain.records[1], { type: "CNAME", name: "www.punch-one.com", value: DOMAIN_TARGET });
  assert.match(set.body.domain.records[0].value, /^orbit-host=[0-9a-f]{24}$/);
  await h.get();
  assert.deepEqual(calls, []);
  await prove(h);
  await h.get();
  assert.deepEqual(calls, ["POST"]);
  assert.equal((await h.get()).domain.live, false);
  assert.equal(await shows("www.punch-one.com"), 404);
  ready("www.punch-one.com");
  assert.equal((await h.get()).domain.live, true);
  assert.equal(await shows("WWW.punch-one.com"), h.slug);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, h.id));
  assert.equal(await shows("www.punch-one.com"), 404);
});

test("pointed here isn't enough: another host can't take a domain, waiting, live or left behind", async () => {
  const [a, b] = [await host(), await host()], d = "www.punch-two.com";
  await b.set(d); // asked first, never proved: holds nothing
  await a.set(d);
  await prove(a);
  await a.get();
  ready(d);
  assert.equal((await a.get()).domain.live, true);
  assert.equal((await b.get()).domain.live, false);
  assert.equal(await shows(d), a.slug);
  // Taken off, with its DNS still pointing at Orbit and A's TXT still up.
  assert.equal((await a.off()).status, 204);
  ready(d);
  assert.equal((await b.get()).domain.live, false);
  assert.equal(await shows(d), 404);
  assert.equal([...cfNames.values()].some((h) => h.hostname === d), false);
});

test("proved for two hosts, the first keeps it until it's taken off there", async () => {
  const [a, b] = [await host(), await host()], d = "www.punch-three.com";
  for (const h of [a, b]) await h.set(d);
  await prove(a);
  await a.get();
  await prove(b);
  assert.match((await b.get()).domain.problem, /another Orbit host/);
  assert.equal([...cfNames.values()].filter((h) => h.hostname === d).length, 1);
  await a.off();
  await b.get();
  ready(d);
  assert.equal((await b.get()).domain.live, true);
  assert.equal(await shows(d), b.slug);
});

test("changing it takes the old one down; a lost answer from Cloudflare heals; the sweep moves it on alone", async () => {
  const h = await host();
  await h.set("www.punch-four.com");
  await prove(h);
  cfNames.set("cf-lost", { id: "cf-lost", hostname: "www.punch-four.com", status: "active", ssl: { status: "active" } }); // made, its answer lost
  await h.get();
  t.tick(16_000);
  await sweepDomains(t.db, cf, SECRET, t.now());
  assert.equal(await shows("www.punch-four.com"), h.slug);
  assert.equal((await h.set("club.punch-four.com")).body.domain.live, false);
  assert.equal(await shows("www.punch-four.com"), 404);
  assert.equal(cfNames.has("cf-lost"), false);
  assert.equal((await t.db.select().from(hostDomains).where(eq(hostDomains.hostId, h.id))).length, 1);
});

test("a live domain whose TXT has gone is let go: by the daily sweep, and at once for a new owner who proves it", async () => {
  const [a, b] = [await host(), await host()], d = "www.punch-six.com", at = `_orbit.${d}`;
  await a.set(d);
  await prove(a);
  await a.get();
  ready(d);
  await a.get();
  const day = async () => (t.tick(25 * 60 * 60_000), sweepDomains(t.db, cf, SECRET, t.now()));
  silent = true; // DNS not answering decides nothing
  await day();
  silent = false;
  assert.equal(await shows(d), a.slug);
  await b.set(d);
  dns.delete(at); // the domain is sold: A's TXT goes, B's comes
  await prove(b);
  await b.get(); // A's is let go
  assert.equal(await shows(d), 404);
  await b.get(); // B's is made
  ready(d);
  await b.get();
  assert.equal(await shows(d), b.slug);
  // Gone for a look, then back: nothing happens. Gone two days running: let go, and it heals alone when the TXT returns.
  const txt = dns.get(at)!;
  dns.delete(at);
  await day();
  assert.equal(await shows(d), b.slug);
  dns.set(at, txt);
  await day();
  dns.delete(at);
  await day();
  assert.equal(await shows(d), b.slug);
  await day();
  assert.equal(await shows(d), 404);
  assert.equal([...cfNames.values()].some((h) => h.hostname === d), false);
});

test("changed while Cloudflare is making it: its own hostname goes, one it only found stays", async () => {
  const h = await host();
  await h.set("www.punch-seven.com");
  await prove(h);
  during = () => h.set("www.punch-eight.com");
  await h.get();
  assert.equal([...cfNames.values()].some((x) => x.hostname === "www.punch-seven.com"), false);
  await prove(h);
  cfNames.set("cf-theirs", { id: "cf-theirs", hostname: "www.punch-eight.com", status: "active", ssl: { status: "active" } });
  during = () => h.set("www.punch-nine.com");
  await h.get();
  assert.equal(cfNames.has("cf-theirs"), true);
});

test("asked many times at once, or with the name changed back and forth, it looks once", async () => {
  const h = await host(), row = () => t.db.select().from(hostDomains).where(eq(hostDomains.hostId, h.id));
  await h.set("www.punch-ten.com");
  t.tick(16_000);
  looks = 0;
  const read = () => sweepDomains(t.db, cf, SECRET, t.now());
  const others = (await t.db.select().from(hostDomains)).length;
  await Promise.all([read(), read(), read()]);
  assert.ok(looks <= others, `${looks} looks for ${others} domains`);
  looks = 0;
  for (const d of ["www.punch-eleven.com", "www.punch-ten.com", "www.punch-twelve.com"]) {
    await h.set(d);
    await read();
  }
  assert.equal(looks, 0);
  assert.equal((await row())[0]!.domain, "www.punch-twelve.com");
  for (let i = 0; i < 3; i++) {
    await h.off();
    await h.set("www.punch-twelve.com");
    await read();
  }
  assert.equal(looks, 0);
});

test("one owner's many waiting domains don't hold up another's", async () => {
  const [many, one] = [await host(), await host()];
  const owner = (await t.db.select().from(hosts).where(eq(hosts.id, many.id)))[0]!;
  const { id: _, slug: __, ...like } = owner;
  const more = await t.db.insert(hosts).values(Array.from({ length: 60 }, (_, i) => ({ ...like, slug: `many-${i}` }))).returning({ id: hosts.id });
  const old = new Date(t.now() - 86_400_000);
  await t.db.insert(hostDomains).values(more.map((m, i) => ({ hostId: m.id, domain: `www.many-${i}.com`, checkedAt: old, createdAt: old })));
  await one.set("www.punch-one-only.com");
  t.tick(16_000);
  await sweepDomains(t.db, cf, SECRET, t.now());
  const [r] = await t.db.select().from(hostDomains).where(eq(hostDomains.hostId, one.id));
  assert.equal(r!.checkedAt!.getTime(), t.now());
});

test("refused: bare, Orbit's own and odd names; Cloudflare down says so and loses nothing; not another's Admin", async () => {
  const [h, other] = [await host(), await host()];
  for (const d of ["punch.com", "www.heyorbit.in", "heyorbit.in.evil.com", "www.heyorbit.info", "x.y.heyorbit.com", "1.2.3.4", "a..b.com", "-a.b.com", "www.b_c.com", "www.b.com/x", "www.b.com:80", "localhost", ""]) assert.equal((await h.set(d)).status, 400, d);
  await h.set("www.punch-five.com");
  await prove(h);
  await h.get();
  down = true;
  t.tick(16_000);
  assert.equal((await h.off()).status, 502);
  down = false;
  assert.equal((await h.get()).domain.name, "www.punch-five.com");
  assert.equal((await t.call("GET", `/hosts/${h.id}/domain`)).status, 401);
  assert.notEqual(other.id, h.id);
});

test("off without its keys: the page is told so, nothing can be set, and no domain opens", async () => {
  const off = await testApp();
  try {
    assert.equal((await off.call("GET", "/public/domains/www.punch-one.com")).status, 404);
  } finally {
    await off.close();
  }
});
