// Whether the first-open screen (src/app/welcome.tsx) shows, pure so welcome.test.ts runs it on Node. Only on an
// ordinary open: a link or a tapped push goes to its own page, and the screen waits for the next plain open. And only on
// a phone that has never used Orbit: every key the app keeps (the session, the device, the place, the chat, the push ask,
// a ticket, Appearance, this screen's own) is written by something a person did, so any key at all means they have.
// Someone who only ever looked around before this screen came left no key, and sees it once.
export function showsWelcome({ url, pushed, keys, left }: {
  url: string; // what opened the app, with a dev build's launch link unwrapped
  pushed: boolean; // a tapped push opened it
  keys: readonly string[] | null; // everything kept on the phone; null when it can't be read
  left: boolean; // left already since the app started
}): boolean {
  return !left && !pushed && keys?.length === 0 && plain(url);
}

// Opened from its icon: nothing, "/", the scheme alone (heyorbit:///), or a dev build's bundler address.
const plain = (url: string) => /^([a-z][a-z0-9+.-]*:\/*|https?:\/\/(localhost|[\d.]+)(:\d+)?\/?|\/?)([?#].*)?$/i.test(url);
