// Turning the screen up and putting it back, one step after another, so a quick on, off, on never saves the full
// brightness as the one to go back to, and a read that lands after "off" never leaves the screen bright. Pure, so it
// runs on Node in dimmer.test.ts; src/bright.ts gives it the phone's.
export function dimmer<T>(phone: { read: () => Promise<T>; full: () => Promise<unknown>; back: (was: T) => Promise<unknown> }) {
  let holders = 0; // the screens that want it bright: one ticket opened over another overlaps for a moment
  let was: { it: T } | null = null; // what to go back to, while it's bright
  let work: Promise<unknown> = Promise.resolve();
  const settle = async () => {
    if (holders > 0 && !was) {
      const it = await phone.read();
      if (holders === 0) return; // left while it was reading
      was = { it };
      await phone.full();
    } else if (holders === 0 && was) {
      await phone.back(was.it);
      was = null;
    }
  };
  return (on: boolean): Promise<unknown> => {
    holders += on ? 1 : -1;
    return (work = work.then(settle).catch(() => {})); // not this time: the ticket still scans
  };
}
