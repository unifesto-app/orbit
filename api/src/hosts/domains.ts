import { createHmac } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { and, eq, gt, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { type Context, Hono } from "hono";
import { type DomainRecord, type HostDomain, OwnDomain, SetDomain } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { hostDomains, hosts } from "../db/schema.ts";
import { type Env, fail, parse, signedIn, taken, type Tx } from "../http.ts";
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
const RECHECK_SWEEP = 24 * 60 * 60_000; // a live one's proof, looked at with nobody on the page
const GONE_FOR = 20 * 60 * 60_000; // how long a TXT stays gone before its domain is let go: a nameserver move isn't a sale
const dns = new Resolver({ timeout: 2_000, tries: 2 });

type Hostname = { id: string; hostname: string; status: string; ssl?: { status?: string; validation_errors?: { message?: string }[] }; verification_errors?: string[] };
export type Domains = ReturnType<typeof cloudflareDomains>;
type Row = typeof hostDomains.$inferSelect;

/** Cloudflare's custom hostnames for one zone. The token needs "SSL and Certificates Write" on that zone alone. */
export function cloudflareDomains({ zone, token, fetch: get = fetch, txt = (name) => dns.resolveTxt(name) }: { zone: string; token: string; fetch?: typeof fetch; txt?: (name: string) => Promise<string[][]> }) {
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
    /** Every TXT value at a name: none when DNS says there are none, null when it didn't answer. */
    txt: async (name: string): Promise<string[] | null> => {
      try {
        return (await txt(name)).map((parts) => parts.join(""));
      } catch (e) {
        return ["ENOTFOUND", "ENODATA"].includes((e as { code?: string }).code ?? "") ? [] : null;
      }
    },
    /** The custom hostname: `made` now, or already there (an answer lost last time, or another host's). */
    create: async (hostname: string): Promise<{ h: Hostname; made: boolean }> => {
      const made = await call("POST", "", { hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } });
      if (made !== "there") return { h: made as Hostname, made: true };
      const found = (await call("GET", `?hostname=${encodeURIComponent(hostname)}`)) as Hostname[];
      const h = found.find((x) => x.hostname === hostname);
      if (!h) throw new Error("cloudflare has a hostname it doesn't list");
      return { h, made: false };
    },
    read: async (id: string) => (await call("GET", `/${encodeURIComponent(id)}`)) as Hostname | "missing",
    remove: (id: string) => call("DELETE", `/${encodeURIComponent(id)}`),
  };
}

const isLive = (h: Hostname) => h.status === "active" && h.ssl?.status === "active";
// The host's code for a domain: from the server's secret, so there's nothing to store and nobody can work out another's.
const proofOf = (secret: string, r: Pick<Row, "hostId" | "domain">) => `orbit-host=${createHmac("sha256", secret).update(`domain:${r.hostId}:${r.domain}`).digest("hex").slice(0, 24)}`;
const proofAt = (domain: string) => `_orbit.${domain}`;

/** Whether a host's TXT is there; null when DNS didn't answer, which decides nothing. */
const proved = async (cf: Domains, secret: string, r: Pick<Row, "hostId" | "domain">) => (await cf.txt(proofAt(r.domain)))?.includes(proofOf(secret, r)) ?? null;
// The row as it was read: any change since (another domain, taken off, moved on by another step) and nothing is written.
const asRead = (r: Row) => and(eq(hostDomains.hostId, r.hostId), eq(hostDomains.domain, r.domain), eq(hostDomains.createdAt, r.createdAt), r.cloudflareId ? eq(hostDomains.cloudflareId, r.cloudflareId) : isNull(hostDomains.cloudflareId));

/** Lets a domain go whose TXT is gone: at once for a `rival` who has proved it, else once it's been gone most of a day.
 * False while it's kept, as it is when DNS doesn't answer. Let go, it's waiting afresh: the sweep looks for 30 more days. */
async function release(db: Db, cf: Domains, secret: string, row: Row, now: number, rival = false): Promise<boolean> {
  const there = await proved(cf, secret, row);
  if (there === null) return false;
  if (there || (!rival && !(row.missedAt && now - row.missedAt.getTime() >= GONE_FOR))) {
    const missedAt = there ? null : (row.missedAt ?? new Date(now));
    if (missedAt !== row.missedAt) await db.update(hostDomains).set({ missedAt }).where(asRead(row));
    return false;
  }
  await cf.remove(row.cloudflareId!);
  await db.update(hostDomains).set({ cloudflareId: null, liveAt: null, missedAt: null, createdAt: new Date(now) }).where(asRead(row));
  return true;
}

/** Moves a domain on as far as DNS and Cloudflare allow: its TXT, then the hostname at Cloudflare, then live. The TXT must
 * stay: a domain whose proof has gone is let go. Its caller has claimed this look (`claim`). */
async function step(db: Db, cf: Domains, secret: string, row: Row, now: number): Promise<{ live: boolean; problem: string | null }> {
  const waiting = { live: false, problem: null };
  if (!row.cloudflareId) {
    if (!(await proved(cf, secret, row))) return waiting;
    // Held by another host whose TXT is gone: theirs goes, and this one's is made at the next look.
    const [holder] = await db.select().from(hostDomains).where(and(eq(hostDomains.domain, row.domain), ne(hostDomains.hostId, row.hostId), isNotNull(hostDomains.cloudflareId)));
    if (holder) return (await release(db, cf, secret, holder, now, true)) ? waiting : { live: false, problem: "That domain is on another Orbit host. Remove its other orbit-host record, or take it off there." };
    const { h, made } = await cf.create(row.domain);
    try {
      const kept = await db.update(hostDomains).set({ cloudflareId: h.id, missedAt: null }).where(asRead(row)).returning({ id: hostDomains.hostId });
      if (!kept.length && made) await cf.remove(h.id); // changed or taken off meanwhile; never one this didn't make
    } catch (e) {
      if (!taken(e)) throw e; // another host's step got there first: the hostname is theirs
    }
    return waiting;
  }
  if (await release(db, cf, secret, row, now)) return waiting;
  const h = await cf.read(row.cloudflareId);
  const live = h !== "missing" && isLive(h);
  // Gone at Cloudflare: made again next time, on the same proof.
  await db.update(hostDomains).set(h === "missing" ? { cloudflareId: null, liveAt: null, missedAt: null } : { liveAt: live ? (row.liveAt ?? new Date(now)) : null }).where(asRead(row));
  const bad = h !== "missing" && !live && !!(h.ssl?.validation_errors?.length || h.verification_errors?.length);
  return { live, problem: bad ? "We can't see the CNAME yet. Check it, then give it up to an hour." : null };
}

/** The right to look a domain up now: one caller gets it, however many ask at once, and not again for a while. */
const claim = async (db: Db, hostId: string, now: number): Promise<Row | undefined> =>
  (
    await db
      .update(hostDomains)
      .set({ checkedAt: new Date(now) })
      .where(
        and(
          eq(hostDomains.hostId, hostId),
          or(
            isNull(hostDomains.checkedAt),
            and(isNull(hostDomains.liveAt), lte(hostDomains.checkedAt, new Date(now - RECHECK))),
            lte(hostDomains.checkedAt, new Date(now - RECHECK_LIVE)),
          ),
        ),
      )
      .returning()
  )[0];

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
  // Held through the call to Cloudflare, so a look going on at the same time can't leave a hostname there with no row.
  const lock = async (tx: Tx, hostId: string) => (await tx.select().from(hostDomains).where(eq(hostDomains.hostId, hostId)).for("update"))[0];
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
    const row = (await claim(db, host.id, now())) ?? null;
    if (!row) {
      const cur = await mine(host.id); // none, or looked at just now
      return c.json(cur ? show(cur) : ({ on: true, domain: null } satisfies HostDomain));
    }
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
    try {
      const row = await db.transaction(async (tx) => {
        const had = await lock(tx, host.id);
        if (had?.domain === b.domain) return had;
        if (had?.cloudflareId) await cf.remove(had.cloudflareId);
        // The last look's time stays, and a new one counts as looked at now, so neither changing the name nor taking it off
        // and adding it again is a way round the wait between looks.
        const fresh = { domain: b.domain, cloudflareId: null, liveAt: null, missedAt: null, checkedAt: had?.checkedAt ?? new Date(now()), createdAt: new Date(now()) };
        return (await tx.insert(hostDomains).values({ hostId: host.id, ...fresh }).onConflictDoUpdate({ target: hostDomains.hostId, set: fresh }).returning())[0]!;
      });
      return c.json(show(row));
    } catch (e) {
      return cantReach(c, e);
    }
  });

  app.delete("/hosts/:id/domain", auth, async (c) => {
    const host = await admin(c);
    if (!host) return nothing(c);
    if (!cf) return off(c);
    try {
      await db.transaction(async (tx) => {
        const row = await lock(tx, host.id);
        if (row?.cloudflareId) await cf.remove(row.cloudflareId); // gone there already is gone
        if (row) await tx.delete(hostDomains).where(eq(hostDomains.hostId, host.id));
      });
    } catch (e) {
      return cantReach(c, e);
    }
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
      .where(and(eq(hostDomains.domain, d.data), isNotNull(hostDomains.cloudflareId), isNotNull(hostDomains.liveAt), eq(hosts.status, "live"), eq(hosts.visibility, "public")));
    if (!row) return nothing(c);
    c.header("cache-control", "public, max-age=60");
    return c.json(row);
  });

  return app;
}

/** Run every 10 minutes (server.ts): a domain whose DNS has caught up goes live with nobody on the page, and a live one's
 * proof is looked at once a day. Waiting ones for 30 days, several at a time: every owner's longest unchecked first, then
 * everyone's second, so one with many holds up nobody. ponytail: a host deleted outright leaves its hostname at
 * Cloudflare; hosts are archived, not deleted. */
export async function sweepDomains(db: Db, cf: Domains, secret: string, now: number) {
  const due = or(and(isNull(hostDomains.liveAt), gt(hostDomains.createdAt, new Date(now - 30 * 86_400_000))), and(isNotNull(hostDomains.liveAt), lte(hostDomains.checkedAt, new Date(now - RECHECK_SWEEP))));
  const rows = await db.select({ hostId: hostDomains.hostId }).from(hostDomains).innerJoin(hosts, eq(hosts.id, hostDomains.hostId)).where(due).orderBy(sql`row_number() over (partition by ${hosts.ownerId} order by ${hostDomains.checkedAt} nulls first)`, sql`${hostDomains.checkedAt} asc nulls first`).limit(50);
  for (let i = 0; i < rows.length; i += 5)
    await Promise.all(
      rows.slice(i, i + 5).map(async ({ hostId }) => {
        try {
          const row = await claim(db, hostId, now);
          if (row) await step(db, cf, secret, row, now);
        } catch (e) {
          console.error("[domains]", e instanceof Error ? e.message : e);
        }
      }),
    );
}
