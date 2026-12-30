// What Orbit HQ's widgets and icon menu are given (widgets/), pure for Node's tests (widgetPlan.test.ts). They sit on the
// home and lock screens, so it's a closed list: counts, their words, a share per day and a page of ours. Never a ticket's
// title, a paper's name, a person, rupees, a phone or an email, though the answers read for them carry all of these.
// Every number says when it was checked. iPhone moves the words on by itself at India's midnight (the timelines);
// Android can't, so there (`fixed`) every day is written as its date, which stays true.
import type { DashboardStats, MyPapers, PmBoard, Staff } from '@orbit/contract';
import { changeOf, clock, dayLabel, plural, short } from '@orbit/mobile/format';

import { allowed } from './routes.ts';
import { dueLabel, indiaToday, ticketsIn } from './tickets.ts';
import { WAITING } from './waiting.ts';

/** What this launch has read, each with when. `staff`: null signed out, or signed in without staff access. */
export type Known = {
  staff: Staff | null;
  dash?: { stats: DashboardStats; at: number };
  papers?: { toSign: number; at: number };
  tickets?: { due: (string | null)[]; at: number }; // a due date, or none, for each open one of theirs
};
export const papersOf = (p: MyPapers, at: number): Known['papers'] => ({ toSign: p.papers.filter((x) => !x.signedAt).length, at });
export const ticketsOf = (b: PmBoard, me: string, at: number): Known['tickets'] => ({ due: ticketsIn(b, 'mine', me).map((t) => t.dueDate), at });

export type Cell = { n: string; words: string; link: string };
export type Today = { active: string; activeWords: string; activeUp?: string; joined: string; joinedWords: string; joinedUp?: string; bars: number[]; days: string };
export type Card =
  | { is: 'note'; title: string; line?: string; button?: string; checked?: string; today?: Today; link: string }
  | { is: 'count'; n: string; words: string; first?: string; then?: string; cells: Cell[]; checked: string; today?: Today; link: string }
  | { is: 'today'; today: Today; checked: string; link: string };
export type LockCard = { title: string; line: string; brief: string; checked: string; link: string; tickets?: { n: string; words: string; at: string; link: string } };

/** The app's page for one of HQ's own paths; app/+native-intent.ts holds it until the app is unlocked. */
export const linkTo = (href: string) => `orbithq://open?to=${encodeURIComponent(href)}`;
/** The page a widget's link names, or null for any other link. */
export function linkedPage(url: string): string | null {
  const to = /^orbithq:\/\/open\/?\?to=([^&#]+)$/.exec(url)?.[1];
  try {
    return to ? decodeURIComponent(to) : null;
  } catch {
    return null; // a broken %-escape
  }
}

const DAY = 86_400_000;
const midnight = (day: string) => Date.parse(`${day}T00:00:00+05:30`);
const isToday = (at: number, now: number, fixed: boolean) => !fixed && indiaToday(at) === indiaToday(now);
const when = (at: number, now: number, fixed: boolean) => (isToday(at, now, fixed) ? `at ${clock(new Date(at))}` : `${dayLabel(indiaToday(at))}, ${clock(new Date(at))}`);
const checked = (at: number, now: number, fixed: boolean) => `Checked ${when(at, now, fixed)}`;

/** Signed out, or staff access ended: nothing of theirs. */
export const OUT: Card = { is: 'note', title: 'Orbit HQ', line: 'Staff only', button: 'Sign in', link: linkTo('/') };
const LOCK_OUT: LockCard = { title: 'Orbit HQ', line: 'Staff only', brief: 'Orbit HQ', checked: '', link: linkTo('/') };

/** Your work: their tickets and papers. Null while either hasn't been read. */
export function workAt({ staff, papers, tickets }: Known, now: number, fixed = false): Card | null {
  const toSign = papers?.toSign ? `${papers.toSign} ${plural(papers.toSign, 'paper')} to sign` : undefined;
  // Someone joining: papers come first, and Home is where their invite lists them.
  if (!staff) return papers && toSign ? { is: 'note', title: toSign, line: 'Sign before you start', button: 'Read and sign', checked: checked(papers.at, now, fixed), link: linkTo('/') } : OUT;
  if (!papers || !tickets) return null;
  const seen = checked(Math.min(papers.at, tickets.at), now, fixed);
  const link = linkTo('/tickets');
  const today = indiaToday(now);
  const due = tickets.due.filter((d) => d !== null).sort();
  const late = due.filter((d) => d < today);
  if (late.length) {
    const day = !fixed && midnight(late[0]!) + DAY === midnight(today) ? 'yesterday' : dueLabel(late[0]!, today);
    return { is: 'note', title: `${late.length} ${plural(late.length, 'ticket is', 'tickets are')} late`, line: `${late.length > 1 ? 'Oldest due' : 'Due'} ${day}`, button: 'Open', checked: seen, link };
  }
  const n = tickets.due.length;
  if (!n) return toSign ? { is: 'note', title: toSign, button: 'Read and sign', checked: seen, link: linkTo('/papers') } : { is: 'note', title: 'All clear', checked: seen, link };
  const next = due[0];
  const first = next && `${due.filter((d) => d === next).length} due ${!fixed && next === today ? 'today' : dueLabel(next, today)}`;
  return { is: 'count', n: short(n), words: plural(n, 'ticket for you', 'tickets for you'), ...(first && { first }), ...(toSign && { then: toSign }), cells: [], checked: seen, link };
}

function todayOf({ staff, dash }: Known, now: number, fixed: boolean): Today | undefined {
  const people = dash?.stats.people;
  if (!dash || !people || !allowed(staff, '/analytics')) return undefined;
  const days = (people.active.days ?? []).slice(-14);
  const most = Math.max(...days.map((d) => d.count), 1);
  const day = isToday(dash.at, now, fixed) ? 'today' : dayLabel(indiaToday(dash.at));
  const up = changeOf(people.active.week, people.active.prevWeek)?.text;
  const joinedUp = changeOf(people.week, people.prevWeek)?.text;
  return {
    active: short(people.active.day),
    activeWords: `active ${day}`,
    ...(up && { activeUp: up }),
    joined: short(people.today),
    joinedWords: `${plural(people.today, 'sign-up')} ${day}`,
    ...(joinedUp && { joinedUp }),
    bars: days.map((d) => Math.round((d.count / most) * 100) / 100),
    days: day === 'today' ? 'People active, last 14 days' : `People active, 14 days to ${day}`,
  };
}

/** The lists that wait on this person's role, the longest first. Their own tickets are Your work's, so not in the total. */
function waitingOf({ staff, dash }: Known) {
  const waiting = dash?.stats.waiting ?? {};
  return WAITING.flatMap((w) => {
    const n = waiting[w.key] ?? 0;
    if (n < 1 || w.key === 'tickets' || !allowed(staff, w.href.split('?')[0]!)) return [];
    const [one, many] = w.brief ?? [w.one, w.many];
    return [{ n, words: plural(n, one, many), link: linkTo(w.href) }];
  }).sort((a, b) => b.n - a.n);
}

/** Needs you. Null until the dashboard has been read. */
export function needsAt(k: Known, now: number, fixed = false): Card | null {
  if (!k.staff) return OUT;
  if (!k.dash) return null;
  const lists = waitingOf(k);
  const today = todayOf(k, now, fixed);
  const seen = { checked: checked(k.dash.at, now, fixed), ...(today && { today }) };
  if (!lists.length) return { is: 'note', title: 'All clear', ...seen, link: linkTo('/') };
  const total = lists.reduce((sum, l) => sum + l.n, 0);
  // Four cells: past that the last one holds the rest, so they still add up to the total.
  const shown = lists.length > 4 ? [...lists.slice(0, 3), { n: total - lists[0]!.n - lists[1]!.n - lists[2]!.n, words: 'more', link: linkTo('/') }] : lists;
  const cells = shown.map((l) => ({ ...l, n: short(l.n) }));
  const [a, b] = cells;
  if (!b) return { is: 'count', n: a!.n, words: a!.words, cells, ...seen, link: a!.link }; // one role: a single list
  return { is: 'count', n: short(total), words: plural(total, 'needs you', 'need you'), first: `${a!.n} ${a!.words}`, then: `${b.n} ${b.words}`, cells, ...seen, link: linkTo('/') };
}

/** Needs you on the lock screen, and Android's short one. */
export function lockAt(k: Known, now: number, fixed = false): LockCard | null {
  if (!k.staff) return LOCK_OUT;
  const card = needsAt(k, now, fixed);
  if (!card || !k.dash || card.is === 'today') return null;
  const { at, stats } = k.dash;
  const title = card.is === 'note' ? card.title : `${card.n} ${card.words}`;
  const mine = stats.waiting?.tickets;
  return {
    title,
    line: card.is === 'count' && card.then ? `${card.first}, ${card.then}` : '',
    brief: `${title} ${when(at, now, fixed)}`,
    checked: card.checked!,
    link: card.link,
    ...(mine !== undefined && { tickets: { n: short(mine), words: plural(mine, 'ticket'), at: isToday(at, now, fixed) ? clock(new Date(at)) : dayLabel(indiaToday(at)), link: linkTo('/tickets') } }),
  };
}

/** Orbit today, for a role that opens Analytics. Null until the dashboard has been read. */
export function todayAt(k: Known, now: number, fixed = false): Card | null {
  if (!k.staff) return OUT;
  if (!k.dash) return null;
  const today = todayOf(k, now, fixed);
  return today ? { is: 'today', today, checked: checked(k.dash.at, now, fixed), link: linkTo('/analytics') } : { is: 'note', title: 'Orbit today', line: 'Not open to your role', link: linkTo('/') };
}

const MOST = 14;
/** A widget over time: as it is now, then at each midnight that changes it. Past MOST, one last entry in dates. */
export function timeline<T>(draw: (k: Known, now: number, fixed?: boolean) => T | null, k: Known, now: number): { date: Date; card: T }[] {
  const reads = [k.dash, k.papers, k.tickets].flatMap((x) => (x ? [midnight(indiaToday(x.at)) + DAY] : []));
  // A ticket's own midnights: due today, late, and late since longer than yesterday.
  const dues = (k.tickets?.due ?? []).flatMap((d) => (d ? [0, 1, 2].map((x) => midnight(d) + x * DAY) : []));
  const out: { date: Date; card: T }[] = [];
  let last = '';
  for (const t of [now, ...[...new Set([...reads, ...dues])].filter((x) => x > now).sort((a, b) => a - b)]) {
    const card = draw(k, t, out.length === MOST);
    if (!card) return [];
    const text = JSON.stringify(card);
    if (text === last) continue;
    last = text;
    out.push({ date: new Date(t), card });
    if (out.length > MOST) break;
  }
  return out;
}

export type MenuItem = { id: 'search' | 'tickets' | 'support' | 'requests' | 'login'; title: string; href: string };
/** The icon's long-press menu: the pages they can open. `staff` undefined: signed out. Android shows at most 10
 * characters, so its Host requests is Requests. */
/** What a tap that asks for `href` does. Signed out it's dropped, never kept for whoever signs in next; locked, it waits.
 * From a page over the tabs, Home only brings the app forward, so nothing typed there is lost, and Search closes it. */
export function moveFor(href: string, at: { signedIn: boolean; ready: boolean; staff: boolean; path: string }): 'drop' | 'wait' | 'page' | 'tab' | 'close' {
  const tab = (p: string) => p === '/' || p === '/search';
  if (!at.signedIn) return 'drop';
  if (!at.ready) return 'wait';
  if (!at.staff || href === at.path) return 'drop';
  if (!tab(href)) return 'page';
  if (tab(at.path)) return 'tab';
  return href === '/' ? 'drop' : 'close';
}

export function menuFor(staff: Staff | null | undefined, android: boolean): MenuItem[] {
  if (staff === undefined) return [{ id: 'login', title: 'Sign in', href: '/' }];
  if (!staff) return [];
  return [
    { id: 'search', title: 'Search', href: '/search' },
    ...([
      { id: 'tickets', title: 'My tickets', href: '/tickets' },
      { id: 'support', title: 'Support', href: '/support' },
      { id: 'requests', title: android ? 'Requests' : 'Host requests', href: '/requests' },
    ] as const).filter((i) => allowed(staff, i.href)),
  ];
}
