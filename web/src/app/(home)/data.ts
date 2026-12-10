import type { PlaceCard, PublicSlots } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { API_URL } from "../api";
import { rotate, venueRow } from "./slots";

// Home's reads, kept a minute like kept() in (site)/page.tsx and for the same reason: so the lists are part of the page
// Next prerenders. The clock is read in here too: Date.now() in a prerendered component fails the build, or makes the
// page stream its lists, and the page jumps (PageSpeed: layout shift 0.236). The reads (W4, W5) go in one
// Promise.allSettled, so a failed read empties only its own section.
export async function homeData() {
  "use cache";
  // Each value is at Next's limit for prerendering (kept()'s comment).
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  const [play] = await Promise.allSettled([playRead(now)]);
  return { now, play: play.status === "fulfilled" ? play.value : [] };
}

/** A Home read; a failure is logged and thrown. */
async function get<B>(path: string): Promise<B> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return (await res.json()) as B;
  } catch (reason) {
    console.error(`Home: ${path} failed`, reason);
    throw reason;
  }
}

// Play by the hour (W5): today's 6 of every venue (A to Z, all of India), each with its next free 1-hour starts (else
// its next day's), the 3 soonest kept. A venue that fails to read drops out on its own.
// ponytail: 6 probed and one extra day each, so a day whose 6 are all full or shut shows no Play, and a venue full today
// and shut tomorrow drops out; probe more, or add a "next free start" read to the API, if that shows.
async function playRead(now: number) {
  const { places } = await get<{ places: PlaceCard[] }>("/public/places");
  const venues = await Promise.all(
    rotate(places, now).map((p) => venueRow(p, (q) => get<PublicSlots>(`/public/venues/${p.id}/slots${q}`), now).catch(() => null)),
  );
  return venues
    .filter((v) => v !== null)
    .sort((a, b) => Date.parse(a.starts[0]!) - Date.parse(b.starts[0]!))
    .slice(0, 3);
}
