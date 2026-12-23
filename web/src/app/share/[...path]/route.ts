import { readFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import { readEvent } from "../../(home)/event/[slug]/event";
import { API_URL } from "../../api";
import { drawEvent } from "../draw";
import { type Answer, cacheControl, type EventShare, eventShare, mediaKey } from "../rules";

// An event's link-preview image, /share/event/<slug>/<version>.jpg (plan NB25 WZ3), the address its page's og:image
// names. Whatever is asked, the answer comes within 4 s: the site's own image when the event can't be read in time.
// Old links the event has had move to its current one (308, as its page); a draft or unknown one is 404.

/** The last 200 drawn, by their current path; two asks at once share one drawing. */
const KEEP = 200;
const kept = new Map<string, Promise<{ jpeg: Buffer; whole: boolean }>>();

// Only a picture the API itself serves is fetched, never any address from event data: one under its public /media
// (production's, or this server's API's locally) for an event's file, read straight from the API on the box's network.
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

/** The image, and whether it is all there: one without the picture it should have isn't kept, so the next ask tries again. */
async function render(share: EventShare) {
  const bytes = share.picture && (await picture(share.picture.url));
  if (bytes) {
    try {
      return { jpeg: await drawEvent(share, bytes), whole: true };
    } catch {} // bytes sharp can't read: drawn without them
  }
  return { jpeg: await drawEvent(share, null), whole: !share.picture };
}

function drawn(share: EventShare) {
  let p = kept.get(share.path);
  if (!p) {
    const mine = (p = render(share));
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

async function answer(slug: string, version: string): Promise<Response | null> {
  const e = await readEvent(slug);
  if (e === "missing") return missing();
  if (!e) return null;
  if (e.slug !== slug) return new Response(null, { status: 308, headers: { location: `/share/event/${e.slug}/${version}.jpg`, "cache-control": cacheControl("old") } });
  if (e.status === "cancelled") return image(await siteImage(), "cancelled");
  const share = eventShare(e);
  const d = await drawn(share);
  return image(d.jpeg, !d.whole ? "noPicture" : share.path.endsWith(`/${version}.jpg`) ? "current" : "old");
}

export async function GET(_req: Request, { params }: RouteContext<"/share/[...path]">) {
  const [kind, slug, file, ...rest] = (await params).path;
  const version = file?.match(/^([0-9a-f]{10})\.jpg$/)?.[1];
  if (kind !== "event" || !slug || !version || rest.length) return missing();
  const res = await Promise.race([answer(slug, version).catch(() => null), sleep(4000, null)]);
  return res ?? image(await siteImage(), "fallback");
}
