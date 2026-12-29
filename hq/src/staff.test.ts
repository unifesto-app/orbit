import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { ApiError, Staff, StaffGrant, StaffInvite, StaffRole } from '@orbit/contract';

import {
  afterConfirm,
  afterEnd,
  afterGrant,
  afterInvite,
  afterWithdraw,
  canConfirm,
  canEditRoles,
  canEnd,
  canRetire,
  canWithdraw,
  grantActs,
  inviteBody,
  inviteReady,
  inviteRow,
  myPapers,
  newInvite,
  paperPdf,
  people,
  roleBody,
  roleMissing,
  roleTold,
  saveRoles,
  staffPapers,
  toggle,
} from './staff.ts';

process.env.TZ = 'America/Los_Angeles'; // India's time whatever the phone's zone
const staff = (pages: string[], owner = false): Staff => ({ owner, pages, features: [], confirmed: true });
const ME = 'me';
const holder = staff(['staff']);
const role = (id: string, name: string, holders = 1): StaffRole => ({ id, name, permissions: ['support'], holders });
const grant = (over: Partial<StaffGrant> = {}): StaffGrant => ({
  id: 'g1',
  userId: 'u1',
  name: 'Priya Menon',
  role: { id: 'r1', name: 'Support', permissions: ['support'] },
  addedBy: 'u2',
  status: 'waitingConfirm',
  startsAt: null,
  ...over,
});
const invite = (over: Partial<StaffInvite> = {}): StaffInvite => ({
  id: 'i1',
  contact: '+919876543210',
  state: 'invited',
  roles: [{ id: 'r1', name: 'Support' }],
  papers: 2,
  signed: 1,
  invitedBy: { id: 'u2', name: 'Karthik M.' },
  invitedAt: '2026-12-20T10:00:00+05:30',
  expiresAt: '2027-01-03T23:30:00+05:30',
  user: null,
  ...over,
});

test('the role editor is the platform owner’s alone, as the API’s roleRule: a holder of Staff can’t', () => {
  assert.equal(canEditRoles(staff([], true)), true);
  assert.equal(canEditRoles(holder), false);
  assert.equal(canEditRoles(staff(['staff', 'users', 'money'])), false);
  assert.equal(canEditRoles(null), false);
  assert.equal(canRetire(staff([], true), role('r', 'R', 0)), true);
  assert.equal(canRetire(staff([], true), role('r', 'R', 1)), false); // inUse
  assert.equal(canRetire(holder, role('r', 'R', 0)), false);
});

test('Confirm: a second holder of Staff, never the one who added it nor its person (confirmRule)', () => {
  assert.equal(canConfirm(holder, ME, grant()), true);
  assert.equal(canConfirm(holder, ME, grant({ addedBy: ME })), false); // you added it
  assert.equal(canConfirm(holder, ME, grant({ userId: ME })), false); // it's yours
  assert.equal(canConfirm(staff([], true), ME, grant({ addedBy: ME })), false); // the owner too
  assert.equal(canConfirm(holder, ME, grant({ status: 'startsLater', startsAt: '2027-01-01T00:00:00Z' })), false); // not waiting
  assert.equal(canConfirm(holder, ME, grant({ status: 'active', startsAt: '2026-01-01T00:00:00Z' })), false);
  assert.equal(canConfirm(staff(['users']), ME, grant()), false); // no Staff
  // Cancel or Change roles: anyone with Staff but its person (endRule).
  assert.equal(canEnd(holder, ME, grant({ addedBy: ME })), true);
  assert.equal(canEnd(holder, ME, grant({ userId: ME })), false);
  const they = 'Reason · they and everyone with Staff see this';
  assert.deepEqual(grantActs(holder, ME, grant({ addedBy: ME })), { confirm: false, end: true, told: they });
  assert.deepEqual(grantActs(holder, ME, grant({ userId: ME })), { confirm: false, end: false, told: they });
  assert.deepEqual(grantActs(holder, ME, grant()), { confirm: true, end: true, told: 'Reason · everyone with Staff sees this; they do too if you cancel' });
  // The owner confirms another holder's add, as anyone with Staff who neither added it nor is its person.
  assert.deepEqual(grantActs(staff([], true), ME, grant({ addedBy: 'u2' })), grantActs(holder, ME, grant()));
  assert.equal(roleTold(false), 'Everyone with Staff sees this');
  assert.equal(roleTold(true), 'Everyone with Staff and with this role sees this');
});

test('Withdraw: an open invite, not the one to you (withdrawRule)', () => {
  assert.equal(canWithdraw(holder, ME, invite()), true);
  assert.equal(canWithdraw(holder, ME, invite({ state: 'accepted', user: { id: 'u5', name: null } })), true);
  assert.equal(canWithdraw(holder, ME, invite({ state: 'accepted', user: { id: ME, name: null } })), false);
  for (const state of ['waiting', 'active', 'ended', 'withdrawn', 'declined', 'lapsed', 'deleted'] as const) assert.equal(canWithdraw(holder, ME, invite({ state })), false, state);
});

test('People: the roles waiting, with Confirm where it’s yours to give; then each person once with all their roles', () => {
  const grants = [
    grant({ role: { id: 'r2', name: 'Money', permissions: ['payments'] } }),
    grant({ id: 'g2', userId: 'u3', name: null, addedBy: ME }),
    grant({ id: 'g3', userId: 'u2', name: 'Karthik M.', status: 'active', startsAt: '2026-01-10T20:00:00Z', addedBy: 'x' }),
    grant({ id: 'g4', userId: ME, name: 'Me', status: 'startsLater', startsAt: '2026-12-31T20:00:00Z', addedBy: 'u2' }),
    grant({ id: 'g5', status: 'active', startsAt: '2026-11-30T19:00:00Z', addedBy: 'x' }),
    grant({ id: 'g6', userId: ME, name: 'Me', role: { id: 'rs', name: 'Staff', permissions: ['staff'] }, status: 'active', startsAt: '2026-11-30T19:00:00Z', addedBy: 'x' }),
  ];
  const v = people(grants, holder, ME);
  assert.deepEqual(
    v.waiting.map((r) => [r.title, r.sub, r.tag.text]),
    [
      ['Priya Menon', 'Money · added by Karthik M.', 'Confirm'],
      ['No name yet', 'Support · added by You', 'Waiting to be confirmed'],
      ['You', 'Support · added by Karthik M.', 'Starts 1 Jan 2027'], // India's day
    ],
  );
  assert.deepEqual(
    v.members.map((r) => [r.title, r.sub, r.mine]),
    [
      ['Karthik M.', 'Support', false],
      ['You', 'Staff, Support waiting', true],
      ['Priya Menon', 'Support, Money waiting', false],
    ],
  );
});

test('Change roles ends first, then adds; one already ended is done, any other refusal stops it', async () => {
  const run = async (refuse: Record<string, string>) => {
    const sent: unknown[] = [];
    const told: string[] = [];
    const send = async (method: string, path: string, body: unknown) => {
      sent.push([method, path, body]);
      const error = refuse[path];
      return error ? { ok: false as const, error: { error, message: error } as ApiError } : { ok: true as const, data: [{ id: 'n1', roleId: 'r2', status: 'waitingConfirm' }] as never };
    };
    const changes = { add: [role('r2', 'Money')], end: [grant(), grant({ id: 'g2' })] };
    const e = await saveRoles(send, 'u1', changes, 'Moved', { ended: (id) => told.push(id), given: (made) => told.push(...made.map((m) => m.id)) });
    return { sent, told, e: e?.error ?? null };
  };
  const all = await run({});
  assert.deepEqual(all.sent, [
    ['DELETE', '/galaxy/staff/grants/g1', { reason: 'Moved' }],
    ['DELETE', '/galaxy/staff/grants/g2', { reason: 'Moved' }],
    ['POST', '/galaxy/staff/grants', { userId: 'u1', roleIds: ['r2'], reason: 'Moved' }],
  ]);
  assert.deepEqual([all.told, all.e], [['g1', 'g2', 'n1'], null]);
  assert.deepEqual((await run({ '/galaxy/staff/grants/g1': 'notOpen' })).told, ['g1', 'g2', 'n1']);
  const stopped = await run({ '/galaxy/staff/grants/g2': 'forbidden' });
  assert.deepEqual([stopped.sent.length, stopped.told, stopped.e], [2, ['g1'], 'forbidden']);
  assert.deepEqual(await run({ '/galaxy/staff/grants': 'hasRole' }).then((r) => [r.told, r.e]), [['g1', 'g2'], 'hasRole']);
});

test('a grant given joins the lists as the API would list it', () => {
  const l = { grants: [grant()], roles: [role('r1', 'Support', 1), role('r2', 'Money', 0)], invites: [] };
  const NOW = Date.parse('2026-12-23T10:00:00Z');
  const a = afterGrant(l, [{ id: 'n1', roleId: 'r2', status: 'active' }], { userId: 'u9', name: 'Asha' }, ME, NOW);
  assert.deepEqual(a.grants.map((g) => g.id), ['n1', 'g1']);
  assert.deepEqual(a.grants[0], { id: 'n1', userId: 'u9', name: 'Asha', role: { id: 'r2', name: 'Money', permissions: ['support'] }, addedBy: ME, status: 'active', startsAt: '2026-12-23T10:00:00.000Z' });
  assert.deepEqual(a.roles.map((r) => r.holders), [1, 1]);
  assert.equal(afterGrant(l, [{ id: 'n2', roleId: 'r2', status: 'waitingConfirm' }], { userId: 'u9', name: null }, ME, NOW).grants[0]!.startsAt, null);
});

test('an invite row in Galaxy’s words, its expiry only while open', () => {
  assert.deepEqual(inviteRow(invite(), ME), { title: '+91 98765 43210', sub: 'Support · 1 of 2 signed\nby Karthik M. · until 3 Jan 2027', tag: { text: 'Invited', tone: 'act' } });
  assert.deepEqual(inviteRow(invite({ contact: 'k•••@x.in', state: 'lapsed', roles: [], papers: 0, invitedBy: { id: ME, name: 'Me' }, user: { id: 'u', name: null } }), ME), {
    title: 'k•••@x.in · No name yet',
    sub: 'None · No papers\nby You',
    tag: { text: 'Lapsed', tone: 'plain' },
  });
});

test('a write changes the lists in place', () => {
  const l = { grants: [grant(), grant({ id: 'g2' })], roles: [role('r1', 'Support', 2)], invites: [invite()] };
  const c = afterConfirm(l, 'g1', Date.parse('2026-12-23T10:00:00Z'));
  assert.equal(c.grants[0]!.status, 'active');
  assert.equal(c.grants[0]!.startsAt, '2026-12-23T10:00:00.000Z');
  const e = afterEnd(l, 'g1');
  assert.deepEqual(e.grants.map((g) => g.id), ['g2']);
  assert.equal(e.roles[0]!.holders, 1);
  assert.equal(afterWithdraw(l, 'i1').invites[0]!.state, 'withdrawn');
  assert.equal(afterEnd(l, 'nope'), l); // not there: nothing changes
});

test('an end drops the person’s waiting adds once nothing they hold gives Staff, as the API’s dropAddsOf', () => {
  const staffRole = { id: 'rs', name: 'Staff', permissions: ['staff' as const] };
  const l = {
    grants: [
      grant({ id: 'theirs', userId: 'u2', role: staffRole, status: 'active', startsAt: '2026-01-01T00:00:00Z', addedBy: 'x' }),
      grant({ id: 'add1', userId: 'u5', addedBy: 'u2' }), // waiting for a confirm
      grant({ id: 'add2', userId: 'u6', addedBy: 'u2', status: 'startsLater', startsAt: '2027-01-01T00:00:00Z' }),
      grant({ id: 'done', userId: 'u7', addedBy: 'u2', status: 'active', startsAt: '2026-02-01T00:00:00Z' }), // started: stays
    ],
    roles: [role('rs', 'Staff', 1), role('r1', 'Support', 3)],
    invites: [],
  };
  const e = afterEnd(l, 'theirs');
  assert.deepEqual(e.grants.map((g) => g.id), ['done']);
  assert.deepEqual(e.roles.map((r) => r.holders), [0, 1]);
  // Another started grant giving Staff keeps their adds.
  const kept = afterEnd({ ...l, grants: [...l.grants, grant({ id: 'more', userId: 'u2', role: { ...staffRole, id: 'rs2' }, status: 'active', startsAt: '2026-01-01T00:00:00Z' })] }, 'theirs');
  assert.deepEqual(kept.grants.map((g) => g.id), ['add1', 'add2', 'done', 'more']);
  // A waiting grant giving Staff doesn't count.
  const waits = afterEnd({ ...l, grants: [...l.grants, grant({ id: 'w', userId: 'u2', role: { ...staffRole, id: 'rs2' }, addedBy: 'y' })] }, 'theirs');
  assert.deepEqual(waits.grants.map((g) => g.id), ['done', 'w']);
});

test('a sent invite’s row, as the API would list it', () => {
  const NOW = Date.parse('2026-12-23T10:00:00Z');
  const i = newInvite({ id: 'n1', contact: '+919876543210' }, [{ id: 'b', name: 'Support' }, { id: 'a', name: 'Money' }], 2, { id: ME, name: 'Me' }, NOW);
  assert.deepEqual(i, {
    id: 'n1',
    contact: '+919876543210',
    state: 'invited',
    roles: [{ id: 'a', name: 'Money' }, { id: 'b', name: 'Support' }],
    papers: 2,
    signed: 0,
    invitedBy: { id: ME, name: 'Me' },
    invitedAt: '2026-12-23T10:00:00.000Z',
    expiresAt: '2027-01-06T10:00:00.000Z',
    user: null,
  });
  const l = afterInvite({ grants: [], roles: [], invites: [invite()] }, i);
  assert.deepEqual(l.invites.map((x) => x.id), ['n1', 'i1']);
});

test('the invite’s body and refusals as Galaxy’s inviteStaff', () => {
  const f = { to: ' +919876543210 ', roleIds: ['r1'], paperIds: ['d1', 'd2'], paperRole: ' Intern ', reason: ' New support hire ' };
  assert.deepEqual(inviteBody(f), {
    body: { to: '+919876543210', roleIds: ['r1'], papers: [{ documentId: 'd1', fields: { role: 'Intern' } }, { documentId: 'd2', fields: { role: 'Intern' } }], reason: 'New support hire' },
  });
  assert.deepEqual(inviteBody({ ...f, paperRole: '' }).body?.papers[0], { documentId: 'd1', fields: {} });
  assert.deepEqual(inviteBody({ ...f, roleIds: [] }), { error: 'Pick at least one role.' });
  assert.deepEqual(inviteBody({ ...f, paperIds: [] }), { error: 'Pick at least one paper to sign.' });
  assert.equal(inviteReady(f), true);
  assert.equal(inviteReady({ ...f, to: ' ' }), false);
  assert.equal(inviteReady({ ...f, reason: 'ok' }), false); // 3 to 500
  assert.deepEqual(
    staffPapers({
      documents: [
        { slug: 'a', audience: 'staff', title: 'Confidentiality', published: 3, publishedId: 'd3', draft: false, waiting: 0, signed: 0 },
        { slug: 'b', audience: 'staff', title: 'Draft only', published: null, publishedId: null, draft: true, waiting: 0, signed: 0 },
        { slug: 'c', audience: 'host', title: 'Host agreement', published: 1, publishedId: 'd9', draft: false, waiting: 0, signed: 0 },
      ],
    }),
    [{ id: 'd3', label: 'Confidentiality · v3' }],
  );
  assert.deepEqual(staffPapers(null), []); // Galaxy: no documents read, no papers
});

test('a role’s body as Galaxy’s saveRole; Save says what’s missing: a name, a page or a reason', () => {
  assert.deepEqual(roleBody({ name: ' Support ', pages: ['support', 'users'], reason: 'Split by segment' }), { body: { name: 'Support', permissions: ['support', 'users'], reason: 'Split by segment' } });
  assert.deepEqual(roleBody({ name: 'S', pages: [], reason: 'xyz' }), { error: 'Tick at least one page.' });
  assert.equal(roleMissing({ name: '', pages: [], reason: '' }), 'Give the role a name.');
  assert.equal(roleMissing({ name: 'S', pages: [], reason: '' }), 'Tick at least one page.');
  assert.equal(roleMissing({ name: 'S', pages: ['support'], reason: 'ab' }), 'Give a reason, 3 to 500 characters.');
  assert.deepEqual(toggle(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(toggle(['a'], 'b'), ['a', 'b']);
});

test('My papers: to sign and signed, a host’s paper named for it; the PDF’s path is the paper’s', () => {
  const p = (over: object) => ({ id: 'p1', slug: 's', audience: 'staff' as const, title: 'Confidentiality', version: 3, host: null, body: '', requestedAt: '2026-12-01T20:00:00Z', signedAt: null, typedName: null, ...over });
  assert.deepEqual(myPapers({ papers: [p({}), p({ id: 'p2', host: { id: 'h', name: 'Skyline' }, title: 'Host agreement', version: 1, signedAt: '2026-12-02T19:00:00Z' })] }), {
    open: [{ id: 'p1', title: 'Confidentiality', sub: 'Version 3 · Asked 2 Dec 2026' }],
    signed: [{ id: 'p2', title: 'Host agreement, for Skyline', sub: 'Version 1 · Signed 3 Dec 2026' }],
  });
  assert.equal(paperPdf('a/b'), '/me/papers/a%2Fb/pdf');
});
