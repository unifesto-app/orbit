import type { BigEvent } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { API_URL } from "../api";

// Home's reads, kept a minute like kept() in (site)/page.tsx and for the same reason: so the lists are part of the page
// Next prerenders. The clock is read in here too: Date.now() in a prerendered component fails the build, or makes the
// page stream its lists, and the page jumps (PageSpeed: layout shift 0.236). The reads (W4, W5, W8) go in one
// Promise.allSettled, so a failed read empties only its own section.
export async function homeData() {
  "use cache";
  // Each value is at Next's limit for prerendering (kept()'s comment).
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  const [big] = await Promise.allSettled([read("/public/big", (r: { events?: BigEvent[] }) => r.events ?? [])]);
  return { now, big: settled(big, [] as BigEvent[]) };
}

/** A Home read and its shaping; a failure is logged and rejects, for allSettled. */
async function read<B, T>(path: string, shape: (body: B) => T): Promise<T> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return shape((await res.json()) as B);
  } catch (reason) {
    console.error(`Home: ${path} failed`, reason);
    throw reason;
  }
}

const settled = <T>(r: PromiseSettledResult<T>, empty: T) => (r.status === "fulfilled" ? r.value : empty);
