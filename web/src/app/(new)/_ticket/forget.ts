// The tickets kept on this device to show without signal (keep.ts), and taking them off it: when someone signs out or in,
// here or on any page, and when the one who kept them turns out to be signed out. On its own, as pages with no ticket use it.

/** Where the copies are: the browser's own Cache Storage, apart from everything else the site keeps. */
export const BOX = "orbit-ticket-v1";
/** The page that draws them, with its scripts, styles and fonts. Nobody's ticket is in it. */
export const PAGE = "orbit-ticket-page-v1";
/** Written beside a copy: whether whoever opened it was signed in, and when the door closes. */
export const MINE = "x-in";
export const UNTIL = "x-until";

/** Takes them all away, or only the ones kept by someone signed in. Never fails, and never holds up what comes after it. */
export async function forgetTickets(only?: "mine"): Promise<void> {
  const work = async () => {
    if (!only) return void (await caches.delete(BOX));
    if (!(await caches.has(BOX))) return;
    const box = await caches.open(BOX);
    for (const copy of await box.keys()) if ((await box.match(copy))?.headers.get(MINE) === "1") await box.delete(copy);
  };
  // No storage here, or none allowed: there's nothing to take away
  if (typeof caches === "undefined") return;
  await Promise.race([work().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
}
