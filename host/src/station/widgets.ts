// What Play Partner's Today and You hand its widget (src/widgets.ts): the venue's day as Today has it, and the venue chosen.
import { kept, PICKED_HOST, signedInAs } from '../session';
import { seen, widgetsFor } from '../widgets';
import { type Kept, venueSeen } from './widgetPlan';

const FRESH = 5 * 60_000;
/** `at`: when the day was read; `offline`: a newer read got no answer. `d` null: the venue isn't set up yet. Today reads
 * every 30 seconds: the same day again is only drawn once what's up is 5 minutes old. */
export const sawVenue = (hostId: string, d: Parameters<typeof venueSeen>[0], at: Date, o: Parameters<typeof venueSeen>[2]) =>
  seen((k: Kept) => {
    const was = k.hosts[hostId];
    const now = venueSeen(d, at.getTime(), o);
    if (was && now.at - was.at < FRESH && JSON.stringify({ ...was, at: 0 }) === JSON.stringify({ ...now, at: 0 })) return k;
    return { ...k, hosts: { ...k.hosts, [hostId]: now } };
  });
/** The venue chosen, kept so the app starts on it next time, and the widget and menu follow. */
export const pickVenue = (hostId: string) => {
  kept.set(PICKED_HOST, hostId);
  widgetsFor(signedInAs(), hostId);
};
