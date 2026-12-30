// What Event Partner's screens hand its widgets (src/widgets.ts): the Events tab its host's events and what needs an
// answer, an event's page its days and waitlist, the scanner its count, which the Live Activity follows too.
import type { EventStats, HostEvents, HostMoney, RefundAsk, TeamEvent } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { STALE } from '../widgetCard';
import { seen, widgetEra } from '../widgets';
import { warn } from '../widgetWarn';
import { CHECK_IN_CLOSES_AFTER } from './day';
import { doorActivity } from './doorActivity';
import { doorAt, doorIs, doorNow, eventSeen, hostSeen, isAnswer, type Kept } from './widgetPlan';

export const sawHost = (hostId: string, d: HostEvents, at: Date, o: { asks?: readonly RefundAsk[] | null; payout: boolean; money?: HostMoney | null }) =>
  seen((k: Kept) => ({ ...k, hosts: { ...k.hosts, [hostId]: hostSeen(d, { payout: o.payout, asks: o.asks ?? [], money: o.money }, at.getTime(), k.hosts[hostId]) } }));

export const sawEvent = (e: TeamEvent, st: EventStats, at: Date, lead: boolean) =>
  seen((k: Kept) => {
    const now = eventSeen(e, st, at.getTime(), k.hosts[e.hostId], lead);
    return now ? { ...k, hosts: { ...k.hosts, [e.hostId]: now } } : k;
  });

type At = { hostId: string; eventId: string; title: string };
let turn = 0; // moved by every newer count and by clearing, so a slow answer never brings back an old door
let era = 0; // the account it's for (widgetEra)
let about: { eventId: string; event?: Promise<Result<TeamEvent>> } | null = null;
let shown: string | null = null; // the event shown since this launch
let closing: ReturnType<typeof setTimeout> | undefined;

/**
 * This phone's count at a door, on the widgets and the Live Activity. `read` gets the event, for when check-in closes.
 * Crew can't read it: the activity then ends on the scanner's "Check-in closed". `count.at`: when the API gave that count;
 * none once this phone moved it itself, which the activity leaves for the read that follows, as other doors count too.
 */
export async function showDoor(at: At, count: { in: number; booked: number; at?: number }, read: () => Promise<Result<TeamEvent>>) {
  if (era !== widgetEra()) {
    era = widgetEra();
    about = null;
    shown = null;
  }
  const mine = ++turn;
  try {
    if (about?.eventId !== at.eventId) about = { eventId: at.eventId };
    const now = about;
    const asked = (now.event ??= read());
    const r = await asked;
    if (!r.ok && !isAnswer(r.status) && now.event === asked) now.event = undefined; // the next count asks again
    const e = r.ok ? r.data : null;
    if (mine !== turn || era !== widgetEra()) return;
    const closes = e?.endsAt ? Date.parse(e.endsAt) + CHECK_IN_CLOSES_AFTER : null;
    const t = Date.now();
    const is = doorIs(e, t);
    if (is !== 'open') {
      // Closed with nothing shown since this launch: what's up may be this door, from before the app was closed.
      if (shown === at.eventId || (is === 'closed' && shown === null)) clearDoor();
      return;
    }
    shown = at.eventId;
    clearTimeout(closing);
    if (closes && closes - t < 2 ** 31) closing = setTimeout(clearDoor, closes - t); // longer overflows
    seen((k: Kept) => ({ ...k, door: { host: at.hostId, event: at.eventId, title: at.title, in: count.in, of: count.booked, at: t, closes } }));
    if (count.at !== undefined) doorActivity.follow(doorAt(at.hostId, at.eventId, closes), doorNow(at.title, count, count.at), count.at + STALE, count.at);
  } catch (e) {
    warn('door not shown', e);
  }
}

/** The door off the widgets and the activity gone, when check-in closes. */
export function clearDoor() {
  turn++;
  about = null;
  shown = null;
  clearTimeout(closing);
  seen(({ hosts }: Kept) => ({ hosts }));
  doorActivity.end(true);
}
