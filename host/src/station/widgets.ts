// What Play Partner's Today and You hand its widget (src/widgets.ts): the venue's day as Today has it, and the venue chosen.
import { kept, PICKED_HOST, signedInAs } from '../session';
import { seen, widgetsFor } from '../widgets';
import { quiet } from '../widgetWarn';
import { dueActivity } from './dueActivity';
import { dueAt, dueNow, type Kept, venueSeen } from './widgetPlan';

const FRESH = 5 * 60_000;
/** `at`: when the day was read; `offline`: a newer read got no answer. `d` null: the venue isn't set up yet. Today reads
 * every 30 seconds: the same day again is only drawn once what's up is 5 minutes old. The Live Activity follows each
 * read, but not one with no answer: that's no news. */
export const sawVenue = (hostId: string, d: Parameters<typeof venueSeen>[0], at: Date, o: NonNullable<Parameters<typeof venueSeen>[2]>) =>
  quiet('day not shown', () => {
    if (!signedInAs()) return;
    const now = venueSeen(d, at.getTime(), o);
    const on = dueActivity.on(dueAt({ host: hostId, start: 0, end: 0 }).link);
    const next = o.offline ? undefined : dueNow(now.day, at.getTime(), on === null ? undefined : Number(on));
    const due = next ? { host: hostId, start: next.start, end: next.end } : undefined;
    seen((k: Kept) => {
      const was = k.hosts[hostId];
      const to = o.offline ? k.due : due;
      const same = was && now.at - was.at < FRESH && JSON.stringify({ ...was, at: 0 }) === JSON.stringify({ ...now, at: 0 });
      if (same && JSON.stringify(k.due) === JSON.stringify(to)) return k;
      return { hosts: same ? k.hosts : { ...k.hosts, [hostId]: now }, ...(to && { due: to }) };
    });
    if (next) dueActivity.follow(dueAt(due!), next.now, next.stale);
    else if (!o.offline && on !== null) dueActivity.end();
  });
/** The venue chosen, kept so the app starts on it next time, and the widget and menu follow. */
export const pickVenue = (hostId: string) => {
  kept.set(PICKED_HOST, hostId);
  widgetsFor(signedInAs(), hostId);
};
