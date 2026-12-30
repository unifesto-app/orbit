import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DashboardStats, MyPapers, PmBoard, PmTaskRow, Staff } from '@orbit/contract';

import { target } from './routes.ts';
import { type Card, type Known, linkedPage, linkTo, lockAt, menuFor, moveFor, needsAt, OUT, papersOf, ticketsOf, timeline, todayAt, workAt } from './widgetPlan.ts';

const ms = (iso: string) => Date.parse(`${iso}:00+05:30`);
const NOW = ms('2027-01-09T18:40'); // the boards' Saturday
const staff = (...pages: string[]): Staff => ({ owner: false, pages, features: [], confirmed: true });
const owner: Staff = { ...staff(), owner: true };

// Whole answers, as the API sends them, with everything that must never get out.
const SECRETS = ['Fix the leak', 'secret notes', 'HQ77', 'Non-disclosure', 'agreement body', 'Meera', 'Arjun', 'Moon Room', '98480', 'meera@', '7654321', '7,65', '76.5', '1234567', '₹', '4321987'];
const days = (n: number) => Array.from({ length: 30 }, (_, i) => ({ day: new Date(ms('2027-01-09T12:00') - (29 - i) * 86_400_000).toISOString().slice(0, 10), count: n + i }));
const dash = (waiting: DashboardStats['waiting'] = { requests: 3, support: 5, reports: 2, payouts: 1, disputes: 6, refunds: 0, tickets: 4 }): DashboardStats => ({
  people: { total: 4321987, today: 18, week: 103, prevWeek: 100, days: days(1), active: { day: 212, week: 108, month: 900, prevWeek: 100, days: days(183) } },
  revenue: { week: 7654321, prevWeek: 7654321, orbitWeek: 1234567, today: 7654321, days: days(7654321) },
  bookings: { week: 1234567, prevWeek: 1, checkInRate: 0.5, today: 1234567 },
  waiting,
});
const task = (dueDate: string | null, more: Partial<PmTaskRow> = {}): PmTaskRow => ({
  key: 'HQ77', track: 'HQ', title: 'Fix the leak, call Meera 98480 22338', status: 'NEXT', owner: 'Arjun Rao', dueDate, labels: ['secret notes'], sortOrder: 0, updatedAt: '2027-01-01T00:00:00Z',
  assignee: { id: 'me', name: 'Meera Pillai' }, team: null, priority: 'normal', ...more,
});
const board = (...tasks: PmTaskRow[]): PmBoard => ({ tracks: [], tasks, staff: [{ id: 'me', name: 'Meera Pillai' }], teams: [] });
const papers = (open: number): MyPapers => ({
  papers: Array.from({ length: open + 1 }, (_, i) => ({
    id: `p${i}`, slug: 'nda', audience: 'staff', title: 'Non-disclosure for meera@x.in', version: 1, host: { id: 'h', name: 'The Moon Room' }, body: 'agreement body ₹76.5', requestedAt: '2027-01-01T00:00:00Z', signedAt: i ? null : '2027-01-02T00:00:00Z', typedName: i ? null : 'Meera Pillai',
  })),
});
const known = (who: Staff | null, tasks: PmTaskRow[] = [], toSign = 0, waiting?: DashboardStats['waiting']): Known => ({ staff: who, dash: { stats: dash(waiting), at: NOW }, papers: papersOf(papers(toSign), NOW), tickets: ticketsOf(board(...tasks), 'me', NOW) });
const is = <K extends Card['is']>(c: Card | null, k: K) => (assert.equal(c?.is, k), c as Extract<Card, { is: K }>);
const said = (c: Card | null) => (c?.is === 'note' ? [c.title, c.line, c.button] : c?.is === 'count' ? [c.n, c.words, c.first, c.then] : []);

const all = (k: Known) => [false, true].flatMap((fixed) => [workAt(k, NOW, fixed), needsAt(k, NOW, fixed), todayAt(k, NOW, fixed), lockAt(k, NOW, fixed)]);

test('counts only: no title, paper, person, rupees, phone or email, whatever the answers carry', () => {
  const states = [known(owner, [task('2027-01-09'), task(null)], 2), known(owner, [task('2027-01-02')], 1), known(owner, [], 2), known(owner), known(null, [], 2), known(staff('payments', 'payouts'))];
  const json = JSON.stringify(states.flatMap((k) => [all(k), timeline(workAt, k, NOW), timeline(needsAt, k, NOW), timeline(lockAt, k, NOW), timeline(todayAt, k, NOW), menuFor(k.staff, true), menuFor(k.staff, false)]));
  for (const secret of SECRETS) assert.ok(!json.includes(secret), secret);
  assert.ok(json.includes('need you'));
});

test('your work: tickets, due today, papers; then late by itself at India’s midnight', () => {
  const k = known(owner, [task('2027-01-09'), task('2027-01-20'), task(null), task(null), task('2027-01-01', { status: 'DONE' }), task('2027-01-01', { assignee: { id: 'you', name: 'Arjun' } })], 1);
  const line = timeline(workAt, k, NOW);
  assert.deepEqual(said(line[0]!.card), ['4', 'tickets for you', '1 due today', '1 paper to sign']);
  assert.equal(is(line[0]!.card, 'count').checked, 'Checked at 6:40 PM');
  assert.equal(line[1]!.date.getTime(), ms('2027-01-10T00:00'));
  assert.deepEqual(said(line[1]!.card), ['1 ticket is late', 'Due yesterday', 'Open']);
  assert.equal(is(line[1]!.card, 'note').checked, 'Checked 9 Jan, 6:40 PM');
  assert.deepEqual(said(line[2]!.card), ['1 ticket is late', 'Due Sat 9 Jan', 'Open']);
  assert.deepEqual(said(line.at(-1)!.card), ['2 tickets are late', 'Oldest due Sat 9 Jan', 'Open']);
  // Android draws once, so its words are dates.
  assert.deepEqual(said(workAt(k, NOW, true)), ['4', 'tickets for you', '1 due Sat 9 Jan', '1 paper to sign']);
});

test('your work: a new joiner’s papers, papers alone, all clear, and nothing until both are read', () => {
  assert.deepEqual(said(workAt(known(null, [], 2), NOW)), ['2 papers to sign', 'Sign before you start', 'Read and sign']);
  assert.deepEqual(workAt(known(null), NOW), OUT);
  assert.deepEqual(said(workAt(known(owner, [], 1), NOW)), ['1 paper to sign', undefined, 'Read and sign']);
  assert.deepEqual([is(workAt(known(owner), NOW), 'note').title, is(workAt(known(owner), NOW), 'note').checked], ['All clear', 'Checked at 6:40 PM']);
  assert.equal(workAt({ staff: owner, papers: { toSign: 0, at: NOW } }, NOW), null);
});

test('many due dates: at most 15 entries, the last one in dates', () => {
  const k = known(owner, Array.from({ length: 28 }, (_, i) => task(`2027-02-${String(i + 1).padStart(2, '0')}`)));
  const line = timeline(workAt, k, NOW);
  assert.equal(line.length, 15);
  assert.ok(!JSON.stringify(line.at(-1)).match(/today|yesterday/));
});

test('needs you: this role’s lists, longest first, and they add up', () => {
  const c = is(needsAt(known(owner), NOW), 'count');
  assert.deepEqual(said(c), ['11', 'need you', '5 support threads', '3 host requests']); // not their 4 tickets, nor disputes, which has no page yet
  assert.deepEqual(c.cells.map((x) => `${x.n} ${x.words}`), ['5 support threads', '3 host requests', '2 reports', '1 payout']);
  assert.equal(c.today?.active, '212');
  const five = is(needsAt(known(owner, [], 0, { requests: 3, support: 5, reports: 2, payouts: 1, papers: 4 }), NOW), 'count');
  assert.deepEqual(five.cells.map((x) => `${x.n} ${x.words}`), ['5 support threads', '4 papers out', '3 host requests', '3 more']);
  // A role that lost a page: its count goes, though the answer still has it.
  const one = is(needsAt(known(staff('support')), NOW), 'count');
  assert.deepEqual([one.n, one.words, one.first, one.today, linkedPage(one.link)], ['5', 'support threads', undefined, undefined, '/support']);
  assert.equal(is(needsAt(known(staff('website')), NOW), 'note').title, 'All clear');
});

test('lock screen: the line, the long one, and their tickets in the round one', () => {
  const l = lockAt(known(owner), NOW)!;
  assert.deepEqual([l.title, l.line, l.brief, l.tickets?.n, l.tickets?.at], ['11 need you', '5 support threads, 3 host requests', '11 need you at 6:40 PM', '4', '6:40 PM']);
  const [, next] = timeline(lockAt, known(owner), NOW);
  assert.deepEqual([next!.card.brief, next!.card.tickets?.at], ['11 need you 9 Jan, 6:40 PM', '9 Jan']);
});

test('orbit today: only with Analytics, and yesterday’s numbers never read as today’s', () => {
  const [first, next] = timeline(todayAt, known(staff('analytics')), NOW);
  const t = is(first!.card, 'today').today;
  assert.deepEqual([t.active, t.activeWords, t.activeUp, t.joined, t.joinedWords, t.joinedUp, t.bars.length, t.bars.at(-1)], ['212', 'active today', '+8%', '18', 'sign-ups today', '+3%', 14, 1]);
  assert.equal(next!.date.getTime(), ms('2027-01-10T00:00'));
  assert.equal(is(next!.card, 'today').today.activeWords, 'active 9 Jan');
  assert.equal(is(todayAt(known(staff('support')), NOW), 'note').line, 'Not open to your role');
});

test('on Android no words go stale', () => {
  for (const k of [known(owner, [task('2027-01-09')], 1), known(owner, [task('2027-01-08')]), known(owner)]) {
    const words = JSON.stringify([workAt(k, NOW, true), needsAt(k, NOW, true), todayAt(k, NOW, true), lockAt(k, NOW, true)]);
    assert.ok(!/ today|yesterday|Checked at/.test(words), words);
  }
});

test('signed out, or access ended: nothing of theirs is left', () => {
  const k = known(null);
  assert.deepEqual([workAt(k, NOW), needsAt(k, NOW), todayAt(k, NOW)], [OUT, OUT, OUT]);
  assert.equal(lockAt(k, NOW)!.title, 'Orbit HQ');
  assert.ok(!/\d/.test(JSON.stringify([OUT, lockAt(k, NOW)]).replaceAll('%2F', '')));
});

test('the menu: only pages they can open, and at most 10 characters on Android', () => {
  assert.deepEqual(menuFor(owner, false).map((i) => i.title), ['Search', 'My tickets', 'Support', 'Host requests']);
  assert.deepEqual(menuFor(staff('support'), false).map((i) => i.title), ['Search', 'My tickets', 'Support']);
  assert.deepEqual(menuFor(undefined, true).map((i) => i.title), ['Sign in']);
  assert.deepEqual(menuFor(null, false), []);
  for (const i of [...menuFor(owner, true), ...menuFor(undefined, true)]) assert.ok(i.title.length <= 10, i.title);
});

test('every link names a page of the app, and no other link is taken', () => {
  const links = [...JSON.stringify(all(known(owner, [task(null)], 1, { requests: 1, verifyRequests: 1, ownerRequests: 1, support: 1 }))).matchAll(/orbithq:[^"]+/g)].map((m) => linkedPage(m[0]));
  for (const l of [...links, ...menuFor(owner, false).map((i) => i.href)]) assert.ok(l === '/' || l === '/search' || (l && target(l)), String(l));
  assert.equal(linkedPage(linkTo('/requests?kind=verify')), '/requests?kind=verify');
  for (const other of ['orbithq://tickets', 'orbithq://', 'https://x.in/open?to=%2F', 'orbithq://open?to=%E0%A4%A']) assert.equal(linkedPage(other), null);
});

test('a tap from outside: dropped signed out, held while locked, and never closes what is being typed to show Home', () => {
  const at = { signedIn: true, ready: true, staff: true, path: '/' };
  assert.equal(moveFor('/tickets', { ...at, signedIn: false, ready: false }), 'drop'); // never the next account's
  assert.equal(moveFor('/tickets', { ...at, ready: false }), 'wait');
  assert.equal(moveFor('/tickets', { ...at, staff: false }), 'drop');
  assert.equal(moveFor('/tickets', at), 'page');
  assert.equal(moveFor('/', at), 'drop'); // already there
  assert.equal(moveFor('/search', at), 'tab');
  assert.equal(moveFor('/', { ...at, path: '/search' }), 'tab');
  assert.equal(moveFor('/', { ...at, path: '/broadcasts/new' }), 'drop');
  assert.equal(moveFor('/search', { ...at, path: '/broadcasts/new' }), 'close');
});
