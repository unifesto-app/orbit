// The tickets kept on this device to show without signal (keep.ts), and taking them off it: when someone signs out or in,
// here or on any page, and when the one who kept them turns out to be signed out. On its own, as pages with no ticket use it.

/** Where the copies are: the browser's own Cache Storage, apart from everything else the site keeps. */
export const BOX = "orbit-ticket-v1";
/** The page that draws them, with its scripts, styles and fonts. Nobody's ticket is in it. */
export const PAGE = "orbit-ticket-page-v1";
/** Written beside a copy: whether whoever opened it was signed in, and when the door closes. */
export const MINE = "x-in";
export const UNTIL = "x-until";

// When they were last taken away: all of them, and those kept signed in. A ticket's page that was already opening in another
// tab then, or was open, keeps nothing after that (keep.ts). Only a time, and nobody's, and only where a ticket has ever been
// kept: nobody else has anything written here, nor has anyone while the switch is off.
const CLEARED = "orbit.tickets.cleared";
const CLEARED_MINE = `${CLEARED}.mine`;
/** Whether they've been taken away since `then`, for a page that keeps one. */
export function clearedSince(then: number, signedIn: boolean): boolean {
  try {
    return [CLEARED, ...(signedIn ? [CLEARED_MINE] : [])].some((k) => Number(localStorage.getItem(k)) >= then);
  } catch {
    return true; // it can't be known, so nothing is kept
  }
}

/** That's forgotten too, when there are to be no copies here any more. */
export const forgetWhen = () => [CLEARED, CLEARED_MINE].forEach((k) => localStorage.removeItem(k));

/** Takes them all away, or only the ones kept by someone signed in. Never fails, and never holds up what comes after it. */
export async function forgetTickets(only?: "mine"): Promise<void> {
  const work = async () => {
    if (!(await caches.has(BOX)) && !(await caches.has(PAGE))) return;
    try {
      localStorage.setItem(only ? CLEARED_MINE : CLEARED, String(Date.now())); // first, so one being kept right now sees it
    } catch {}
    if (!only) return void (await caches.delete(BOX));
    if (!(await caches.has(BOX))) return;
    const box = await caches.open(BOX);
    for (const copy of await box.keys()) if ((await box.match(copy))?.headers.get(MINE) === "1") await box.delete(copy);
  };
  // No storage here, or none allowed: there's nothing to take away
  if (typeof caches === "undefined") return;
  await Promise.race([work().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
}
