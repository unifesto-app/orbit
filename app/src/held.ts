/** A value shown in two places: at once by what says it, and by everything else only when it isn't held (src/place.ts). */
export function holdable<T>(first: T) {
  let now = first;
  let settled = first;
  let held = false;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const fn of listeners) fn();
  };
  return {
    now: () => now,
    settled: () => settled,
    set(value: T) {
      now = value;
      if (!held) settled = value;
      tell();
    },
    hold() {
      held = true;
    },
    letGo() {
      held = false;
      if (settled === now) return;
      settled = now;
      tell();
    },
    listen(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
