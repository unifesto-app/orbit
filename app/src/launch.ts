// Whether the screen the app opens on has its first answer, so the launch (src/splash/Splash.tsx) parts onto something
// and not onto a wait. Home and an event's page say so; any other screen a link opens isn't waited for.
import { useSyncExternalStore } from 'react';

type First = 'home' | 'event';
const has = new Set<First>();
const listeners = new Set<() => void>();

/** That screen's first answer is in: an event, a list, the phone's own copy with no signal, or a failure to say. */
export function answered(screen: First) {
  if (has.has(screen)) return;
  has.add(screen);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const waitsFor = (path: string): First | null => (path === '/' ? 'home' : /^\/event\/[^/]+$/.test(path) ? 'event' : null);

/** Whether what's at `path` can be shown now. */
export function useAnswered(path: string) {
  const first = waitsFor(path);
  return useSyncExternalStore(subscribe, () => first === null || has.has(first));
}
