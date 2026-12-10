import { cacheLife } from "next/cache";

// Home's reads, kept a minute like kept() in (site)/page.tsx and for the same reason: so the lists are part of the page
// Next prerenders. The clock is read in here too: Date.now() in a prerendered component fails the build, or makes the
// page stream its lists, and the page jumps (PageSpeed: layout shift 0.236). The reads (W4, W5) go in one
// Promise.allSettled, so a failed read empties only its own section.
export async function homeData() {
  "use cache";
  // Each value is at Next's limit for prerendering (kept()'s comment).
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  const now = Date.now();
  return { now };
}
