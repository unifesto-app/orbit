import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type StaffEventRequest, type StaffVerifyRequest, VerifyLink } from '@orbit/contract';

import { afterVerify, decisions, decisionWrite, isId, linkOf, outdated, own, reasonHint, REQUEST_CHIPS, requestFile, requestRow, requestsIn, requestsPath, sentLabel, unbroken, verifyFile } from './requests.ts';

const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const req = (over: Partial<StaffEventRequest> = {}): StaffEventRequest => ({
  id: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  status: 'open',
  note: null,
  host: { name: 'The Daily Grind', kind: 'cafe-meetup', city: 'Hyderabad', about: 'Coffee bar with a small stage.' },
  event: { title: 'Open Mic Night', category: 'comedy', startsAt: '2026-12-13T13:30:00.000Z', venue: 'The Daily Grind', paid: true, expectedSize: 1200 },
  hostId: null,
  eventId: null,
  createdAt: '2026-12-09T05:12:00.000Z',
  updatedAt: '2026-12-09T05:12:00.000Z',
  decidedAt: null,
  user: { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', name: 'Ananya Rao', phone: '+91•••••7781', email: null },
  decidedBy: null,
  ...over,
});
const staff = (owner = false) => ({ owner, pages: ['requests'], features: [], confirmed: true });

test('no answers on your own request; the platform owner may', () => {
  const mine = req({ user: { ...req().user, id: ME } });
  assert.equal(own({ id: ME, staff: staff() }, mine), true);
  assert.deepEqual(decisions({ id: ME, staff: staff() }, mine), []);
  assert.equal(own({ id: ME, staff: staff(true) }, mine), false);
  assert.deepEqual(decisions({ id: ME, staff: staff(true) }, mine), ['decline', 'changes', 'approve']);
  assert.equal(own({ id: ME, staff: staff() }, req()), false); // someone else's
  assert.equal(own(null, mine), false);
});

test('answers by status, as Galaxy: open gets all three, changes only Decline, the rest none', () => {
  const me = { id: ME, staff: staff() };
  assert.deepEqual(decisions(me, req()), ['decline', 'changes', 'approve']);
  assert.deepEqual(decisions(me, req({ status: 'changes' })), ['decline']);
  for (const status of ['approved', 'declined', 'withdrawn'] as const) assert.deepEqual(decisions(me, req({ status })), []);
});

test('each answer posts { reason } to its own path', () => {
  assert.deepEqual(decisionWrite('abc', 'changes', 'Add a venue'), { method: 'POST', path: '/galaxy/event-requests/abc/changes', body: { reason: 'Add a venue' } });
});

test('a row: kind, city and first event, or Host only', () => {
  const r = requestRow(req(), Date.parse('2026-12-23T06:00:00.000Z'));
  assert.equal(r.sub, 'Café meetup · Hyderabad · Open Mic Night');
  assert.equal(r.face, 'TG');
  assert.equal(requestRow(req({ event: null })).sub, 'Café meetup · Hyderabad · Host only');
  assert.equal(r.side, 'Wed 9 Dec');
});

test('a row’s time: the clock today, Yesterday, else the day, in India’s time', () => {
  const now = Date.parse('2026-12-23T06:00:00.000Z'); // 11:30 in India
  assert.equal(sentLabel('2026-12-23T05:12:00.000Z', now), '10:42');
  assert.equal(sentLabel('2026-12-22T19:00:00.000Z', now), '0:30'); // the 23rd in India, the 22nd in UTC
  assert.equal(sentLabel('2026-12-22T05:12:00.000Z', now), 'Yesterday');
  assert.equal(sentLabel('2026-12-17T05:12:00.000Z', now), 'Thu 17 Dec');
  assert.equal(sentLabel('2025-12-17T05:12:00.000Z', now), 'Wed 17 Dec 2025');
});

test('the page: sender opens only for Users, the new host only for Hosts', () => {
  const f = requestFile(req({ status: 'approved', hostId: 'h1', decidedAt: '2026-12-10T05:00:00.000Z' }), { people: false, hosts: true });
  assert.equal(f.tags[0]!.text, 'Approved');
  assert.equal(f.request[0]!.value, 'Ananya Rao · +91•••••7781');
  assert.equal(f.request[0]!.open, undefined);
  assert.ok(f.request.some((l) => l.open === '/hosts/h1'));
  assert.equal(requestFile(req({ hostId: 'h1' }), { people: true, hosts: false }).request.some((l) => l.open === '/hosts/h1'), false);
  assert.equal(requestFile(req(), { people: true, hosts: false }).request[0]!.open, `/users/${req().user.id}`);
  assert.deepEqual(f.event.at(-1), { label: 'Expected', value: '1,200 people' });
  assert.equal(requestFile(req({ event: null, host: { ...req().host, kind: 'venue' } }), { people: false, hosts: false }).event[0]!.label, 'A venue, no event');
  assert.deepEqual(requestFile(req({ status: 'changes', note: 'Add the venue' }), { people: false, hosts: false }).request.at(-1), { label: 'Reason given', sub: 'Add the venue' });
  assert.equal(requestFile(req({ user: { ...req().user, email: 'a•••@x.in' } }), { people: false, hosts: false }).request[0]!.value, 'Ananya Rao · +91•••••7781 · a•••@x.in');
});

test('isId takes only an id', () => {
  assert.ok(isId(ME));
  for (const x of ['', '../x', `${ME}/approve`, undefined, ['a']]) assert.equal(isId(x), false);
});

// ---------- A host asking to be verified ----------
const ask = (over: Partial<StaffVerifyRequest> = {}): StaffVerifyRequest => ({
  id: '2b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  kind: 'verify',
  status: 'open',
  note: null,
  link: 'https://footlights.example/',
  askedName: 'Footlights',
  host: { id: 'h1', slug: 'footlights', name: 'Footlights', kind: 'college-club', city: 'Hyderabad', about: 'Theatre club.', logo: 'x', website: null, status: 'live', visibility: 'public', verified: false, followers: 46 },
  user: { id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', name: 'Kabir Nair', phone: '+91•••••7781', email: null },
  createdAt: '2026-12-30T10:50:00.000Z',
  updatedAt: '2026-12-30T10:50:00.000Z',
  decidedAt: null,
  decidedBy: null,
  ...over,
});
const NOW = Date.parse('2026-12-30T12:00:00.000Z');

test('a verify ask: Decline for Requests, Verify for Hosts too, none once answered or on your own', () => {
  const both = { ...staff(), pages: ['requests' as const, 'hosts' as const] };
  assert.deepEqual(decisions({ id: ME, staff: staff() }, ask()), ['decline']);
  assert.deepEqual(decisions({ id: ME, staff: both }, ask()), ['decline', 'verify']);
  for (const status of ['approved', 'declined', 'withdrawn'] as const) assert.deepEqual(decisions({ id: ME, staff: both }, ask({ status })), []);
  const mine = ask({ user: { ...ask().user, id: ME } });
  assert.deepEqual(decisions({ id: ME, staff: both }, mine), []);
  assert.deepEqual(decisions({ id: ME, staff: staff(true) }, mine), ['decline', 'verify']);
  assert.match(reasonHint(ask(), 'decline'), /Admins/);
  assert.match(reasonHint(req(), 'decline'), /requester/);
  assert.deepEqual(['notOpen', 'changed', 'tooMany', 'server'].map(outdated), [true, true, false, false]);
});

test('a host’s link: its site in full, opened only as plain https', () => {
  assert.deepEqual(linkOf('https://footlights.example/'), { href: 'https://footlights.example/', site: 'footlights.example', more: null });
  assert.equal(linkOf('https://instagram.com/footlights?hl=en')?.more, 'https://instagram.com/footlights?hl=en');
  assert.equal(linkOf('https://instagram.com-profile.evil.co/x')?.site, 'instagram.com-profile.evil.co');
  for (const x of [null, '', 'footlights.example', 'http://a.example/', 'javascript:alert(1)', 'https://instagram.com@evil.example/', 'https://a.example:8443/', 'https://a.example\\@b.example/', 'https://\u0456nstagram.com/', 'https://a.example/\u202e'])
    assert.equal(linkOf(x), null, String(x));
});

test('what the contract keeps of a typed link reads as the same site here', () => {
  for (const typed of ['footlights.example', 'HTTPS://Instagram.com/Footlights', 'instagram.com-profile.evil.co/x?a=b#c', 'https://a.example?q=1', 'xn--nstagram-9fg.com', 'https://a.example/caf\u00e9/{x}^|~']) {
    const kept = VerifyLink.parse(typed);
    assert.equal(linkOf(kept)?.site, new URL(kept).hostname, typed);
    assert.equal(linkOf(kept)?.href, kept);
  }
});

test('a long site wraps only where its line is full, and is read and opened as it is', () => {
  assert.equal(unbroken('instagram.com-profile.evil.co'), 'instagram.com-\u2060profile.evil.co');
  const f = verifyFile(ask({ link: 'https://instagram.com-profile.evil.co/x' }), { people: false, hosts: false }, NOW);
  assert.equal(f.site.spoken, 'instagram.com-profile.evil.co, https://instagram.com-profile.evil.co/x');
  assert.equal(f.site.drawn.split('\n')[0], unbroken('instagram.com-profile.evil.co'));
  assert.equal(f.link?.href, 'https://instagram.com-profile.evil.co/x');
});

test('each kind reads its own list, and an older API’s answer is no verify asks', () => {
  assert.equal(requestsPath(REQUEST_CHIPS.verify[1]!.key, 2), '/galaxy/event-requests?kind=verify&status=approved&page=2');
  assert.deepEqual(REQUEST_CHIPS.verify.map((c) => c.label), ['Open', 'Verified', 'Declined']);
  const page = (requests: (StaffEventRequest | StaffVerifyRequest)[]) => ({ requests, total: 1, page: 1, pageSize: 50 });
  assert.equal(requestsIn('verify', page([ask()])).total, 1);
  assert.deepEqual(requestsIn('verify', page([req()])), { items: [], total: 0 });
  assert.equal(requestsIn('host', page([req()])).total, 1);
  assert.equal(requestRow(ask({ link: 'https://instagram.com/footlights' }), NOW).sub, 'College club · Hyderabad · instagram.com');
  assert.equal(requestRow(ask({ link: 'https://my-24-club.com/' }), NOW).sub, 'College club · Hyderabad · my-24-club.com'); // no joiner: the row adds it as it draws
});

test('the ask’s page: Asked as only after a rename, what’s missing, and Orbit’s answer', () => {
  const f = verifyFile(ask(), { people: false, hosts: false }, NOW);
  assert.deepEqual(f.host, [{ label: 'Status', value: 'Live, public page' }, { label: 'Sent by', value: 'Kabir Nair' }, { label: 'Sent', value: 'Today 16:20' }]);
  assert.deepEqual([f.site.drawn, f.must, f.answer], ['footlights.example', 'heyorbit.in/h/footlights', []]);
  const g = verifyFile(ask({ askedName: 'Footlights Club', host: { ...ask().host, logo: null } }), { people: true, hosts: true }, NOW);
  assert.deepEqual(g.host[0], { label: 'Asked as', value: 'Footlights Club' });
  assert.deepEqual(g.host[2], { label: 'Missing', value: 'Logo' });
  assert.equal(g.host.at(-1)!.open, '/hosts/h1');
  const no = verifyFile(ask({ status: 'declined', note: 'No Orbit link there', decidedAt: '2026-12-30T11:00:00.000Z' }), { people: false, hosts: false }, NOW);
  assert.deepEqual(no.answer, [{ label: 'Answered', value: 'Today 16:30' }, { label: 'Reason given', sub: 'No Orbit link there' }]);
  const yes = verifyFile(afterVerify(ask(), '2026-12-30T11:00:00.000Z'), { people: false, hosts: false }, NOW);
  assert.equal(yes.tags[0]!.text, 'Verified');
  assert.equal(verifyFile(ask({ link: null }), { people: false, hosts: false }, NOW).site.drawn, 'None');
});
