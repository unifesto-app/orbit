import { randomToken, sha256 } from "./tokens.ts";
import type { Store } from "./store.ts";

// Signing a browser in by its QR code (WEB9): heyorbit.in shows a code, the Orbit app scans it with its own scanner and
// the person says yes there. Everything lives in the store for minutes; nothing is saved.
// The danger is a stranger showing their own code to someone ("scan this to win"), so:
// - the code is plain text, not a link: only the app's scanner, opened from Sign-in and security, does anything with it;
// - the app names the browser and asks, and the first account to scan is the only one that can answer, once;
// - what's in the code (`scan`) can't fetch the sign-in: that takes `poll`, which stays in the browser's httpOnly cookie;
// - the browser isn't fresh (startSession with no way in), so it can't change a way in without proving one.
// - only an account that signs in with nothing left to do can (routes.ts): the steps that finish one give a fresh session.
// The browser's name is its own word, from a short list (QrStart), so the app says to approve only one in front of them.

export const QR_MS = 2 * 60 * 1000;
export const GRACE_MS = 30 * 1000;
type Shown = { name: string; poll: string };
type Answer = { userId: string; sid: string; yes: boolean };

export function qrSignIns(store: Store) {
  const k = (what: string, token: string) => `qr:${what}:${sha256(token)}`;
  const shown = async (scan: string) => JSON.parse((await store.get(k("shown", scan))) ?? "null") as Shown | null;
  // The account whose scan came first. The count goes up for one caller alone; the others read whose it is.
  const mine = async (scan: string, userId: string) => {
    if ((await store.incr(k("first", scan), QR_MS)) === 1) await store.set(k("by", scan), userId, QR_MS);
    return (await store.get(k("by", scan))) === userId;
  };
  return {
    async start(name: string) {
      const scan = randomToken(), poll = randomToken();
      await store.set(k("shown", scan), JSON.stringify({ name, poll: sha256(poll) } satisfies Shown), QR_MS);
      await store.set(k("poll", poll), scan, QR_MS);
      return { scan, poll, endsIn: (QR_MS + GRACE_MS) / 1000 };
    },
    /** The browser asking, for the app to name; null when the code is over or someone else's. */
    async look(scan: string, userId: string) {
      const s = await shown(scan);
      return s && (await mine(scan, userId)) ? { name: s.name } : null;
    },
    /** Yes or no, once. */
    async answer(scan: string, a: Answer) {
      const s = await shown(scan);
      if (!s || !(await mine(scan, a.userId))) return false;
      if ((await store.incr(k("answered", scan), QR_MS)) !== 1) return false;
      await store.set(k("answer", scan), JSON.stringify(a), QR_MS);
      // A yes in the code's last second still reaches the browser, which asks every 2.
      await store.set(k("shown", scan), JSON.stringify(s), GRACE_MS);
      await store.set(`qr:poll:${s.poll}`, scan, GRACE_MS);
      return true;
    },
    /** What the browser hears: still waiting, scanned, no, over, or the one yes, handed out once. */
    async claim(poll: string): Promise<{ state: "waiting" | "scanned" | "no" | "over" } | { state: "yes"; userId: string; sid: string; name: string }> {
      const scan = await store.get(k("poll", poll));
      const s = scan && (await shown(scan));
      if (!scan || !s || s.poll !== sha256(poll)) return { state: "over" };
      const a = JSON.parse((await store.get(k("answer", scan))) ?? "null") as Answer | null;
      if (!a) return { state: (await store.get(k("by", scan))) ? "scanned" : "waiting" };
      if (!(await store.del(k("answer", scan)))) return { state: "over" };
      await store.del(k("shown", scan));
      await store.del(k("poll", poll));
      return a.yes ? { state: "yes", userId: a.userId, sid: a.sid, name: s.name } : { state: "no" };
    },
  };
}
