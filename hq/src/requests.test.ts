import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type OwnerEvidence, type StaffEventRequest, type StaffOwnerRequest, type StaffVerifyRequest, VerifyLink } from '@orbit/contract';

import { afterVerify, barButton, decisions, decisionWrite, isId, kindUnknown, linkOf, opensFrom, outdated, own, ownerFile, reasonHint, REQUEST_CHIPS, requestFile, requestRow, requestsIn, requestsPath, sentLabel, toldOwner, unbroken, undoSheet, verifyFile } from './requests.ts';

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

// ---------- A change of a host's owner ----------
const person = (id: string, name: string | null) => ({ id, name, phone: '+91•••••7781', email: null });
const [isha, kabir] = [person('u-isha', 'Isha Menon'), person('u-kabir', 'Kabir Nair')];
const evidence: OwnerEvidence = {
  ownerSince: '2026-08-04T05:00:00.000Z', ownerLastActiveAt: '2026-10-12T05:00:00.000Z', ownerSuspended: false, ownerTold: [{ channel: 'email', status: 'delivered' }], adminSince: '2026-08-09T05:00:00.000Z', addedBy: { id: kabir.id, name: kabir.name },
  bankChangedAt: '2026-08-09T05:00:00.000Z', payouts: { count: 1, amountPaise: 840_000 }, otherAdmins: [{ id: 'u-dev', name: 'Dev Rao' }], adminsGone: [], earlierAsks: 0,
};
const change = (over: Partial<StaffOwnerRequest> = {}): StaffOwnerRequest => ({
  id: '3b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed', kind: 'owner', status: 'open', note: null, why: 'unreachable', askedName: 'Footlights', host: { ...ask().host, verified: true },
  user: isha, to: isha, from: kabir, owner: kabir, decideFrom: '2027-01-06T10:50:00.000Z', canUndo: false, undoesLater: false, undoneAt: null,
  createdAt: '2026-12-30T10:50:00.000Z', updatedAt: '2026-12-30T10:50:00.000Z', decidedAt: null, decidedBy: null, evidence, ...over,
});
const landed = (over: Partial<StaffOwnerRequest> = {}) => change({ status: 'approved', decidedAt: '2027-01-06T11:00:00.000Z', canUndo: true, owner: isha, ...over });
const both = { ...staff(), pages: ['requests' as const, 'hosts' as const] };
const none = { people: false, hosts: false };

test('a change of owner: Approve and Undo need Hosts and never give the viewer the host; nothing without the evidence', () => {
  const me = { id: ME, staff: both };
  assert.deepEqual(decisions(me, change()), ['decline', 'owner']);
  assert.deepEqual(decisions({ id: ME, staff: staff() }, change()), ['decline']);
  assert.deepEqual(decisions({ id: isha.id, staff: staff(true) }, change()), ['decline']);
  assert.deepEqual(decisions(me, change({ evidence: undefined })), []);
  assert.deepEqual(decisions(null, change()), []);
  assert.deepEqual(decisions(me, landed()), ['undo']);
  assert.deepEqual(decisions({ id: ME, staff: staff() }, landed()), []);
  assert.deepEqual(decisions({ id: kabir.id, staff: staff(true) }, landed()), []);
  assert.deepEqual(decisions(me, landed({ canUndo: false })), []);
  assert.deepEqual(decisions(me, change({ host: { ...change().host, status: 'suspended' } })), ['decline']);
  for (const status of ['declined', 'withdrawn'] as const) assert.deepEqual(decisions(me, change({ status })), []);
  assert.equal(decisionWrite('abc', 'undo', 'Not theirs').path, '/galaxy/event-requests/abc/undo');
  assert.ok(outdated('ownerMoved'));
});

test('its bar: Approve says from when, and works once that has passed; Undo names who gets the host back', () => {
  assert.deepEqual(barButton(change(), 'owner', NOW), { label: 'Approve from 6 Jan', off: true });
  assert.deepEqual(barButton(change(), 'owner', Date.parse('2027-01-06T10:50:00.000Z')), { label: 'Approve', off: false });
  assert.deepEqual(barButton(change(), 'decline', NOW), { label: 'Decline', off: false });
  assert.equal(opensFrom(change(), Date.parse('2027-01-05T19:00:00.000Z')), '16:20'); // the 6th in India
  assert.deepEqual(undoSheet(landed(), 'undo'), { confirm: 'Give it back to Kabir Nair', line: undefined });
  assert.match(undoSheet(landed({ undoesLater: true, owner: { ...isha, id: 'u-dev', name: 'Dev Rao' } }), 'undo')!.line!, /^Dev Rao has it now/);
  assert.equal(undoSheet(landed({ undoesLater: true }), 'undo')!.line, 'Every change of owner since this one is undone too.'); // it came back to them
  assert.equal(undoSheet(change(), 'owner'), null);
  assert.equal(reasonHint(change(), 'decline'), 'Reason · Isha Menon sees this');
  assert.equal(reasonHint(landed(), 'undo'), 'Reason · Kabir Nair and Isha Menon read this');
});

test('its list: four chips, each row says who to whom and where it stands, none from an older API', () => {
  assert.deepEqual(REQUEST_CHIPS.owner.map((c) => c.label), ['Open', 'Approved', 'Declined', 'Stopped']);
  assert.equal(requestsPath(REQUEST_CHIPS.owner[3]!.key, 1), '/galaxy/event-requests?kind=owner&status=withdrawn&page=1');
  assert.equal(requestRow(change(), NOW).sub, 'Kabir Nair to Isha Menon · Can’t reach them · Decide from 6 Jan');
  assert.equal(requestRow(change(), Date.parse('2027-01-07T00:00:00.000Z')).sub, 'Kabir Nair to Isha Menon · Can’t reach them · Decide now');
  assert.equal(requestRow(landed({ why: null, undoneAt: '2027-01-08T00:00:00.000Z' }), NOW).sub, 'Kabir Nair to Isha Menon · Handed over · Undone');
  assert.deepEqual(requestsIn('owner', { requests: [req()], total: 1, page: 1, pageSize: 50 }), { items: [], total: 0 });
  assert.deepEqual([kindUnknown('owner', 400), kindUnknown('owner', 500), kindUnknown('host', 400)], [true, false, false]);
});

test('an open ask’s page, and the same without the evidence', () => {
  const f = ownerFile(change({ evidence: { ...evidence, ownerSuspended: true, adminsGone: [{ id: 'g', name: 'Ravi Teja', at: '2026-12-29T05:00:00.000Z', by: { id: isha.id, name: isha.name } }, { id: 'h', name: null, at: '2026-12-10T05:00:00.000Z', by: null }] } }), { people: true, hosts: true }, NOW);
  assert.deepEqual(f.tags.map((t) => t.text), ['Open', 'New owner']);
  assert.deepEqual(f.groups.map((g) => g.title), ['Owner now', 'Asking', 'Host']);
  assert.deepEqual(f.groups[0]!.lines, [{ label: 'Kabir Nair', value: 'Suspended', open: '/users/u-kabir' }, { label: 'Last used Orbit', value: 'Mon 12 Oct' }, { label: 'Told today', value: 'Email delivered' }]);
  assert.deepEqual(f.groups[1]!.lines[1], { label: 'Why', value: 'Can’t reach them' });
  const host = f.groups[2]!.lines;
  assert.ok(host.some((l) => l.label === 'Ravi Teja' && l.sub === 'Admin until yesterday, removed by Isha Menon'));
  assert.ok(host.some((l) => l.label === 'No name yet' && l.sub === 'Admin until Thu 10 Dec, left'));
  assert.ok(host.some((l) => l.label === 'Payout on hold' && l.value === '₹8,400'));
  const g = ownerFile(change({ evidence: undefined }), none, NOW);
  assert.deepEqual(g.groups.map((x) => x.lines.map((l) => l.label)), [['Kabir Nair'], ['Isha Menon', 'Why', 'Asked'], ['Status']]);
});

test('an answered one: who had the host before, who stopped it, and one undone', () => {
  const at = Date.parse('2027-01-07T00:00:00.000Z');
  const f = ownerFile(landed(), none, at);
  assert.deepEqual(f.groups.map((g) => g.title), ['Answer', 'Owner before', 'Asked', 'Host']);
  assert.deepEqual(f.groups[0]!.lines, [{ label: 'Approved', value: 'Yesterday 16:30' }, { label: 'Owner now', value: 'Isha Menon' }, { label: 'Bank account can change', value: 'Wed 13 Jan' }]);
  const hand = ownerFile(landed({ why: null, decideFrom: null }), none, at);
  assert.deepEqual([hand.tags[1]!.text, hand.groups[0]!.lines[0]!.label, hand.groups[2]!.title], ['Handed over', 'Accepted', 'Offered to']);
  assert.ok(!hand.groups[1]!.lines.some((l) => /Told|message/.test(l.label)));
  const undone = ownerFile(landed({ undoneAt: '2027-01-06T12:00:00.000Z', canUndo: false, owner: kabir }), none, at);
  assert.equal(undone.tags[0]!.text, 'Undone');
  assert.equal(undone.groups[1]!.title, 'Owner now');
  assert.ok(!undone.groups[0]!.lines.some((l) => /Bank/.test(l.label)));
  const stopped = ownerFile(change({ status: 'withdrawn', decidedBy: 'u-dev', decidedAt: '2026-12-30T11:00:00.000Z' }), none, NOW);
  assert.deepEqual(stopped.groups[0]!.lines, [{ label: 'Stopped by Dev Rao', value: 'Today 16:30' }]);
});

test('how our message to the owner went', () => {
  assert.deepEqual(toldOwner([{ channel: 'push', status: 'skipped' }, { channel: 'email', status: 'delivered' }]), { words: 'Email delivered, push not sent', went: true });
  assert.deepEqual(toldOwner([{ channel: 'email', status: 'dropped' }]), { words: 'Email failed', went: false });
  assert.deepEqual(toldOwner([]), { words: 'No record', went: false });
});
