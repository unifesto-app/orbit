// When Orbit HQ asks for the phone's passcode (Roles flow, decision 11: entering staff tools on a phone asks for it; the
// API sees only the session, api/src/roles/access.ts). At launch, and after the app was away for a minute or more. Pure,
// for Node's tests; the lock screen is in app/_layout.tsx.
export const LOCK_AFTER_MS = 60_000;

// How long the app was in the background, by two clocks, or null at launch. `wall` is Date.now()'s, which anyone holding
// the phone can set back in Settings without its passcode; `mono` is performance.now()'s, which can't be set but may
// stand still while the phone sleeps (and then the phone's own lock has covered it). So the longer of the two counts,
// and a wall clock that went backwards locks.
export type Away = { wall: number; mono: number } | null;
/** Locked or out of front, set by _layout.tsx: nothing new goes up over the lock while it's true (files.ts's share).
 * Two fields, each written both ways by its own source, so a quick away-and-back can't leave it stuck. */
export const shut = { locked: true, away: false };
export const isShut = () => shut.locked || shut.away;

export const mustUnlock = (away: Away) => away === null || away.wall < 0 || Math.max(away.wall, away.mono) >= LOCK_AFTER_MS;
