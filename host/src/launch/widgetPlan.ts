// What Event Partner's widgets (Events and Door), Live Activity and long-press menu are given, pure so widgetPlan.test.ts
// runs it on Node (boards Event Partner, orbit-widgets, approved 30 Dec 2026). They sit on the home and lock screens, so
// what's kept is a closed list, picked field by field from what the screens read: titles, dates and counts. Never an
// amount (a payout is only "ready"), a customer's name, a code or a QR, though those reads carry them.
import { type DoorGuests, type EventStats, type HostEvents, type HostMoney, type Me, type RefundAsk, type TeamEvent } from '@orbit/contract';
import { plural } from '@orbit/mobile/format';

import { home, linkTo } from '../links.ts';
import { dayLabel, HOUR, indiaMidnight, timeLabel } from '../station/day.ts';
import { type Card, type Cards, hm, type Line, loading, type MenuItem, momentsOf, oldLine, onTeams, said, shortDate, type Shown, STALE, unread } from '../widgetCard.ts';
import { capacityOf, soldOf } from './cancel.ts';
import { CHECK_IN_CLOSES_AFTER, checkInOpen, dayWord, istDay } from './day.ts';
import { adminHosts, chosen, eventSeats, ledEvents } from './hosts.ts';

const DAY = 24 * HOUR;

// ---------- the Live Activity ----------
/** All the Door's Live Activity is given (doorLayout.tsx), small and flat, so a push can send the same. `old`: when it was counted. */
export type DoorNow = { title: string; in: number; of: number; old: string };

export const doorNow = (title: string, door: Pick<DoorGuests, 'in' | 'booked'>, now: number): DoorNow => ({ title, in: door.in, of: door.booked, old: timeLabel(now) });
/** Its tap: the scanner on this event. */
export const doorScan = (host: string, event: string) => linkTo('launch', { to: 'scan', host, event });
/** What the activity on this door is for, till check-in `closes`. */
export const doorAt = (host: string, event: string, closes: number | null) => ({ link: doorScan(host, event), key: '', ends: closes, as: { on: 'door' as const, id: event } });
/** The door the activity still up at a launch is for, while that's open. */
export const doorUp = ({ door: d }: Kept, t: number) => (doorOpen(d, t) ? doorAt(d.host, d.event, d.closes) : null);

/** Whether an event's door is open; an event this account can't read (Crew's), or with no times, counts as open. */
export function doorIs(e: Pick<TeamEvent, 'startsAt' | 'endsAt'> | null, now: number): 'early' | 'open' | 'closed' {
  if (!e?.startsAt || !e.endsAt || checkInOpen(e.startsAt, e.endsAt, now)) return 'open';
  return now > Date.parse(e.endsAt) + CHECK_IN_CLOSES_AFTER ? 'closed' : 'early';
}

/** Whether a failed event read is the answer (Crew can't read it), not no signal or a server fault, which is asked again. */
export const isAnswer = (status: number) => status === 403 || status === 404;

// ---------- what's kept on the phone ----------
type Ev = { id: string; title: string; start: number; end: number; off: boolean; sold: number; cap: number | null; in?: number; days: number[]; today: boolean; waiting?: number };
export type HostNow = { at: number; events: Ev[]; draft?: { id: string; title: string; start: number | null }; refunds?: { n: number; title: string }; payout?: string };
/** The door this phone last had open, and its count. `closes`: null when the account can't read the event (Crew). */
export type DoorSeen = { host: string; event: string; title: string; in: number; of: number; at: number; closes: number | null };
export type Kept = { hosts: Record<string, HostNow>; door?: DoorSeen };

const KEEP = 4; // events ahead, and as many past: the large one draws three

/** A host's events as its Events tab reads them. `payout`: the tab's own Needs you has one ready. */
export function hostSeen(d: HostEvents, o: { asks?: readonly RefundAsk[]; payout: boolean; money?: HostMoney | null }, at: number, was?: HostNow): HostNow {
  const events = [...d.upcoming.slice(0, KEEP), ...d.past.slice(0, KEEP)].flatMap((e): Ev[] => {
    if (!e.startsAt) return [];
    const seen = was?.events.find((x) => x.id === e.id && istDay(was.at) === istDay(at)); // the event page's waitlist, that day
    return [{
      id: e.id, title: e.title, start: Date.parse(e.startsAt), end: Date.parse(e.endsAt ?? e.startsAt), off: e.status === 'cancelled',
      sold: e.sold, cap: e.capacity, in: e.checkedIn, days: seen && seen.days.length > e.soldDays.length ? [...seen.days.slice(0, -1), e.soldDays.at(-1) ?? 0] : e.soldDays, today: true,
      ...(seen?.waiting && { waiting: seen.waiting }),
    }];
  });
  const draft = d.drafts[0];
  const mine = (o.asks ?? []).filter((a) => a.status === 'open' && a.decides === 'host');
  const ready = o.money?.events.findLast((e) => e.availablePaise > 0 && !e.requestedPaise && !!e.opensAt && Date.parse(e.opensAt) <= at);
  return {
    at,
    events,
    ...(draft && { draft: { id: draft.id, title: draft.title, start: draft.startsAt ? Date.parse(draft.startsAt) : null } }),
    ...(mine.length && { refunds: { n: mine.length, title: mine.every((a) => a.eventTitle === mine[0]!.eventTitle) ? mine[0]!.eventTitle : '' } }),
    ...(o.payout && { payout: ready?.eventTitle ?? '' }),
  };
}

/** One event as its page reads it: a lead's only one, and for an Admin the 14 days and the waitlist their list hasn't. */
export function eventSeen(e: TeamEvent, st: EventStats, at: number, was?: HostNow, lead = false): HostNow | undefined {
  if (!e.startsAt || e.status === 'draft' || (!lead && !was)) return was;
  const last = st.days.at(-1);
  const ev: Ev = {
    id: e.id, title: e.title, start: Date.parse(e.startsAt), end: Date.parse(e.endsAt ?? e.startsAt), off: e.status === 'cancelled',
    sold: soldOf(st.types), cap: capacityOf(st.types), days: st.days.slice(-14).map((d) => d.tickets),
    today: !!last && istDay(Date.parse(`${last.day}T00:00:00+05:30`)) === istDay(at),
    ...(st.waitlist?.people && { waiting: st.waitlist.people }),
  };
  if (lead) return { at, events: [ev] };
  // The rest of the list keeps its own age, so the host's stays the older of the two.
  return { ...was!, events: was!.events.map((x) => (x.id === ev.id ? { ...ev, in: x.in } : x)) };
}

// ---------- who's asking ----------
export type Who = { me: Pick<Me, 'teams'>; picked: string | null };
type Place = { id: string; name: string; role: 'admin' | 'lead' | 'crew'; event?: string };
/** The hosts whose widgets this account may have: those they're an Admin of, then those they lead or scan an event for. */
export function places({ me }: Who): Place[] {
  const all: Place[] = adminHosts(me).map((h) => ({ id: h.id, name: h.name, role: 'admin' }));
  for (const s of eventSeats(me)) if (!all.some((p) => p.id === s.hostId)) all.push({ id: s.hostId, name: me.teams.find((t) => t.hostId === s.hostId)!.name, role: s.role, event: s.eventId });
  return all;
}
/** The one the app is on, as its landing has it: '' with several hosts and none picked. */
export const on = (who: Who) => {
  const hosts = adminHosts(who.me);
  return hosts.length ? (chosen(hosts, who.picked)?.id ?? '') : (places(who)[0]?.id ?? '');
};
/** What's still theirs: a host or a seat that ended takes what was kept about it along. */
export function prune(k: Kept, who: Who): Kept {
  const mine = places(who);
  const { door } = k;
  const doorMine = door && (adminHosts(who.me).some((h) => h.id === door.host) || eventSeats(who.me).some((s) => s.eventId === door.event));
  const leads = ledEvents(who.me); // several on one host, maybe
  const led = (id: string, h: HostNow) => mine.some((p) => p.id === id && (p.role === 'admin' || (p.role === 'lead' && h.events.every((e) => leads.includes(e.id)))));
  return { hosts: Object.fromEntries(Object.entries(k.hosts).filter(([id, h]) => led(id, h))), ...(doorMine && { door }) };
}

// ---------- the words ----------
const closesAt = (e: Pick<Ev, 'end'>) => e.end + CHECK_IN_CLOSES_AFTER;
const isOpen = (e: Ev, t: number) => !e.off && t >= e.start - DAY && t <= closesAt(e);
const doorOpen = (d: DoorSeen | undefined, t: number): d is DoorSeen => !!d && t <= (d.closes ?? d.at + DAY);

/** "Tonight", "Tomorrow", else "Thu 14 Jan"; always the date on Android, whose words stay up overnight. */
function dayOf(start: number, t: number, android: boolean) {
  const days = istDay(start) - istDay(t);
  return android || days > 1 || days < 0 ? dayLabel(start) : dayWord(new Date(start).toISOString(), t);
}
/** "Tonight 8 PM", "Fri 15 Jan"; on Android "Sat 9 Jan, 8 PM". */
const whenOf = (start: number, t: number, android: boolean) => {
  const day = dayOf(start, t, android);
  return android ? `${day}, ${hm(start)}` : /\d/.test(day) ? day : `${day} ${hm(start)}`;
};
/** A show that's over: "Tonight", "Last night" or "Yesterday". */
function overOf(start: number, t: number, android: boolean) {
  if (android || istDay(t) - istDay(start) > 1) return dayLabel(start);
  const word = dayWord(new Date(start).toISOString(), start);
  return istDay(t) === istDay(start) ? word : word === 'Tonight' ? 'Last night' : 'Yesterday';
}

const share = (n: number, of: number) => (of > 0 ? Math.min(n / of, 1) : 0);

/** A door's count, small, medium and on the lock screen, with the camera a tap away. */
function doorCards(d: { host: string; event: string; title: string; in: number; of: number }, old?: string): Cards {
  const go = { host: d.host, event: d.event };
  const scan = { label: 'Scan', link: doorScan(d.host, d.event) };
  const all = { link: scan.link, act: scan, old };
  const small: Card = { is: 'big', big: String(d.in), line: `in of ${d.of}`, beside: true, name: d.title, when: '', ...all };
  const medium: Card = { is: 'door', big: String(d.in), line: `in of ${d.of}`, name: d.title, share: share(d.in, d.of), find: { label: 'Find someone', link: linkTo('launch', { to: 'find', ...go }) }, ...all };
  return {
    small, medium, large: medium,
    inline: `${d.in} in of ${d.of}`,
    rect: { title: d.title, line: `${d.in} in of ${d.of}`, share: share(d.in, d.of) },
    round: { big: String(d.in), small: 'in', share: share(d.in, d.of) },
    short: { title: `${d.in} of ${d.of} in`, line: d.title },
  };
}
/** Nobody's count to show yet, at a door this account works. */
const openDoor = (p: Place): Cards => {
  const link = linkTo('launch', { to: 'scan', host: p.id, event: p.event });
  return said({ is: 'say', title: 'Open a door in Event Partner', line: '', act: { label: 'Scan', link }, link }, { big: '', small: 'Scan' }, 'Open a door');
};

function lineOf(e: Ev, host: string, t: number, android: boolean): Line {
  const cap = e.cap;
  return {
    name: e.title,
    when: dayOf(e.start, t, android),
    ...(e.off ? { value: 'Cancelled', of: '' } : { value: String(e.sold), of: cap === null ? ' sold' : ` of ${cap}` }),
    ...(!e.off && cap !== null && { share: share(e.sold, cap) }),
    link: linkTo('launch', { to: 'event', host, event: e.id }),
  };
}

/** Where the app lands them on that host: Events, or a lead's event. */
const landingOf = (p: Place) => linkTo('launch', p.role === 'admin' ? { to: 'events', host: p.id } : { to: 'event', host: p.id, event: p.event });

/** The Events widget for one host at `t`. */
function eventsCards(p: Place, h: HostNow | undefined, door: DoorSeen | undefined, here: boolean, t: number, android: boolean): Cards {
  const go = (to: 'event' | 'edit', e: { id: string }) => linkTo('launch', { to, host: p.id, event: e.id });
  const hostLink = landingOf(p);
  if (p.role === 'crew') return door ? doorCards(door, oldLine(door.at, t, android)) : openDoor(p);
  if (!h) return here ? loading('Event Partner', hostLink) : unread(p.name, hostLink);
  const old = oldLine(h.at, t, android);
  const ahead = h.events.filter((e) => closesAt(e) >= t).sort((a, b) => a.start - b.start);
  const over = h.events.filter((e) => !e.off && closesAt(e) < t).sort((a, b) => b.end - a.end);
  const live = ahead.filter((e) => !e.off);
  const next = live[0];
  const last = over[0];

  const say = (title: string, line: string, act: string | null, link: string, round: Cards['round']) => said({ is: 'say', title, line, link, old, ...(act && { act: { label: act, link } }) }, round);
  const first = ((): Cards => {
    if (door) return doorCards(door, oldLine(door.at, t, android));
    if (h.refunds) return say(`${h.refunds.n} refund ${plural(h.refunds.n, 'request')}`, h.refunds.title, 'Answer', linkTo('launch', { to: 'refund', host: p.id }), { big: String(h.refunds.n), small: plural(h.refunds.n, 'refund') });
    // The day after a show, how many came, unless the next one's door is open already.
    if (last?.in && istDay(t) <= istDay(last.end) + 1 && !(next && isOpen(next, t))) {
      const small: Card = { is: 'big', big: String(last.in), line: `checked in of ${last.sold}`, name: last.title, when: overOf(last.start, t, android), link: go('event', last), old };
      return { small, medium: small, large: small, inline: `${last.in} of ${last.sold} came`, rect: { title: last.title, line: `${last.in} checked in of ${last.sold}`, share: share(last.in, last.sold) }, round: { big: String(last.in), small: 'came', share: share(last.in, last.sold) }, short: { title: `${last.in} of ${last.sold} in`, line: last.title } };
    }
    if (next) {
      const out = next.cap !== null && next.sold >= next.cap;
      const line = out ? 'sold out' : next.cap === null ? 'sold' : `of ${next.cap} sold`;
      const small: Card = { is: 'big', big: String(next.sold), line, name: next.title, when: out && next.waiting ? `${next.waiting} on the waitlist` : whenOf(next.start, t, android), link: go('event', next), old };
      const part = next.cap === null ? {} : { share: share(next.sold, next.cap) };
      const words = `${next.sold} ${line}`;
      return { small, medium: small, large: small, inline: words, rect: { title: next.title, line: words, ...part }, round: { big: String(next.sold), small: 'sold', ...part }, short: { title: words, line: next.title } };
    }
    const off = ahead[0];
    if (off) return say(off.title, 'Cancelled', 'Open', go('event', off), { big: '', small: 'Cancelled' });
    if (h.payout !== undefined) return say('A payout is ready', h.payout || p.name, 'Open', linkTo('launch', { to: 'money', host: p.id }), { big: '1', small: 'payout' });
    if (h.draft) return say(h.draft.title, h.draft.start === null ? 'No date yet' : `${dayLabel(h.draft.start)}, ${hm(h.draft.start)}`, 'Continue', go('edit', h.draft), { big: '1', small: 'draft' });
    const lastLine = last ? `Last show ${dayLabel(last.start)}` : '';
    return p.role === 'admin' ? say('Nothing on sale', lastLine, 'New event', linkTo('launch', { to: 'new', host: p.id }), { big: '0', small: 'on sale' }) : say('Nothing on sale', lastLine, null, hostLink, { big: '0', small: 'on sale' });
  })();
  if (!next) return first;
  const rows = ahead.slice(0, 3).map((e) => lineOf(e, p.id, t, android));
  const most = Math.max(...next.days, 1);
  const sameDay = next.today && istDay(t) === istDay(h.at);
  return {
    ...first,
    medium: { is: 'lines', lines: rows, link: hostLink, old },
    large: {
      is: 'sales',
      name: next.title,
      when: whenOf(next.start, t, android),
      big: String(next.sold),
      line: next.cap === null ? 'sold' : `of ${next.cap} sold`,
      bars: next.days.map((n) => n / most),
      days: sameDay ? `Last ${next.days.length} days` : `${next.days.length} days to ${shortDate(Math.min(h.at, next.end))}`,
      today: sameDay ? `${next.days.at(-1) ?? 0} today` : '',
      lines: ahead.filter((e) => e !== next).slice(0, 2).map((e) => lineOf(e, p.id, t, android)),
      link: go('event', next),
      old,
    },
  };
}

/** The Door widget for one host: the door this phone has open, else the host's own open one, as Events has it. */
function doorOf(p: Place, h: HostNow | undefined, door: DoorSeen | undefined, here: boolean, t: number, android: boolean): Cards {
  if (door) return doorCards(door, oldLine(door.at, t, android));
  if (p.role === 'crew') return openDoor(p);
  if (!h) return here ? loading('Event Partner', landingOf(p)) : unread(p.name, landingOf(p));
  const e = h.events.filter((x) => isOpen(x, t)).sort((a, b) => a.start - b.start)[0];
  if (e?.in !== undefined) return doorCards({ host: p.id, event: e.id, title: e.title, in: e.in, of: e.sold }, oldLine(h.at, t, android));
  if (e) {
    const link = linkTo('launch', { to: 'scan', host: p.id, event: e.id });
    return said({ is: 'say', title: e.title, line: 'Check-in open', act: { label: 'Scan', link }, link }, { big: '', small: 'Scan' });
  }
  const next = h.events.filter((x) => !x.off && x.start > t).sort((a, b) => a.start - b.start)[0];
  const link = next ? linkTo('launch', { to: 'event', host: p.id, event: next.id }) : landingOf(p);
  return said({ is: 'say', title: 'No door open', line: next ? `${next.title}, ${whenOf(next.start, t, android)}` : '', link }, { big: '0', small: 'open' });
}

/** Both widgets at `t`, for every host the account has. Signed out (`who` null), nothing of anyone's. */
export function launchPlan(k: Kept, who: Who | null, t: number, android: boolean): { Events: Shown; Door: Shown } {
  const mine = who ? places(who) : [];
  if (!who || !mine.length) {
    const link = home('launch');
    const none = said({ is: 'say', title: 'Your events here', line: 'Sales and the door', act: { label: who ? 'Open' : 'Sign in', link }, link }, { big: '', small: who ? 'Open' : 'Sign in' }, 'Event Partner');
    return { Events: { hosts: {}, picked: '', none }, Door: { hosts: {}, picked: '', none } };
  }
  const link = linkTo('launch', { to: 'pick' });
  const none = said({ is: 'say', title: 'Which host?', line: onTeams(adminHosts(who.me).length), act: { label: 'Choose', link }, link }, { big: '', small: 'Choose' });
  const picked = on(who);
  const each = (f: typeof doorOf) =>
    Object.fromEntries(mine.map((p) => [p.id, f(p, k.hosts[p.id], doorOpen(k.door, t) && k.door.host === p.id ? k.door : undefined, p.id === picked, t, android)]));
  return { Events: { hosts: each(eventsCards), picked, none }, Door: { hosts: each(doorOf), picked, none } };
}

/** When what they say changes by itself: a door opens or closes, a day word moves on, a number gets old. */
export const launchMoments = (k: Kept, t: number): number[] => {
  const ats = [...Object.values(k.hosts).map((h) => h.at), ...(k.door ? [k.door.at] : [])];
  return momentsOf(t, [
    ...ats.flatMap((at) => [at + STALE, indiaMidnight(at) + DAY]),
    ...(k.door ? [(k.door.closes ?? k.door.at + DAY) + 1] : []),
    ...Object.values(k.hosts).flatMap((h) => h.events.flatMap((e) => [e.start - DAY, closesAt(e) + 1, ...[-1, 0, 1, 2].map((n) => indiaMidnight(e.start) + n * DAY)])),
  ]);
};

/** The long-press menu, by role: an Admin's, an Event lead's or door staff's. None signed out. */
export function launchMenu(k: Kept, who: Who | null, t: number): MenuItem[] {
  const mine = who ? places(who) : [];
  const p = mine.find((x) => x.id === on(who!)) ?? mine[0];
  if (!p) return [];
  const h = k.hosts[p.id];
  const door = doorOpen(k.door, t) && k.door.host === p.id ? k.door : undefined;
  const open = h?.events.filter((e) => isOpen(e, t)).sort((a, b) => a.start - b.start) ?? [];
  const e = open.find((x) => x.id === door?.event) ?? open[0];
  const event = door?.event ?? e?.id ?? (p.role === 'crew' ? p.event : undefined);
  const title = door?.title ?? e?.title;
  const go = { host: p.id, event };
  const scan: MenuItem[] = event ? [{ id: 'scan', title: 'Scan', ...(title && { subtitle: e ? `${title}, ${hm(e.start)}` : title }), icon: 'scan', link: linkTo('launch', { to: 'scan', ...go }) }] : [];
  if (p.role === 'crew') return [...scan, { id: 'find', title: 'Find someone', icon: 'find', link: linkTo('launch', { to: 'find', ...go }) }];
  if (p.role === 'lead') {
    const its = { host: p.id, event: h?.events[0]?.id ?? p.event }; // the one last opened
    const name = h?.events[0]?.title;
    return [...scan, ...(name ? [{ id: 'event', title: name, icon: 'day', link: linkTo('launch', { to: 'event', ...its }) }] : []), { id: 'messages', title: 'Messages', icon: 'chat', link: linkTo('launch', { to: 'messages', ...its }) }];
  }
  const inbox: MenuItem = { id: 'inbox', title: 'Inbox', icon: 'inbox', link: linkTo('launch', { to: 'inbox' }) };
  if (!on(who!)) return [inbox]; // several hosts and none picked: which one's new event, or money?
  return [...scan, { id: 'new', title: 'New event', icon: 'plus', link: linkTo('launch', { to: 'new', host: p.id }) }, inbox, { id: 'money', title: 'Money', icon: 'money', link: linkTo('launch', { to: 'money', host: p.id }) }];
}
