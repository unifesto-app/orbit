// A Live Activity on iPhone, at most one per app: Event Partner's open door (launch/doorActivity.ts) or Play Partner's next
// booking due (station/dueActivity.ts). It's run by this app alone, from what its screens have just read: nothing here
// asks the API, and with the app closed iPhone only draws the last one again, once, at its stale date.
// - Swiped away, it stays away for that door or booking. A launch follows the one still up again (takeOver).
// - It ends with what it's for, the sign-in, the seat or a switch of host or venue (widgets.ts). A killed app can't: iOS
//   ends it 8 hours in. A push from the API is what ends it on time, and moves it with other phones' check-ins.
// - Live Activities switched off, Android and a build without the module: nothing, and nothing here ever throws.
import { alpha, palette } from '@orbit/tokens';
import type { LiveActivityComponent } from 'expo-widgets';
import { AppState, Platform } from 'react-native';

import { look } from './widgetLook';
import { quiet, warn } from './widgetWarn';

/** What it's for: the link its tap opens, fixed when it starts; the booking under it; and when that's over. */
export type For = { link: string; key: string; ends: number | null };

const FRESH = 5 * 60_000; // the same facts read again are only sent once those up are this old, as the widgets'

// A layout is text by the time it gets here (expo-widgets' 'widget'), so its "$ink" and the like are filled in now: the
// props, which a push has to send too, are then only the facts. `light`, `soft`, `pill`: on the island, always black.
const skin = Object.entries({ ...look, light: palette.stone, soft: alpha(palette.stone, 0.8), pill: alpha(palette.stone, 0.2) });

export function liveActivity<P extends { old: string }>(name: string, mine: boolean, layout: () => LiveActivityComponent<P>) {
  const load = () => {
    if (Platform.OS !== 'ios' || !mine) return null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
      const W: typeof import('expo-widgets') = require('expo-widgets');
      const text = skin.reduce((t, [k, v]) => t.replaceAll(`$${k}`, v), String(layout()));
      return W.createLiveActivity<P>(name, text as unknown as LiveActivityComponent<P>);
    } catch (e) {
      warn('no Live Activity in this build', e);
      return null;
    }
  };
  const activity = load();
  let up: For | null = null; // what one was last started for; still set once it's swiped away
  let sent = '';
  let sentAt = 0;
  let turn = 0; // moved by ending, so an update still waiting is dropped
  let line = Promise.resolve(); // updates one after another, so an older one never lands last
  let over: ReturnType<typeof setTimeout> | undefined;

  const instances = () => activity?.getInstances() ?? [];
  const endAll = (on: ReturnType<typeof instances>) => on.forEach((a) => quiet('Live Activity not ended', () => a.end('immediate')));
  const end = () => {
    turn++;
    up = null;
    sent = '';
    clearTimeout(over);
    quiet('Live Activity not ended', () => endAll(instances()));
  };
  const is = (to: For) => {
    up = to;
    clearTimeout(over);
    const left = to.ends === null ? Infinity : to.ends - Date.now();
    if (left < 2 ** 31) over = setTimeout(end, left); // longer overflows
  };

  return {
    end,
    /** The key of what's up for this link; null when nothing is. */
    on: (link: string) => (up?.link === link && instances().length ? up.key : null),
    /** At a launch: the one still up is for this; null ends it. */
    takeOver(to: For | null) {
      const on = instances();
      if (!on.length) return;
      if (!to) return end();
      is(to);
      endAll(on.slice(1));
    },
    follow(to: For, props: P, stale: number) {
      if (!activity) return;
      quiet('Live Activity not shown', () => {
        const on = activity.getInstances();
        const facts = JSON.stringify({ ...props, old: '' });
        const t = Date.now();
        if (up?.link === to.link && on.length) {
          is(to);
          if (facts === sent && t - sentAt < FRESH) return;
          [sent, sentAt] = [facts, t];
          const now = turn;
          line = line
            .then(async () => {
              if (now === turn) await Promise.all(on.map((a) => a.update(props, new Date(stale))));
            })
            .catch((e) => {
              if (now === turn) sent = ''; // the next read sends it again
              warn('Live Activity not updated', e);
            });
          return;
        }
        if (up?.link === to.link && up.key === to.key) return; // swiped away, or iOS refused it: not asked again
        if (AppState.currentState === 'background') return; // iOS starts one only with the app open: the next read tries
        endAll(on);
        is(to); // before the start, which throws when iOS refuses
        [sent, sentAt] = [facts, t];
        activity.start(props, to.link, new Date(stale));
      });
    },
  };
}
