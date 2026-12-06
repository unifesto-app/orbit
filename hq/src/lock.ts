// When Orbit HQ asks for the phone's passcode (Roles flow, decision 11: entering staff tools on a phone asks for it; the
// API sees only the session, api/src/roles/access.ts). At launch, and after the app was away for a minute or more. Pure,
// for Node's tests; the lock screen is in app/_layout.tsx.
export const LOCK_AFTER_MS = 60_000;

// `awayMs`: how long the app was in the background, or null at launch.
export const mustUnlock = (awayMs: number | null) => awayMs === null || awayMs >= LOCK_AFTER_MS;
