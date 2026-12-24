import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type ApplicationAdmin, Opening, type CareersStats, type OpeningAdmin } from '@orbit/contract';

import { nextPage } from './lists.ts';
import {
  afterDelete,
  afterOpening,
  afterOpeningGone,
  afterSave,
  afterStatus,
  appChips,
  applicantLines,
  appRow,
  careersFacts,
  dayBars,
  draftOf,
  draftReady,
  type Held,
  made,
  nextStatus,
  openingBody,
  openingRow,
  resumeName,
  resumePath,
  webLink,
  withPage,
} from './careers.ts';

process.env.TZ = 'America/Los_Angeles'; // India's time whatever the phone's zone
const NOW = Date.parse('2026-12-23T10:30:00+05:30'); // a Wednesday

const opening = (over: Partial<OpeningAdmin> = {}): OpeningAdmin => ({
  id: 'o1',
  slug: 'community-intern',
  title: 'Community intern',
  team: 'Community',
  place: 'Hyderabad',
  kind: 'intern',
  about: 'Run our rooms.',
  does: ['Host meetups'],
  needs: ['Loves people'],
  status: 'open',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  applications: 3,
  fresh: 2,
  ...over,
});
const app = (id: string, over: Partial<ApplicationAdmin> = {}): ApplicationAdmin => ({
  id,
  name: 'Sneha Patil',
  email: 'sneha@example.com',
  status: 'new',
  createdAt: '2026-12-23T10:12:00+05:30',
  ...over,
});

test('Careers: the four numbers, the bars and an opening row', () => {
  const t = { total: 2140, today: 6, week: 31, visitors: 1000, funnel: { list: 0, opening: 0, applied: 32 }, days: Array.from({ length: 30 }, (_, i) => ({ day: `d${i}`, count: 1 })) } as unknown as CareersStats;
  assert.deepEqual(
    careersFacts(t).map((f) => f.value),
    ['2,140', '6', '31', '3.2%'],
  );
  assert.equal(careersFacts({ ...t, visitors: 0 }).at(-1)!.value, '–');
  const b = dayBars(t);
  assert.equal(b.days.length, 14);
  assert.equal(b.days.at(-1)!.day, 'd29');
  assert.equal(b.sum, '14');
  assert.deepEqual(openingRow(opening()), { title: 'Community intern', sub: 'Hyderabad · 3 applied', tag: { text: '2 new', tone: 'act' } });
  assert.deepEqual(openingRow(opening({ fresh: 0, status: 'closed' })).tag, { text: 'Closed', tone: 'plain' });
});

test('applications: chips count once every page is read; rows and lines in India time', () => {
  const p = withPage({ list: null, opening: null, apps: null }, 'o1', { items: [app('a'), app('b', { status: 'reviewing' })], total: 3, page: 1, pageSize: 2 });
  const chips = appChips(opening(), p);
  assert.deepEqual(chips.map((c) => c.count), [2, undefined, undefined, undefined, undefined]); // part of the list: New's only
  const all = withPage({ list: null, opening: null, apps: p }, 'o1', { items: [app('c', { status: 'reviewing' })], total: 3, page: 2, pageSize: 2 });
  assert.deepEqual(appChips(opening(), all).map((c) => c.count), [2, 2, 0, undefined, undefined]);
  assert.deepEqual(appRow(app('a'), NOW), { title: 'Sneha Patil', sub: 'Today' });
  assert.equal(appRow(app('a', { createdAt: '2026-12-22T23:50:00+05:30' }), NOW).sub, 'Yesterday');
  const l = applicantLines(app('a', { phone: '+91 90000 12345', linkedin: 'https://linkedin.com/in/x', link: 'javascript:alert(1)', note: 'Hi' }), NOW);
  assert.equal(l.applied, 'Today 10:12');
  assert.equal(l.status, 'New');
  assert.equal(l.linkedin, 'https://linkedin.com/in/x');
  assert.equal(l.work, null); // never anything but a web link
  assert.equal(webLink(undefined), null);
});

test('Move to goes along the pipeline and stops at Rejected or Hired', () => {
  assert.equal(nextStatus('new'), 'reviewing');
  assert.equal(nextStatus('reviewing'), 'shortlisted');
  assert.equal(nextStatus('shortlisted'), 'hired');
  assert.equal(nextStatus('rejected'), null);
  assert.equal(nextStatus('hired'), null);
});

test('a résumé opens under the API’s own file name, which openFile takes', () => {
  assert.equal(resumeName('Sneha Patil'), 'sneha-patil-resume.pdf');
  assert.equal(resumeName('  José  Núñez!! '), 'jose-nu-n-ez-resume.pdf'); // the API's rule as it is, marks and all
  assert.equal(resumeName('स्नेहा'), 'resume-resume.pdf');
  for (const n of ['Sneha Patil', '../x', 'स्नेहा']) assert.match(resumeName(n), /^[\w-]+\.pdf$/);
  assert.equal(resumePath('a b/c'), '/galaxy/applications/a%20b%2Fc/resume');
});

test('the opening form sends every field Galaxy’s form sends, and the API takes it', () => {
  const d = {
    ...draftOf(),
    title: 'Product designer',
    team: 'Design',
    place: 'Remote in India',
    kind: 'contract' as const,
    pay: '  ₹8–12 lakh a year ',
    about: 'One.\r\n\r\nTwo.',
    does: 'Draw\n\n  Ship  \n',
    needs: 'Taste',
    status: 'open' as const,
  };
  const r = openingBody(d);
  assert.ok('body' in r);
  assert.deepEqual(r.body, {
    title: 'Product designer',
    team: 'Design',
    place: 'Remote in India',
    kind: 'contract',
    pay: '₹8–12 lakh a year',
    about: 'One.\n\nTwo.',
    does: ['Draw', 'Ship'],
    needs: ['Taste'],
    status: 'open',
  });
  assert.deepEqual(Object.keys(r.body).sort(), Object.keys(Opening.shape).sort()); // every field
  assert.ok(Opening.safeParse(r.body).success);
  const noPay = openingBody({ ...d, pay: '  ' });
  assert.ok('body' in noPay && !('pay' in noPay.body)); // left out, as Galaxy does
  // A saved opening comes back as it was.
  const o = opening({ pay: '₹1' });
  const again = openingBody(draftOf(o));
  assert.ok('body' in again);
  assert.deepEqual(again.body, { title: o.title, team: o.team, place: o.place, kind: o.kind, pay: '₹1', about: o.about, does: o.does, needs: o.needs, status: o.status });
});

test('the form’s limits are Galaxy’s, in its words', () => {
  const d = { ...draftOf(), title: 't', team: 't', place: 'p', about: 'a' };
  assert.equal(draftReady(d), true);
  assert.equal(draftReady({ ...d, about: '  ' }), false);
  assert.deepEqual(openingBody({ ...d, does: Array.from({ length: 13 }, (_, i) => `l${i}`).join('\n') }), { error: 'What you’ll do: 12 lines at most.' });
  assert.deepEqual(openingBody({ ...d, needs: `ok\n${'x'.repeat(201)}` }), { error: 'What we’re looking for, line 2: 200 characters at most.' });
  assert.ok('body' in openingBody({ ...d, needs: 'x'.repeat(200) }));
});

test('held: a status, a delete and a save patch the list, the opening and its counts', () => {
  const o = opening();
  const apps = withPage({ list: null, opening: null, apps: null }, 'o1', { items: [app('a'), app('b')], total: 2, page: 1, pageSize: 50 });
  let h: Held = { list: [o, opening({ id: 'o2' })], opening: o, apps };
  h = { ...h, ...afterStatus(h, 'a', 'reviewing') };
  assert.equal(h.apps!.items[0]!.status, 'reviewing');
  assert.equal(h.opening!.fresh, 1);
  assert.equal(h.list![0]!.fresh, 1);
  assert.deepEqual(afterStatus(h, 'a', 'reviewing'), {}); // no change
  h = { ...h, ...afterDelete(h, 'b') };
  assert.deepEqual(h.apps!.items.map((x) => x.id), ['a']);
  assert.equal(h.apps!.total, 1);
  assert.equal(h.opening!.applications, 2);
  assert.equal(h.opening!.fresh, 0);
  const withPay = opening({ pay: '₹1' });
  const body = openingBody({ ...draftOf(withPay), title: ' New title ', pay: '' });
  assert.ok('body' in body);
  const saved = afterSave(withPay, body.body, '2026-12-23T05:00:00.000Z');
  assert.equal(saved.title, 'New title');
  assert.ok(!('pay' in saved)); // a cleared pay is gone, not kept from before
  h = { ...h, ...afterOpening(h, saved) };
  assert.equal(h.list![0]!.title, 'New title');
  assert.equal(h.opening!.updatedAt, '2026-12-23T05:00:00.000Z');
  const fresh = made({ ...o, title: 'Ops' }, { id: 'o3', slug: 'ops' }, 'now');
  h = { ...h, ...afterOpening(h, fresh) };
  assert.deepEqual(h.list!.map((x) => x.id), ['o3', 'o1', 'o2']);
  assert.equal(h.opening!.id, 'o1'); // the one shown stays
  h = { ...h, ...afterOpeningGone(h, 'o1') };
  assert.deepEqual(h.list!.map((x) => x.id), ['o3', 'o2']);
  assert.equal(h.opening, null);
  assert.equal(h.apps, null);
});

test('a delete with pages still to read steps back a page, so More reads the row that moved up', () => {
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => app(`a${from + i}`));
  const p1 = withPage({ list: null, opening: null, apps: null }, 'o1', { items: rows(0, 50), total: 120, page: 1, pageSize: 50 });
  const p2 = withPage({ list: null, opening: null, apps: p1 }, 'o1', { items: rows(50, 50), total: 120, page: 2, pageSize: 50 });
  let h: Held = { list: null, opening: opening({ applications: 120 }), apps: p2 };
  h = { ...h, ...afterDelete(h, 'a3') };
  assert.equal(h.apps!.page, 1);
  assert.equal(nextPage(h.apps), 2);
  // On the API a3 is gone, so page 2 is now a51..a100: the repeats drop and a100, which moved up, arrives.
  const again = withPage(h, 'o1', { items: rows(51, 50), total: 119, page: 2, pageSize: 50 });
  assert.equal(again.items.length, 100);
  assert.equal(again.items.at(-1)!.id, 'a100');
  const more = withPage({ ...h, apps: again }, 'o1', { items: rows(101, 19), total: 119, page: 3, pageSize: 50 });
  assert.equal(more.items.length, 119);
  assert.equal(new Set(more.items.map((x) => x.id)).size, 119);
  // Two deletes: still page 1 (98 rows left), not 0, so More adds page 2 to the list rather than replacing it.
  let two: Held = { list: null, opening: opening({ applications: 120 }), apps: p2 };
  two = { ...two, ...afterDelete(two, 'a3') };
  two = { ...two, ...afterDelete(two, 'a4') };
  assert.equal(nextPage(two.apps), 2);
  const two2 = withPage(two, 'o1', { items: rows(52, 50), total: 118, page: 2, pageSize: 50 }); // a52..a101 now
  assert.deepEqual(two2.items.slice(-2).map((x) => x.id), ['a100', 'a101']);
  assert.equal(two2.items.length, 100);
  const two3 = withPage({ ...two, apps: two2 }, 'o1', { items: rows(102, 18), total: 118, page: 3, pageSize: 50 });
  assert.equal(new Set(two3.items.map((x) => x.id)).size, 118);
  // Three pages read (150 of 170), two deletes: More reads page 3 again, now a102..a151.
  const p3 = withPage({ list: null, opening: null, apps: p2 }, 'o1', { items: rows(100, 50), total: 170, page: 3, pageSize: 50 });
  let three: Held = { list: null, opening: null, apps: { ...p3, total: 170 } };
  three = { ...three, ...afterDelete(three, 'a3') };
  three = { ...three, ...afterDelete(three, 'a60') };
  assert.equal(nextPage(three.apps), 3);
  const three3 = withPage(three, 'o1', { items: rows(102, 50), total: 168, page: 3, pageSize: 50 });
  assert.equal(three3.items.length, 150);
  assert.deepEqual(three3.items.slice(-2).map((x) => x.id), ['a150', 'a151']);
  // Every row read: the page stays.
  const all = withPage({ list: null, opening: null, apps: null }, 'o1', { items: rows(0, 3), total: 3, page: 1, pageSize: 50 });
  assert.equal(afterDelete({ list: null, opening: null, apps: all }, 'a1').apps!.page, 1);
});
