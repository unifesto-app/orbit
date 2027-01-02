// Shared with the host apps since 22 Nov 2026 (host apps plan, decision 14: moved, not copied).
export * from '@orbit/mobile/signin';

// The sign-in sheet's title over the questions after signing in (Take 1, owner, 25 Nov 2026): "You’re in" for an
// account About you just made, "Welcome back" for one they had, with the first name when there is one.
export function welcomeOf(name: string | null, made: boolean) {
  const first = name?.trim().split(/\s+/)[0];
  return `${made ? 'You’re in' : 'Welcome back'}${first ? `, ${first}` : ''}`;
}

/** What someone signed out was about to do, for sign-in to show its photo and say what comes next: "Then you follow
 * Charminar Founders." `photo` is a link; `name` is the event's, the host's or the place's. */
export type Tapped = { verb: 'book' | 'hold' | 'save' | 'follow'; name: string; photo?: string };

/** The one thing waiting for sign-in: what to do once it's signed in, and what was tapped. Another tap takes its place,
 * whole, so neither is ever left over from a sign-in that was closed. Pure, so signin.test.ts can hold it to that. */
export function waiting() {
  let held: { action?: () => void; tapped?: Tapped } | undefined;
  return {
    hold(action?: () => void, tapped?: Tapped) {
      held = { action, tapped };
    },
    tapped: () => held?.tapped,
    /** Does it, once. `leaving`: the account is waiting to be deleted, so it's kept for Keep my account and not done. */
    run(leaving: boolean) {
      if (leaving) return;
      const now = held;
      held = undefined;
      now?.action?.();
    },
    drop() {
      held = undefined;
    },
    /** The sign-in sheet has gone, however it went. Signed in by then, it's still done, unless it was already; not signed
     * in, it's let go, so a later sign-in never does it. */
    closed(signedIn: boolean, leaving: boolean) {
      if (signedIn) this.run(leaving);
      else this.drop();
    },
  };
}
