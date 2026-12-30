// A Live Activity on iPhone, at most one per app: Event Partner's open door (launch/doorActivity.ts) or Play Partner's next
// booking due (station/dueActivity.ts). It's run by this app alone, from what its screens have just read: nothing here
// asks the API, and with the app closed iPhone only draws the last one again, once, at its stale date.
// - Swiped away, it stays away for that door or booking, after a relaunch too. A launch follows the one still up again
//   (takeOver). Which is up and which were swiped away is kept in a small file (livePlan.ts), gone with the sign-in.
// - It ends with what it's for, the sign-in, the seat or a switch of host or venue (widgets.ts). A killed app can't: iOS
//   ends it 8 hours in. A push from the API is what ends it on time, and moves it with other phones' check-ins. iOS makes
//   a push token for each one (enablePushNotifications in app.config.ts); nothing here waits for it.
// - Live Activities switched off, Android and a build without the module: nothing, and nothing here ever throws.
import type { LiveActivityComponent } from 'expo-widgets';
import { File, Paths } from 'expo-file-system';
import { AppState, Platform } from 'react-native';

import { type For, type LiveKept, liveNext, nameOf } from './livePlan';
import { quiet, warn } from './widgetWarn';

const FRESH = 5 * 60_000; // the same facts read again are only sent once those up are this old, as the widgets'
const store = () => new File(Paths.document, 'live.json'); // not the cache, which iOS may empty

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
  let turn = 0; // moved by ending, so an update still waiting is dropped
  let line = Promise.resolve(); // updates one after another, so an older one never lands last
  let over: ReturnType<typeof setTimeout> | undefined;

  const instances = () => activity?.getInstances() ?? [];
  const keep = (next: LiveKept) => {
    const same = JSON.stringify(next) === JSON.stringify(kept);
    kept = next;
    if (!same) quiet('Live Activity not kept', () => store().writeSync(JSON.stringify(next)));
  };
  /** The ones running, sorted out for `to`: the rest ended, ours returned to update, or whether to start one. */
  const sort = (to: For | null) => {
    const on = instances();
    const next = liveNext(kept, on.map((a) => a.getId()), to, Date.now());
    keep(next.keep);
    for (const a of on) if (next.end.includes(a.getId())) quiet('Live Activity not ended', () => a.end('immediate'));
    return { ours: on.find((a) => a.getId() === next.update), start: !!next.start };
  };
  const end = () => {
    turn++;
    sent = refused = '';
    clearTimeout(over);
    if (activity) quiet('Live Activity not ended', () => sort(null));
  };
  const till = (ends: number | null) => {
    clearTimeout(over);
    const left = ends === null ? Infinity : ends - Date.now();
    if (left < 2 ** 31) over = setTimeout(end, left); // longer overflows
  };

  return {
    end,
    /** Signed out: nothing about the account's stays. */
    forget() {
      end();
      kept = { gone: {} };
      if (activity) quiet('Live Activity not forgotten', () => store().exists && store().delete());
    },
    /** The key of what's up for this link; null when nothing is. */
    on: ({ link }: Pick<For, 'link'>) => (kept.up?.link === link && instances().some((a) => a.getId() === kept.up!.id) ? kept.up.key : null),
    /** At a launch: the one still up is for this; null ends it. */
    takeOver(to: (For & { ends: number | null }) | null) {
      if (!to) return end();
      if (activity && sort(to).ours) till(to.ends);
    },
    /** `ends`: when what it's for is over. */
    follow(to: For & { ends: number | null }, props: P, stale: number) {
      if (!activity) return;
      quiet('Live Activity not shown', () => {
        const { ours, start } = sort(to);
        const facts = JSON.stringify({ ...props, old: '' });
        const t = Date.now();
        if (ours) {
          till(to.ends);
          if (facts === sent && t - sentAt < FRESH) return;
          [sent, sentAt] = [facts, t];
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
        const id = activity.start(props, to.link, new Date(stale)).getId();
        refused = '';
        keep({ ...kept, up: { id, at: t, link: to.link, key: to.key } });
        till(to.ends);
        [sent, sentAt] = [facts, t];
      });
    },
  };
}
