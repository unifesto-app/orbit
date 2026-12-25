import { createHmac } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { type DomainRecord, type HostDomain, OwnDomain, SetDomain } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { hostDomains, hosts } from "../db/schema.ts";
import { type Env, fail, invalid, parse, signedIn, taken } from "../http.ts";
import { changeable, teamOf } from "../roles/access.ts";

// A host's own domain (WEB28): www.myclub.com shows its page on heyorbit.in. The host adds two DNS records:
// 1. a TXT with this host's own code. The CNAME alone proves nothing: it's the same for every host, so a domain pointed
//    here, or left pointing here after its host took it off, could be claimed by any other and show their page.
// 2. a CNAME to Orbit's name, by which Cloudflare (custom hostnames, "Cloudflare for SaaS") makes the certificate and
//    sends the visits to the web server, which asks GET /public/domains/:domain whose it is (web/src/proxy.ts).
// Cloudflare hears of a name only once its TXT is right. Off, with no calls out, until server.ts has both
// CLOUDFLARE_ZONE_ID and CLOUDFLARE_DOMAINS_TOKEN (docs/context/web28-domains.md).
// Nothing but the host's page is ever shown on it: sign-in, booking and paying stay on heyorbit.in.

/** Where a host's CNAME points: a proxied name in Orbit's own zone. */
export const DOMAIN_TARGET = "domains.heyorbit.in";
const RECHECK = 15_000; // ms between reads of one that isn't live yet, however often the page asks
const RECHECK_LIVE = 60 * 60_000;

type Hostname = { id: string; hostname: string; status: string; ssl?: { status?: string; validation_errors?: { message?: string }[] }; verification_errors?: string[] };
export type Domains = ReturnType<typeof cloudflareDomains>;
type Row = typeof hostDomains.$inferSelect;

/** Cloudflare's custom hostnames for one zone. The token needs "SSL and Certificates Write" on that zone alone. */
export function cloudflareDomains({ zone, token, fetch: get = fetch, txt = resolveTxt }: { zone: string; token: string; fetch?: typeof fetch; txt?: (name: string) => Promise<string[][]> }) {
  const call = async (method: string, path = "", body?: unknown): Promise<Hostname | Hostname[] | "missing" | "there"> => {
    const res = await get(`https://api.cloudflare.com/client/v4/zones/${zone}/custom_hostnames${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return "missing";
    const out = (await res.json().catch(() => null)) as { success?: boolean; result?: Hostname | Hostname[]; errors?: { code: number }[] } | null;
    if (method === "POST" && out?.errors?.some((e) => e.code === 1406)) return "there";
    if (!res.ok || !out?.success || !out.result) throw new Error(`cloudflare ${method} ${res.status} ${out?.errors?.map((e) => e.code).join(",") ?? ""}`);
    return out.result;
  };
  return {
    /** Every TXT value at a name, none when there's no such name or DNS doesn't answer. */
    txt: async (name: string) => (await txt(name).catch(() => [])).map((parts) => parts.join("")),
    /** The custom hostname, made, or the one already there (an answer lost last time). */
    create: async (hostname: string) => {
      const made = await call("POST", "", { hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } });
      if (made !== "there") return made as Hostname;
      const found = (await call("GET", `?hostname=${encodeURIComponent(hostname)}`)) as Hostname[];
      const h = found.find((x) => x.hostname === hostname);
      if (!h) throw new Error("cloudflare has a hostname it doesn't list");
      return h;
    },
    read: async (id: string) => (await call("GET", `/${encodeURIComponent(id)}`)) as Hostname | "missing",
    remove: (id: string) => call("DELETE", `/${encodeURIComponent(id)}`),
  };
}

const isLive = (h: Hostname) => h.status === "active" && h.ssl?.status === "active";
// The host's code for a domain: from the server's secret, so there's nothing to store and nobody can work out another's.
const proofOf = (secret: string, r: Pick<Row, "hostId" | "domain">) => `orbit-host=${createHmac("sha256", secret).update(`domain:${r.hostId}:${r.domain}`).digest("hex").slice(0, 24)}`;
const proofAt = (domain: string) => `_orbit.${domain}`;

/** Moves a domain on as far as DNS and Cloudflare allow: its TXT, then the hostname at Cloudflare, then live. */
async function step(db: Db, cf: Domains, secret: string, row: Row, now: number): Promise<{ live: boolean; problem: string | null }> {
  const same = and(eq(hostDomains.hostId, row.hostId), eq(hostDomains.domain, row.domain)); // still the one it was read as
  const save = (set: Partial<Row>) => db.update(hostDomains).set({ checkedAt: new Date(now), ...set }).where(same).returning({ id: hostDomains.hostId });
  if (!row.cloudflareId) {
    if (!(await cf.txt(proofAt(row.domain))).includes(proofOf(secret, row))) {
      await save({});
      return { live: false, problem: null };
    }
    const h = await cf.create(row.domain);
    try {
      if (!(await save({ cloudflareId: h.id })).length) await cf.remove(h.id); // changed or taken off meanwhile
    } catch (e) {
      if (!taken(e)) throw e;
      await save({}); // another host holds the name; the hostname there is theirs, so it stays
      return { live: false, problem: "That domain is on another Orbit host. Take it off there first." };
    }
    return { live: false, problem: null };
  }
  const h = await cf.read(row.cloudflareId);
  if (h === "missing") {
    await save({ cloudflareId: null, liveAt: null }); // gone at Cloudflare: made again next time, on the same proof
    return { live: false, problem: null };
  }
  const live = isLive(h);
  await save({ liveAt: live ? (row.liveAt ?? new Date(now)) : null });
  const bad = !live && !!(h.ssl?.validation_errors?.length || h.verification_errors?.length);
  return { live, problem: bad ? "We can't see the CNAME yet. Check it, then give it up to an hour." : null };
}

type Deps = { db: Db; secret: string; now?: () => number; domains?: Domains };

export function domainRoutes({ db, secret, now = Date.now, domains: cf }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
  const off = (c: Context) => fail(c, 503, "domainsOff", "Your own domain isn't available yet.");
  const cantReach = (c: Context, e: unknown) => {
    console.error("[domains]", e instanceof Error ? e.message : e);
    return fail(c, 502, "domainService", "Couldn't reach the domain service. Try again in a minute.");
  };
  const admin = async (c: Context<Env>) => {
    const t = await teamOf(db, c.req.param("id")!, c.var.user.id);
    return t?.mine.role === "admin" ? t.host : null;
  };
  const mine = async (hostId: string) => (await db.select().from(hostDomains).where(eq(hostDomains.hostId, hostId)))[0];
  const show = (r: Row, live = !!r.liveAt, problem: string | null = null): HostDomain => {
    const records: DomainRecord[] = [
      { type: "TXT", name: proofAt(r.domain), value: proofOf(secret, r) },
      { type: "CNAME", name: r.domain, value: DOMAIN_TARGET },
    ];
    return { on: true, domain: { name: r.domain, live, records, problem } };
  };

  // GET /hosts/:id/domain: where it stands, looked at again (at most every 15 seconds until it's live, then hourly).
  app.get("/hosts/:id/domain", auth, async (c) => {
    const host = await admin(c);
    if (!host) return nothing(c);
    if (!cf) return c.json({ on: false, domain: null } satisfies HostDomain);
    const row = await mine(host.id);
    if (!row) return c.json({ on: true, domain: null } satisfies HostDomain);
    if (row.checkedAt && now() - row.checkedAt.getTime() < (row.liveAt ? RECHECK_LIVE : RECHECK)) return c.json(show(row));
    try {
      const s = await step(db, cf, secret, row, now());
      return c.json(show(row, s.live, s.problem));
    } catch (e) {
      return cantReach(c, e);
    }
  });

  // PUT /hosts/:id/domain {domain}: the host's one domain, replacing the last. Nothing is held until its TXT is right, so
  // anyone may ask for any name and it stops nobody.
  app.put("/hosts/:id/domain", auth, async (c) => {
    const host = await admin(c);
    if (!host) return nothing(c);
    if (!cf) return off(c);
    if (!changeable(host)) return fail(c, 409, "hostClosed", "This host can't be edited right now.");
    const b = await parse(c, SetDomain);
    if (!b) return fail(c, 400, "badDomain", "Use a name like www.myclub.com.");
    const had = await mine(host.id);
    if (had?.domain === b.domain) return c.json(show(had));
    try {
      if (had?.cloudflareId) await cf.remove(had.cloudflareId);
    } catch (e) {
      return cantReach(c, e);
    }
    const fresh = { domain: b.domain, cloudflareId: null, liveAt: null, checkedAt: null, createdAt: new Date(now()) };
    const [row] = await db.insert(hostDomains).values({ hostId: host.id, ...fresh }).onConflictDoUpdate({ target: hostDomains.hostId, set: fresh }).returning();
    return c.json(show(row!));
  });

  app.delete("/hosts/:id/domain", auth, async (c) => {
    const host = await admin(c);
    if (!host) return nothing(c);
    if (!cf) return off(c);
    const row = await mine(host.id);
    if (!row) return c.body(null, 204);
    try {
      if (row.cloudflareId) await cf.remove(row.cloudflareId); // gone there already is gone
    } catch (e) {
      return cantReach(c, e);
    }
    await db.delete(hostDomains).where(and(eq(hostDomains.hostId, row.hostId), eq(hostDomains.domain, row.domain)));
    return c.body(null, 204);
  });

  // GET /public/domains/:domain: whose page a live domain shows. 404 for any other, and for a host that isn't public and
  // live, so the web sends its visitors to heyorbit.in.
  app.get("/public/domains/:domain", async (c) => {
    const d = OwnDomain.safeParse(c.req.param("domain"));
    if (!d.success || !cf) return nothing(c);
    const [row] = await db
      .select({ slug: hosts.slug })
      .from(hostDomains)
      .innerJoin(hosts, eq(hosts.id, hostDomains.hostId))
      .where(and(eq(hostDomains.domain, d.data), isNotNull(hostDomains.liveAt), eq(hosts.status, "live"), eq(hosts.visibility, "public")));
    if (!row) return nothing(c);
    c.header("cache-control", "public, max-age=60");
    return c.json(row);
  });

  return app;
}

/** Run every 10 minutes (server.ts): a domain whose DNS has caught up goes live with nobody on the page. Those asked for
 * in the last 30 days, the longest unchecked first. */
export async function sweepDomains(db: Db, cf: Domains, secret: string, now: number) {
  const rows = await db.select().from(hostDomains).where(and(isNull(hostDomains.liveAt), gt(hostDomains.createdAt, new Date(now - 30 * 86_400_000)))).orderBy(sql`${hostDomains.checkedAt} asc nulls first`).limit(50);
  for (const row of rows) await step(db, cf, secret, row, now).catch((e) => console.error("[domains]", e instanceof Error ? e.message : e));
}
