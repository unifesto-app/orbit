// A Live Activity on iPhone, at most one per app: Event Partner's open door (launch/doorActivity.ts) or Play Partner's next
// booking due (station/dueActivity.ts). It's run by this app alone, from what its screens have just read: nothing here
// asks the API, and with the app closed iPhone only draws the last one again, once, at its stale date.
// - Swiped away, it stays away for that door or booking, after a relaunch too. A launch follows the one still up again
//   (takeOver). Which is up and which were swiped away is kept in a small file (livePlan.ts), gone with the sign-in.
// - It ends with what it's for, the sign-in, the seat or a switch of host or venue (widgets.ts). A killed app can't, but the
//   API does, and moves it with other phones' check-ins, once it's told iOS's push token for it (`watch`, liveTell.ts).
//   Nothing here waits for a token.
// - A card the API ended while the app was closed is just gone, as a swiped one is: expo-widgets doesn't say which. It
//   counts as ended when what it was for is over by the next read, else as swiped.
// - Live Activities switched off, Android and a build without the module: nothing, and nothing here ever throws.
import type { LiveActivity, LiveActivityComponent } from 'expo-widgets';
import { File, Paths } from 'expo-file-system';
import { AppState, Platform } from 'react-native';

import { type For, type LiveKept, liveNext, nameOf, newEnough } from './livePlan';
import type { Running, What } from './liveTell';
import { quiet, warn } from './widgetWarn';

const FRESH = 5 * 60_000; // the same facts read again are only sent once those up are this old, as the widgets'
const store = () => new File(Paths.document, 'live.json'); // not the cache, which iOS may empty

/** `ends`: when it's over. `as`: what the API is told it's on. */
export type To = For & { ends: number | null; as: What };

export function liveActivity<P extends { old: string }>(name: string, mine: boolean, layout: () => LiveActivityComponent<P>) {
  const load = () => {
    if (Platform.OS !== 'ios' || !mine) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
      const W: typeof import('expo-widgets') = require('expo-widgets');
      return W.createLiveActivity<P>(name, layout());
    } catch (e) {
      warn('no Live Activity in this build', e);
      return null;
    }
  };
  const read = (): LiveKept => {
    try {
      const was = activity && store().exists ? (JSON.parse(store().textSync()) as LiveKept) : null;
      return was?.gone ? was : { gone: {} };
    } catch (e) {
      warn('Live Activity not known', e);
      return { gone: {} };
    }
  };
  const activity = load();
  let kept = read();
  let refused = ''; // one iOS wouldn't start: not asked again this launch
  let sent = '';
  let sentAt = 0;
  let drawn = 0; // when the answer last drawn was read
  let turn = 0; // moved by ending, so an update still waiting is dropped
  let line = Promise.resolve(); // updates one after another, so an older one never lands last
  let over: ReturnType<typeof setTimeout> | undefined;

  const instances = () => activity?.getInstances() ?? [];
  const keep = (next: LiveKept) => {
    const same = JSON.stringify(next) === JSON.stringify(kept);
    kept = next;
    if (!same) quiet('Live Activity not kept', () => store().writeSync(JSON.stringify(next)));
  };
  // The one up, its token once iOS has made it, and the list of it (or of none) for whoever watches.
  let held: { id: string; it: LiveActivity<P>; as: What; token?: string; sub?: { remove(): void } } | null = null;
  let list: Running[] | null = null;
  let watcher: ((running: Running[]) => void) | undefined;
  const tell = (running: Running[]) => {
    list = running;
    quiet('Live Activity not told of', () => watcher?.(running));
  };
  const hold = (it: LiveActivity<P>, as: What) => {
    const id = it.getId();
    if (held?.id === id) held.as = as;
    else {
      held?.sub?.remove();
      const mine: NonNullable<typeof held> = (held = { id, it, as });
      const got = (token: string | null) => {
        if (!token || held !== mine) return;
        mine.token = token;
        tell([{ token, ...mine.as }]);
      };
      quiet('no push token', () => {
        mine.sub = it.addPushTokenListener((e) => got(e.pushToken));
        return it.getPushToken().then((t) => mine.token ?? got(t)); // made before anyone listened
      });
    }
    if (held?.token) tell([{ token: held.token, ...as }]);
  };
  const letGo = () => {
    const was = held;
    held = null;
    quiet('push token still heard', () => was?.sub?.remove());
    tell([]);
  };

  /** The ones running, sorted out for `to`: the rest ended, ours returned to update, or whether to start one. */
  const sort = (to: To | null, done = false) => {
    const on = instances();
    const next = liveNext(kept, on.map((a) => a.getId()), to, Date.now(), done);
    const had = !!kept.up;
    keep(next.keep);
    if (had && !next.update) letGo();
    for (const a of on) if (next.end.includes(a.getId())) quiet('Live Activity not ended', () => a.end('immediate'));
    const ours = on.find((a) => a.getId() === next.update);
    if (ours && to) hold(ours, to.as);
    return { ours, start: !!next.start };
  };
  const end = (done = false) => {
    turn++;
    sent = refused = '';
    clearTimeout(over);
    if (activity) quiet('Live Activity not ended', () => sort(null, done));
  };
  const till = (ends: number | null) => {
    clearTimeout(over);
    const left = ends === null ? Infinity : ends - Date.now();
    if (left < 2 ** 31) over = setTimeout(() => end(true), left); // longer overflows
  };

  const upFor = ({ link }: Pick<For, 'link'>) => (kept.up?.link === link && instances().some((a) => a.getId() === kept.up!.id) ? kept.up.key : null);

  return {
    /** `done`: what it was for is over, not just left by this app. */
    end,
    /** Told the list of what runs now, and each new one. */
    watch(f: (running: Running[]) => void) {
      watcher = f;
      if (list) f(list);
    },
    /** Signed out: nothing about the account's stays. */
    forget() {
      end();
      kept = { gone: {} };
      if (!activity) return;
      tell([]); // each time, so nothing waiting goes out in the next sign-in
      list = null;
      quiet('Live Activity not forgotten', () => store().exists && store().delete());
    },
    /** The key of what's up for this link; null when nothing is. */
    on: upFor,
    /** At a launch: the one still up is for this; null ends it. */
    takeOver(to: To | null) {
      if (!to) return end(true);
      if (activity && sort(to).ours) till(to.ends);
    },
    /** `at`: when the answer these props are from was read. */
    follow(to: To, props: P, stale: number, at: number) {
      if (!activity) return;
      quiet('Live Activity not shown', () => {
        if (upFor(to) !== null && !newEnough(at, drawn, Date.now())) return; // the next read, or the API's push, is newer
        const { ours, start } = sort(to);
        const facts = JSON.stringify({ ...props, old: '' });
        const t = Date.now();
        if (ours) {
          till(to.ends);
          if (facts === sent && t - sentAt < FRESH) return;
          [sent, sentAt, drawn] = [facts, t, at];
          const now = turn;
          line = line
            .then(async () => {
              if (now === turn) await ours.update(props, new Date(stale));
            })
            .catch((e) => {
              if (now === turn) sent = ''; // the next read sends it again
              warn('Live Activity not updated', e);
            });
          return;
        }
        if (!start || refused === nameOf(to)) return;
        if (AppState.currentState === 'background') return; // iOS starts one only with the app open: the next read tries
        refused = nameOf(to); // till it's up: the start throws when iOS refuses
        const it = activity.start(props, to.link, new Date(stale));
        const id = it.getId();
        refused = '';
        keep({ ...kept, up: { id, at: t, link: to.link, key: to.key } });
        till(to.ends);
        [sent, sentAt, drawn] = [facts, t, at];
        hold(it, to.as);
      });
    },
  };
}
