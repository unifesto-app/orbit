// Staff (Staff3, StaffInvite3, StaffRole3; Galaxy's /staff) and My papers (Galaxy's /papers), pure for Node's tests
// (staff.test.ts). Who may do what copies the API's rules (api/src/roles/rules.ts) and Galaxy's page exactly: only the
// platform owner makes, edits and retires roles (roleRule); Confirm is for a holder of Staff who neither added the grant
// nor is its person (confirmRule); Cancel and Change roles for anyone but its person (endRule, addRule); Withdraw, while
// the invite is open, for anyone but the person it's for (withdrawRule). The page's guard already asks for Staff.
import {
  type ApiError,
  type DocList,
  hasPage,
  type InviteState,
  type MyPapers,
  type RoleChanges,
  rolePages,
  type Staff,
  type StaffGrant,
  type StaffInvite,
  type StaffMember,
  type StaffPage,
  staffPeople,
  type StaffRole,
} from '@orbit/contract';

import { reasonOk } from './lists.ts';
import { fullDay, monthYear, showPhone } from './people.ts';
import type { Tone } from './status.ts';

// ─── Who may ───
export const canEditRoles = (staff: Staff | null) => !!staff?.owner;
export const canConfirm = (staff: Staff | null, self: string, g: StaffGrant) =>
  hasPage(staff, 'staff') && g.status === 'waitingConfirm' && g.addedBy !== self && g.userId !== self;
export const canEnd = (staff: Staff | null, self: string, g: StaffGrant) => hasPage(staff, 'staff') && g.userId !== self;
export const canWithdraw = (staff: Staff | null, self: string, i: StaffInvite) =>
  hasPage(staff, 'staff') && (i.state === 'invited' || i.state === 'accepted') && i.user?.id !== self;
export const canRetire = (staff: Staff | null, role: StaffRole) => canEditRoles(staff) && role.holders === 0;

// ─── People ───
export type GrantRow = { grant: StaffGrant; title: string; sub: string; tag: { text: string; tone: Tone } };
export type MemberRow = { member: StaffMember; title: string; sub: string; mine: boolean };

/** People: the roles waiting (to be confirmed, or starting later), then everyone on staff once each with their roles, a
 * waiting one said after them. You show as "You"; an adder by their name if they're listed, else "Someone". */
export function people(grants: StaffGrant[], staff: Staff | null, self: string): { waiting: GrantRow[]; members: MemberRow[] } {
  const nameOf = (id: string) => (id === self ? 'You' : (grants.find((g) => g.userId === id)?.name ?? 'Someone'));
  const who = (p: { userId: string; name: string | null }) => (p.userId === self ? 'You' : (p.name ?? 'No name yet'));
  return {
    waiting: grants
      .filter((g) => g.status !== 'active')
      .map((g) => ({
        grant: g,
        title: who(g),
        sub: `${g.role.name} · added by ${nameOf(g.addedBy)}`,
        tag: canConfirm(staff, self, g)
          ? { text: 'Confirm', tone: 'act' }
          : g.status === 'waitingConfirm'
            ? { text: 'Waiting to be confirmed', tone: 'plain' }
            : { text: g.startsAt ? `Starts ${fullDay(g.startsAt)}` : 'Starts later', tone: 'plain' },
      })),
    members: staffPeople(grants).map((m) => ({
      member: m,
      title: who(m),
      sub: [...m.active.map((g) => g.role.name), ...m.waiting.map((g) => `${g.role.name} waiting`)].join(', '),
      mine: m.userId === self,
    })),
  };
}

/** What a tap on a waiting row offers: Confirm, and Cancel access beside it, or Cancel access alone; and who the reason
 * reaches, as the API tells them (roles/routes.ts): a confirm everyone with Staff, an end the person too. Confirm and
 * Cancel access share one reason. */
export function grantActs(staff: Staff | null, self: string, g: StaffGrant) {
  const confirm = canConfirm(staff, self, g);
  // A confirm always comes with Cancel access beside it (both need Staff and someone else's grant).
  const told = confirm ? 'Reason · everyone with Staff sees this; they do too if you cancel' : 'Reason · they and everyone with Staff see this';
  return { confirm, end: canEnd(staff, self, g), told };
}

// ─── Roles ───
/** Who a role save's reason reaches: everyone with Staff, and an edit the role's holders too. */
export const roleTold = (editing: boolean) => (editing ? 'Everyone with Staff and with this role sees this' : 'Everyone with Staff sees this');
export const roleRow = (r: StaffRole) => ({ title: r.name, sub: rolePages(r.permissions), side: `${r.holders} ${r.holders === 1 ? 'person' : 'people'}` });

// ─── Invites ───
// Galaxy's pills, word for word.
export const INVITE_WORDS: Record<InviteState, string> = {
  invited: 'Invited',
  accepted: 'Signing papers',
  waiting: 'Waiting to be confirmed',
  active: 'Active',
  ended: 'Access ended',
  withdrawn: 'Withdrawn',
  declined: 'Declined',
  lapsed: 'Lapsed',
  deleted: 'Account deleted',
};
const INVITE_TONES: Partial<Record<InviteState, Tone>> = { invited: 'act', accepted: 'act', waiting: 'act' };

export function inviteRow(i: StaffInvite, self: string) {
  const to = i.contact.startsWith('+') ? showPhone(i.contact) : i.contact;
  const open = i.state === 'invited' || i.state === 'accepted';
  return {
    title: i.user ? `${to} · ${i.user.name ?? 'No name yet'}` : to,
    // Two lines, so the inviter and the expiry show: what it gives, then who sent it and until when.
    sub: `${i.roles.length ? i.roles.map((r) => r.name).join(', ') : 'None'} · ${i.papers ? `${i.signed} of ${i.papers} signed` : 'No papers'}\n${[
      `by ${i.invitedBy.id === self ? 'You' : (i.invitedBy.name ?? 'Someone')}`,
      open ? `until ${fullDay(i.expiresAt)}` : null,
    ]
      .filter(Boolean)
      .join(' · ')}`,
    tag: { text: INVITE_WORDS[i.state], tone: INVITE_TONES[i.state] ?? ('plain' as Tone) },
  };
}

// ─── A write's change, in place (Galaxy reads again; here the lists, each read logged, are read only on open and pull) ───
export type StaffLists = { grants: StaffGrant[]; roles: StaffRole[]; invites: StaffInvite[] };
export const afterConfirm = (l: StaffLists, id: string, now: number): StaffLists => ({
  ...l,
  grants: l.grants.map((g) => (g.id === id ? { ...g, status: 'active', startsAt: new Date(now).toISOString() } : g)),
});
// An end, as the API's DELETE with its dropAddsOf: once the person holds no started grant giving Staff, their adds
// still waiting end with it. Each ended grant lowers its role's holders.
export const afterEnd = (l: StaffLists, id: string): StaffLists => {
  const g = l.grants.find((x) => x.id === id);
  if (!g) return l;
  const left = l.grants.filter((x) => x.id !== id);
  const keepsStaff = left.some((x) => x.userId === g.userId && x.status === 'active' && x.role.permissions.includes('staff'));
  const ended = [g, ...(keepsStaff ? [] : left.filter((x) => x.addedBy === g.userId && x.status !== 'active'))];
  const gone = new Set(ended.map((x) => x.id));
  return {
    ...l,
    grants: l.grants.filter((x) => !gone.has(x.id)),
    roles: l.roles.map((r) => {
      const n = ended.filter((x) => x.role.id === r.id).length;
      return n ? { ...r, holders: Math.max(0, r.holders - n) } : r;
    }),
  };
};
/** POST /galaxy/staff/grants's answer: each new grant, started or waiting. */
export type Granted = { id: string; roleId: string; status: 'active' | 'waitingConfirm' };
// The grants just given, on top as the API lists them, each raising its role's holders.
export const afterGrant = (l: StaffLists, made: readonly Granted[], who: Pick<StaffMember, 'userId' | 'name'>, addedBy: string, now: number): StaffLists => ({
  ...l,
  grants: [
    ...made.flatMap((m): StaffGrant[] => {
      const role = l.roles.find((r) => r.id === m.roleId);
      if (!role) return [];
      const { id, name, permissions } = role;
      return [{ id: m.id, userId: who.userId, name: who.name, role: { id, name, permissions }, addedBy, status: m.status, startsAt: m.status === 'active' ? new Date(now).toISOString() : null }];
    }),
    ...l.grants,
  ],
  roles: l.roles.map((r) => (made.some((m) => m.roleId === r.id) ? { ...r, holders: r.holders + 1 } : r)),
});

type Send = <T>(method: 'POST' | 'DELETE', path: string, body: unknown) => Promise<{ ok: true; data: T } | { ok: false; error: ApiError }>;
/** Change roles' save, as Galaxy's changeRoles: the ends first, one by one, then the adds together, all with one reason, so
 * a save that stops halfway never leaves someone with more than was meant. One already ended (`notOpen`) is done. Each
 * write that lands is told to `ended` or `given`; the first refusal stops it and is the answer. */
export async function saveRoles(
  send: Send,
  userId: string,
  { add, end }: RoleChanges,
  reason: string,
  on: { ended: (id: string) => void; given: (made: Granted[]) => void },
): Promise<ApiError | null> {
  for (const g of end) {
    const r = await send('DELETE', `/galaxy/staff/grants/${encodeURIComponent(g.id)}`, { reason });
    if (!r.ok && r.error.error !== 'notOpen') return r.error;
    on.ended(g.id);
  }
  if (!add.length) return null;
  const r = await send<Granted[]>('POST', '/galaxy/staff/grants', { userId, roleIds: add.map((x) => x.id), reason });
  if (!r.ok) return r.error;
  on.given(r.data);
  return null;
}
export const afterWithdraw = (l: StaffLists, id: string): StaffLists => ({ ...l, invites: l.invites.map((i) => (i.id === id ? { ...i, state: 'withdrawn' } : i)) });

/** A sent invite as GET /galaxy/staff/invites would list it, built from what the Invite screen held, so the Staff page
 * shows it without reading its logged lists again. Open INVITE_DAYS (14) from now, as the API's expiresAt. */
export const INVITE_DAYS = 14;
export const newInvite = (
  sent: { id: string; contact: string },
  roles: { id: string; name: string }[],
  papers: number,
  me: { id: string; name: string | null },
  now: number,
): StaffInvite => ({
  id: sent.id,
  contact: sent.contact,
  state: 'invited',
  roles: [...roles].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)), // the API's order, by name
  papers,
  signed: 0,
  invitedBy: { id: me.id, name: me.name },
  invitedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + INVITE_DAYS * 86_400_000).toISOString(),
  user: null,
});
export const afterInvite = (l: StaffLists, i: StaffInvite): StaffLists => ({ ...l, invites: [i, ...l.invites.filter((x) => x.id !== i.id)] });

// ─── Invite ───
/** The staff papers an invite can ask for: published, each its latest version. */
export const staffPapers = (d: DocList | null) =>
  (d?.documents ?? []).filter((x) => x.audience === 'staff' && x.publishedId).map((x) => ({ id: x.publishedId!, label: `${x.title} · v${x.published}` }));

/** POST /galaxy/staff/invites's body, as Galaxy's inviteStaff sends it, or its refusal in Galaxy's words. */
export function inviteBody(f: { to: string; roleIds: string[]; paperIds: string[]; paperRole: string; reason: string }) {
  if (!f.roleIds.length) return { error: 'Pick at least one role.' };
  if (!f.paperIds.length) return { error: 'Pick at least one paper to sign.' };
  const role = f.paperRole.trim();
  return {
    body: {
      to: f.to.trim(),
      roleIds: f.roleIds,
      papers: f.paperIds.map((documentId) => ({ documentId, fields: role ? { role } : {} })),
      reason: f.reason.trim(),
    },
  };
}
export const inviteReady = (f: { to: string; roleIds: string[]; paperIds: string[]; reason: string }) =>
  !!f.to.trim() && f.roleIds.length > 0 && f.paperIds.length > 0 && reasonOk(f.reason);

// ─── A role ───
export const ROLE_NAME_MAX = 60;
/** POST /galaxy/staff/roles or PATCH …/roles/:id's body, as Galaxy's saveRole sends it, or its refusal. */
export function roleBody(f: { name: string; pages: readonly StaffPage[]; reason: string }) {
  if (!f.pages.length) return { error: 'Tick at least one page.' };
  return { body: { name: f.name.trim(), permissions: [...f.pages], reason: f.reason.trim() } };
}
/** What Save still needs, said when it's tapped, or null when it can go. */
export function roleMissing(f: { name: string; pages: readonly StaffPage[]; reason: string }) {
  if (!f.name.trim()) return 'Give the role a name.';
  if (f.name.trim().length > ROLE_NAME_MAX) return `Keep the name to ${ROLE_NAME_MAX} characters.`;
  if (!f.pages.length) return 'Tick at least one page.';
  if (!reasonOk(f.reason)) return 'Give a reason, 3 to 500 characters.';
  return null;
}
export const toggle = <T>(list: readonly T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

// ─── My papers ───
export const paperName = (p: MyPapers['papers'][number]) => (p.host ? `${p.title}, for ${p.host.name}` : p.title);
export function myPapers(d: MyPapers) {
  const row = (p: MyPapers['papers'][number], word: string, at: string) => ({ id: p.id, title: paperName(p), sub: `Version ${p.version} · ${word} ${fullDay(at)}` });
  return {
    open: d.papers.filter((p) => !p.signedAt).map((p) => row(p, 'Asked', p.requestedAt)),
    signed: d.papers.filter((p) => p.signedAt).map((p) => row(p, 'Signed', p.signedAt!)),
  };
}
export const paperPdf = (id: string) => `/me/papers/${encodeURIComponent(id)}/pdf`;
export const PAPER_FILE = 'paper.pdf';

// ─── Saved elsewhere ───
// The invite and role editors are their own screens. A role saved there tells the Staff page (and an open Invite) to
// read the roles again, as Galaxy's page does after a write; a sent invite hands its row over (newInvite), so the
// logged staff and invite lists aren't read again. Never on focus: only after a write this person made.
const listeners = new Set<(invite?: StaffInvite) => void>();
export const onStaffSaved = (fn: (invite?: StaffInvite) => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const staffSaved = (invite?: StaffInvite) => listeners.forEach((fn) => fn(invite));
