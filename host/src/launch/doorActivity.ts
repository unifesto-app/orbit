// The Door's Live Activity, on iPhone in Event Partner. It starts at an event's first count here, once: swiped away, it
// stays away. It ends when check-in closes (launch/widgets.ts) or the account or its seat goes (widgets.ts).
// ponytail: closing is a timer in the running app; with the app killed, iOS ends it at 8 hours. A push from the API ends
// it on time, and moves it with other doors' scans.
import { font } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { Platform } from 'react-native';

import { isLaunch } from '../variant';
import { quiet, warn } from '../widgetWarn';
import type { DoorProps, Look } from './doorLayout';
import type { DoorNow } from './widgetPlan';

const look: Look = { ground: palette.iris, ink: palette.charcoal, light: palette.stone, face: font.num };

function load() {
  if (Platform.OS !== 'ios' || !isLaunch) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without them */
    const W: typeof import('expo-widgets') = require('expo-widgets');
    const { doorActivity }: typeof import('./doorLayout') = require('./doorLayout');
    /* eslint-enable @typescript-eslint/no-require-imports */
    return W.createLiveActivity<DoorProps>('Door', doorActivity);
  } catch (e) {
    warn('no Live Activity in this build', e);
    return null;
  }
}
const activity = load();
let live: string | null = null; // the event it was started for

export function followDoor(eventId: string, door: DoorNow, closes: number | null) {
  if (!activity) return;
  quiet('Live Activity not shown', () => {
    const props = { look, door };
    const stale = closes ? new Date(closes) : undefined;
    const on = activity.getInstances();
    if (live === eventId) return Promise.all(on.map((a) => a.update(props, stale)));
    live = eventId; // before the start: one that iOS refuses isn't asked for again at every scan
    for (const a of on) quiet('Live Activity not ended', () => a.end('immediate')); // another event's, or this one's from before the app was closed
    activity.start(props, door.link, stale);
  });
}

export function endDoorActivity() {
  live = null;
  quiet('Live Activity not ended', () => Promise.all((activity?.getInstances() ?? []).map((a) => a.end('immediate'))));
}
