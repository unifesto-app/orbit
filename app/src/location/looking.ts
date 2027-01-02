// Finding where the phone is, from the tap to the place (APP55 S23): allowed already, it looks; not asked yet, Orbit says why
// first; switched off, it says where to turn it on. Only the last thing asked for counts, so an answer that comes after Stop,
// or after the panel has gone, is let go. Pure, so looking.test.ts runs it on Node; the phone's part is src/place.ts.

/** `asking`: the phone's own question is up. */
export type Finding = 'idle' | 'ask' | 'asking' | 'finding' | 'found' | 'failed' | 'off';

export function finder<Name>(d: {
  status: () => Promise<'ask' | 'on' | 'blocked'>;
  ask: () => Promise<boolean>;
  locate: () => Promise<Name>;
  isBlocked: (e: unknown) => boolean;
  found: (name: Name) => void;
  say: (now: Finding) => void;
}) {
  let turn = 0;
  const run = async (work: (late: () => boolean) => Promise<void>) => {
    const mine = ++turn;
    const late = () => mine !== turn;
    try {
      await work(late);
    } catch (e) {
      if (!late()) d.say(d.isBlocked(e) ? 'off' : 'failed');
    }
  };
  const look = async (late: () => boolean) => {
    d.say('finding');
    const name = await d.locate();
    if (late()) return;
    d.found(name);
    d.say('found');
  };
  return {
    /** Use my current location. */
    find: () =>
      run(async (late) => {
        const now = await d.status();
        if (late()) return;
        if (now === 'on') return look(late);
        d.say(now === 'ask' ? 'ask' : 'off');
      }),
    /** Continue, which brings up the phone's own question. */
    go: () =>
      run(async (late) => {
        d.say('asking');
        const yes = await d.ask();
        if (late()) return;
        if (yes) return look(late);
        d.say('off');
      }),
    /** Back from Settings, where it may be on now. Nothing looks by itself. */
    back: () =>
      run(async (late) => {
        if ((await d.status()) === 'on' && !late()) d.say('idle');
      }),
    stop() {
      turn++;
      d.say('idle');
    },
  };
}
