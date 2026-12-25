import { readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { onView } from "../../(home)/explore/explore";
import { readEvent } from "../../(home)/event/[slug]/event";
import { readHost } from "../../(home)/h/[slug]/host";
import { readPerson } from "../../(home)/p/[id]/person";
import { API_URL } from "../../api";
import { drawEvent, drawExplore, drawHost, drawPerson } from "../draw";
import { type Answer, cacheControl, type EventShare, eventShare, exploreAt, type ExploreShare, exploreShare, type HostShare, hostShare, mediaKey, type PersonShare, personShare } from "../rules";

// A page's link-preview image, the address its og:image names: /share/event/<slug>/<version>.jpg (plan NB25 WZ3),
// /share/host/<slug>/<version>.jpg (WZ4), /share/person/<id>/<version>.jpg (WZ5) or
// /share/explore/<kind or all>/<city or all>/<version>.jpg (WZ6). Whatever is asked, the answer comes
// within 4 s: the site's own image when it can't be read in time. Old links it has had move to its
// current one (308, as its page); a draft, private or unknown one is 404.

/** The last 200 drawn, by their current path; two asks at once share one drawing. */
const KEEP = 200;
const kept = new Map<string, Promise<{ jpeg: Buffer; whole: boolean }>>();

// Only a picture the API itself serves is fetched, never any address from event or host data: one under its public
// /media (production's, or this server's API's locally) for an event's or a host's file, read straight from the API on
// the box's network.
const MEDIA = ["https://api.heyorbit.in/media/", `${API_URL}/media/`];
async function picture(url: string): Promise<Buffer | null> {
  const key = mediaKey(url, MEDIA);
  if (!key) return null;
  try {
    const res = await fetch(`${API_URL}/media/${key}`, { signal: AbortSignal.timeout(1500), redirect: "error" });
    return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** The image, and whether it is all there: one without a picture it should have isn't kept, so the next ask tries again. */
async function render(share: EventShare) {
  const bytes = share.picture && (await picture(share.picture.url));
  if (bytes) {
    try {
      return { jpeg: await drawEvent(share, bytes), whole: true };
    } catch {} // bytes sharp can't read: drawn without them
  }
  return { jpeg: await drawEvent(share, null), whole: !share.picture };
}

async function renderHost(share: HostShare) {
  const [logo, banner] = await Promise.all([share.logo && picture(share.logo), share.banner && picture(share.banner)]);
  return drawHost(share, logo || null, banner || null);
}

async function renderExplore(share: ExploreShare) {
  const d = await drawExplore(share, await Promise.all(share.pictures.map((p) => picture(p.url))));
  return d ?? { jpeg: await siteImage(), whole: false }; // none could be read
}

function drawn(share: EventShare | HostShare | PersonShare | ExploreShare, draw: () => Promise<{ jpeg: Buffer; whole: boolean }>) {
  let p = kept.get(share.path);
  if (!p) {
    const mine = (p = draw());
    kept.set(share.path, mine);
    if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
    const drop = () => kept.get(share.path) === mine && kept.delete(share.path);
    mine.then((d) => d.whole || drop(), drop);
  }
  return p;
}

let site: Promise<Buffer> | undefined;
const siteImage = () => (site ??= readFile(path.join(process.cwd(), "src", "app", "opengraph-image.png")).then((png) => sharp(png).jpeg({ quality: 82, mozjpeg: true }).toBuffer()).catch((err) => ((site = undefined), Promise.reject(err))));

const image = (jpeg: Buffer, a: Answer) =>
  new Response(new Uint8Array(jpeg), { headers: { "content-type": "image/jpeg", "content-length": String(jpeg.length), "cache-control": cacheControl(a) } });
const missing = () => new Response(null, { status: 404, headers: { "cache-control": "no-store" } });

const current = (share: { path: string }, d: { whole: boolean }, version: string): Answer =>
  !d.whole ? "noPicture" : share.path.endsWith(`/${version}.jpg`) ? "current" : "old";

async function answer(slug: string, version: string): Promise<Response | null> {
  const e = await readEvent(slug);
  if (e === "missing") return missing();
  if (!e) return null;
  if (e.slug !== slug) return new Response(null, { status: 308, headers: { location: `/share/event/${e.slug}/${version}.jpg`, "cache-control": cacheControl("old") } });
  if (e.status === "cancelled") return image(await siteImage(), "cancelled");
  const share = eventShare(e);
  const d = await drawn(share, () => render(share));
  return image(d.jpeg, current(share, d, version));
}

async function answerHost(slug: string, version: string): Promise<Response | null> {
  const r = await readHost(slug);
  if (r === "missing") return missing();
  if (!r) return null;
  if (r.slug !== slug) return new Response(null, { status: 308, headers: { location: `/share/host/${r.slug}/${version}.jpg`, "cache-control": cacheControl("old") } });
  const share = hostShare(r);
  // A name the fonts can't draw (Hindi, Telugu…): the site's own image, as its page names (plan NB25 Q1).
  if (!share.words.name) return image(await siteImage(), "cancelled");
  const d = await drawn(share, () => renderHost(share));
  return image(d.jpeg, current(share, d, version));
}

async function answerPerson(id: string, version: string): Promise<Response | null> {
  const p = await readPerson(id);
  if (p === "missing") return missing();
  if (!p) return null;
  if (p.id !== id) return new Response(null, { status: 308, headers: { location: `/share/person/${p.id}/${version}.jpg`, "cache-control": cacheControl("old") } });
  const share = personShare(p);
  if (!share.words.name) return image(await siteImage(), "cancelled"); // as a host's
  const d = await drawn(share, async () => ({ jpeg: await drawPerson(share), whole: true }));
  return image(d.jpeg, current(share, d, version));
}

async function answerExplore(kind: string, city: string, version: string): Promise<Response | null> {
  const view = exploreAt(kind, city);
  if (!view) return missing();
  const events = await onView(view);
  if (!events) return null;
  const share = exploreShare(view, events);
  if (!share) return image(await siteImage(), "cancelled"); // nothing on with a picture, as its page names
  const d = await drawn(share, () => renderExplore(share));
  return image(d.jpeg, current(share, d, version));
}

const ANSWERS = new Map([["event", answer], ["host", answerHost], ["person", answerPerson]]);

export async function GET(_req: Request, { params }: RouteContext<"/share/[...path]">) {
  const path = (await params).path;
  const city = path[0] === "explore" ? path.splice(2, 1)[0] : "";
  const [kind, slug, file, ...rest] = path;
  const version = file?.match(/^([0-9a-f]{10})\.jpg$/)?.[1];
  const ask = kind === "explore" && city ? (s: string, v: string) => answerExplore(s, city, v) : ANSWERS.get(kind!);
  if (!ask || !slug || !version || rest.length) return missing();
  const res = await Promise.race([ask(slug, version).catch(() => null), sleep(4000, null)]);
  return res ?? image(await siteImage(), "fallback");
}
