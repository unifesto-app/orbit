import { SITE } from "./app/site.ts";

// A host's own domain (WEB28, api/src/hosts/domains.ts): www.myclub.com opens that host's page, under its own address, and
// nothing else. Any other link leaves for the same page on heyorbit.in, so sign-in, booking and paying only ever run there,
// and no Orbit cookie is ever set on a domain that isn't Orbit's. proxy.ts asks; this decides, so domain.test.ts runs it.

/** The names this server answers to itself, as proxy.ts's matcher has them (Next reads the matcher as written, so it can't
 * import this; domain.test.ts holds the two together). In one group: Next puts ^ and $ round it as it stands, and without
 * the group "heyorbit.in.evil.com" counts as ours and gets the whole site, sign-in too. */
export const OURS = "(?:(?:www\\.)?heyorbit\\.in|localhost|.*\\.local(?:host)?|orbit-web|\\d+\\.\\d+\\.\\d+\\.\\d+)";
const bare = (host: string) => host.toLowerCase().replace(/:\d+$/, "");
export const isOurs = (host: string) => new RegExp(`^(?:${OURS})$`).test(bare(host));

// What a page is drawn with: Next's files and the icons.
const PARTS = /^\/(?:_next\/|icon\.svg$|apple-icon|favicon\.ico$)/;

/** Where a visit to someone's domain goes: null to draw it here, else the whole address to send it to (Next's proxy takes
 * no other). `slug`: the host whose live domain it is, null for no one's. */
export function domainMove(host: string, slug: string | null, path: string, search = ""): string | null {
  if (PARTS.test(path)) return null;
  if (slug && path === `/h/${slug}`) return null;
  if (slug && path === "/") return `https://${bare(host)}/h/${slug}`;
  return SITE + (path.startsWith("/") ? path : "/") + search;
}

// Whose a domain is, kept a minute. ponytail: a Map in this one server, emptied at 500.
const kept = new Map<string, { slug: string | null; until: number }>();
export async function slugOf(host: string, api: string, now = Date.now()): Promise<string | null> {
  const name = bare(host);
  const had = kept.get(name);
  if (had && had.until > now) return had.slug;
  const res = await fetch(`${api}/public/domains/${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (!res || (!res.ok && res.status !== 404)) return had?.slug ?? null; // no answer: what it last was
  const body = res.ok ? ((await res.json().catch(() => null)) as { slug?: unknown } | null) : null;
  const slug = typeof body?.slug === "string" ? body.slug : null;
  if (kept.size >= 500) kept.clear();
  kept.set(name, { slug, until: now + 60_000 });
  return slug;
}
