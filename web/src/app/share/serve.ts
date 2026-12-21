import { readFile } from "node:fs/promises";
import path from "node:path";
import { type EventCard, EventSlug, HostSlug, type PublicEvent, type PublicHost, type PublicPerson } from "@orbit/contract";
import sharp from "sharp";
import { isId } from "../../session.ts";
import { query } from "../(home)/explore/params.ts";
import { API_URL } from "../api.ts";
import { drawEvent, drawExplore, drawHost, drawPerson } from "./draw.ts";
import { CACHE, eventShare, exploreShare, hostShare, mediaPath, personShare, versionOf, type View, viewNamed } from "./rules.ts";

// Answers /share/<kind>/<key>/<version>.jpg (plan NB25 WZ3; share/[...path]/route.ts passes the path in): reads what the
// page reads, draws it, and says how long it may be kept. Kept apart from the route so share.test.ts runs it on Node.
//
// - Unknown slug or id: 404. An old slug: 308 to the current image, as its page moves.
// - The API can't be read, or 4 s pass: the site default, 200, not kept.
// - A picture can't be read (1.5 s, uploads only): drawn without it, kept a minute, not in memory.
// - Otherwise the image: a year at its current address, 5 minutes at an old one (today's image).
// The last 200 images (about 10 MB) stay in memory, and two crawlers asking at once share one drawing.

/** What a kind's read found: its drawing and the pictures it needs (null for none in that place), the site default (a
 * cancelled event), moved, missing, or unread. */
export type Drawing<S> = { share: S; path: string; pictures: (string | null)[] };
export type Found<S> = Drawing<S> | { moved: string } | "default" | "missing" | "failed";

export type Kind<S> = {
  read(key: string): Promise<Found<S>>;
  /** Draws with each picture's bytes in the read's order, null where there's none or it couldn't be read. Throws on
   * bytes sharp can't read, so it can be drawn again without them. */
  draw(share: S, pictures: (Buffer | null)[]): Promise<Buffer>;
};

const READ_MS = 3000, PICTURE_MS = 1500, ANSWER_MS = 4000, KEEP = 200;

const get = (p: string, ms: number) => fetch(`${API_URL}${p}`, { signal: AbortSignal.timeout(ms) }).catch(() => null);

/** A public read: the parsed body, "missing" on a 404, or null when it can't be read. */
export async function read<T>(p: string): Promise<T | "missing" | null> {
  const res = await get(p, READ_MS);
  if (res?.status === 404) return "missing";
  return res?.ok ? ((await res.json().catch(() => null)) as T | null) : null;
}

export const event: Kind<ReturnType<typeof eventShare>> = {
  async read(slug) {
    if (!EventSlug.safeParse(slug).success) return "missing";
    const e = await read<PublicEvent>(`/public/events/${slug}`);
    if (e === "missing") return "missing";
    if (!e) return "failed";
    const share = eventShare(e);
    if (e.slug !== slug) return { moved: share.path };
    // A cancelled event's card would show a date and price as if it were on (Q2): the site's own image.
    if (e.status === "cancelled") return "default";
    return { share, path: share.path, pictures: [share.picture?.url ?? null] };
  },
  draw: (share, [picture]) => drawEvent(share, picture ?? null),
};

export const host: Kind<ReturnType<typeof hostShare>> = {
  async read(slug) {
    if (!HostSlug.safeParse(slug).success) return "missing";
    const h = await read<PublicHost>(`/public/hosts/${slug}`);
    if (h === "missing") return "missing";
    if (!h) return "failed";
    const share = hostShare(h);
    if (h.slug !== slug) return { moved: share.path };
    return { share, path: share.path, pictures: [share.logo, share.banner] };
  },
  draw: drawHost,
};

export const person: Kind<NonNullable<ReturnType<typeof personShare>>> = {
  async read(id) {
    if (!isId(id)) return "missing";
    const p = await read<PublicPerson>(`/public/people/${id.toLowerCase()}`);
    if (p === "missing") return "missing";
    if (!p) return "failed";
    const share = personShare(p);
    // A name the fonts can't draw: the site's own image (Q1), as the page names.
    if (!share) return "default";
    if (p.id !== id) return { moved: share.path };
    return { share, path: share.path, pictures: [] };
  },
  draw: (share) => drawPerson(share),
};

/** A view's events, as its page reads them: the search with a category, else the city's This weekend (explore/data.ts). */
export const viewRead = (v: View) => (v.category ? `/public/search?${query(v)}` : `/public/search?when=weekend&in=${encodeURIComponent(v.in!)}`);

export const explore: Kind<NonNullable<ReturnType<typeof exploreShare>>> = {
  async read(key) {
    const v = viewNamed(key);
    if (!v) return "missing";
    const r = await read<{ events?: EventCard[] }>(viewRead(v));
    if (!r || r === "missing") return "failed";
    // No pictures: the site's own image, as plain /explore has.
    const share = exploreShare(v, r.events ?? []);
    if (!share) return "default";
    return { share, path: share.path, pictures: share.slots.map((s) => s.url) };
  },
  draw: drawExplore,
};

export const KINDS: Record<string, Kind<unknown>> = { event, host, person, explore };

// The site's own image, app/opengraph-image.png, as JPEG once: every answer here is a .jpg.
let site: Promise<Buffer> | undefined;
const siteImage = () =>
  (site ??= readFile(path.join(process.cwd(), "src", "app", "opengraph-image.png"))
    .then((png) => sharp(png).jpeg({ quality: 82, mozjpeg: true }).toBuffer())
    .catch((err) => ((site = undefined), Promise.reject(err))));

// Least recently used first: a hit moves to the end.
const memory = new Map<string, Buffer>();
const drawing = new Map<string, Promise<{ jpg: Buffer; kept: boolean }>>();

/** Forgets every image in memory (tests). */
export const forget = () => memory.clear();

async function picture(url: string): Promise<Buffer | null> {
  const p = mediaPath(url);
  const res = p ? await get(p, PICTURE_MS) : null;
  const bytes = res?.ok ? await res.arrayBuffer().catch(() => null) : null;
  return bytes?.byteLength ? Buffer.from(bytes) : null;
}

function draw<S>(kind: Kind<S>, f: Drawing<S>) {
  const hit = memory.get(f.path);
  if (hit) {
    memory.delete(f.path);
    memory.set(f.path, hit);
    return Promise.resolve({ jpg: hit, kept: true });
  }
  let job = drawing.get(f.path);
  if (!job) {
    job = (async () => {
      const bytes = await Promise.all(f.pictures.map((url) => (url ? picture(url) : null)));
      let kept = bytes.every((b, i) => b || !f.pictures[i]);
      let jpg: Buffer;
      try {
        jpg = await kind.draw(f.share, bytes);
      } catch (err) {
        if (!bytes.some(Boolean)) throw err;
        // Bytes sharp can't read: drawn again without any.
        jpg = await kind.draw(f.share, bytes.map(() => null));
        kept = false;
      }
      if (kept) {
        memory.set(f.path, jpg);
        if (memory.size > KEEP) memory.delete(memory.keys().next().value!);
      }
      return { jpg, kept };
    })().finally(() => drawing.delete(f.path));
    drawing.set(f.path, job);
  }
  return job;
}

const jpeg = (jpg: Buffer, cache: string) =>
  new Response(new Uint8Array(jpg), {
    headers: { "content-type": "image/jpeg", "cache-control": cache, "content-length": String(jpg.length), "x-content-type-options": "nosniff" },
  });
const missing = () => new Response("There's nothing here.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=60" } });

async function answer(kinds: Record<string, Kind<unknown>>, parts: string[]): Promise<Response> {
  const [name, key, file] = parts;
  const kind = parts.length === 3 && Object.hasOwn(kinds, name!) ? kinds[name!] : undefined;
  const version = file ? versionOf(file) : null;
  if (!kind || !version) return missing();
  const found = await kind.read(key!);
  if (found === "missing") return missing();
  if (found === "failed") return jpeg(await siteImage(), CACHE.fallback);
  if (found === "default") return jpeg(await siteImage(), CACHE.old);
  if ("moved" in found) return new Response(null, { status: 308, headers: { location: found.moved, "cache-control": CACHE.old } });
  const { jpg, kept } = await draw(kind, found);
  return jpeg(jpg, !kept ? CACHE.noPicture : found.path.endsWith(`/${version}.jpg`) ? CACHE.current : CACHE.old);
}

/** The answer for a /share/… path's parts, within 4 s: past that, or if drawing fails, the site default, not kept. */
export async function serve(parts: string[], kinds = KINDS): Promise<Response> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((r) => (timer = setTimeout(() => r(null), ANSWER_MS)));
  try {
    const res = await Promise.race([
      answer(kinds, parts).catch((err) => (console.error("[share] couldn't draw", parts.join("/"), err), null)),
      late,
    ]);
    return res ?? jpeg(await siteImage(), CACHE.fallback);
  } finally {
    clearTimeout(timer);
  }
}
