// Hosts and a host (HostList3, Host3; Galaxy's /hosts and /hosts/[id]), pure for Node's tests (hosts.test.ts).
// GET /galaxy/hosts[?q=] (the newest 50, or by name or link); GET /galaxy/hosts/:id, which writes an audit row, so it's
// read on opening and on a pull only: after a write the page is patched from the answer, never read again. Writes, each
// with a reason: Verify POST …/verify { reason, name as seen }, Unverify DELETE …/verify, Suspend and Lift POST …/suspend
// and …/lift, Parent PUT …/parent { parentId or null, reason }. The screens are app/(in)/(staff)/hosts/.
import { type GalaxyHostFile, type GalaxyHostRow, HOST_STATUS_WORDS, indiaDay } from '@orbit/contract';

import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { kindWord } from './requests.ts';
import { HOST_TONES, type Tone } from './status.ts';

/** A list row: name, link and city, and a tag: its status when not live, else Verified when it is. */
export function hostRow(h: GalaxyHostRow) {
  const tag: { text: string; tone: Tone } | undefined =
    h.status !== 'live' ? { text: HOST_STATUS_WORDS[h.status], tone: HOST_TONES[h.status] } : h.verified ? { text: 'Verified', tone: 'plain' } : undefined;
  return { face: initials(h.name), title: h.name, sub: `@${h.slug} · ${h.city}`, tag };
}

// Galaxy's team words, as Host3 names them: the owner's seat Owner, and a crew seat with no event (this list has only
// those) the Desk (api/src/roles/routes.ts).
const ROLE = { admin: 'Admin', lead: 'Lead', crew: 'Desk' } as const;

/** India's day, with the year when it isn't this one: "Wed 2 Dec", "Mon 1 Dec 2025". */
export function dayOf(at: string, now: number) {
  const year = (t: number) => new Date(t + 330 * 60_000).getUTCFullYear();
  const y = year(Date.parse(at));
  return y === year(now) ? indiaDay(at) : `${indiaDay(at)} ${y}`;
}

/** Host3's page: tags, then Details, Team and Clubs. Parent and Agreement are the lines that do something. */
export function hostFile(h: GalaxyHostFile, now = Date.now()) {
  const tags: { text: string; tone: Tone }[] = [
    { text: HOST_STATUS_WORDS[h.status], tone: HOST_TONES[h.status] },
    ...(h.verified ? [{ text: 'Verified', tone: 'plain' as const }] : []),
    { text: kindWord(h.kind), tone: 'plain' },
  ];
  const a = h.agreement;
  const details = {
    verified: h.verified ? `since ${dayOf(h.verified.at, now)}` : 'No',
    city: h.city,
    followers: whole(h.followers),
    shown: h.visibility === 'public' ? 'Public' : 'Private',
    website: h.website,
    parent: h.parent?.name ?? 'None',
    owner: [h.owner.name, h.owner.phone, h.owner.email].filter(Boolean).join(' · '),
    // null: no agreement published, so no line. A signed one opens its PDF.
    agreement: !a ? null : !a.signed ? 'Not signed' : `v${a.signed.version} · signed ${dayOf(a.signed.at, now)}${a.current ? '' : ' · newer to sign'}`,
    pdf: a?.signed ? `/galaxy/signatures/${encodeURIComponent(a.signed.id)}/pdf` : null,
    suspendedFor: h.suspendReason,
  };
  const team = h.team.map((m) => ({ key: m.userId, name: m.name ?? 'No name yet', role: m.owner ? 'Owner' : ROLE[m.role] }));
  const clubs = h.clubs.map((c) => ({ id: c.id, name: c.name, href: `/hosts/${c.id}` }));
  return { tags, details, team, clubs };
}

export type HostAct = 'verify' | 'unverify' | 'suspend' | 'lift';

/** The bar, as Galaxy's actions: Suspend, or Lift for a staff suspension (one with a reason; a hold for want of an Admin
 * has none and is suspended again); then Verify or Unverify. */
export const hostActs = (h: GalaxyHostFile): HostAct[] => [h.status === 'suspended' && h.suspendReason !== null ? 'lift' : 'suspend', h.verified ? 'unverify' : 'verify'];

export const HOST_ACT: Record<HostAct, { button: string; title: string; bad: boolean }> = {
  suspend: { button: 'Suspend', title: 'Suspend', bad: true },
  lift: { button: 'Lift', title: 'Lift suspension', bad: false },
  verify: { button: 'Verify', title: 'Verify', bad: false },
  unverify: { button: 'Unverify', title: 'Remove verification', bad: false },
};
/** Galaxy's `who` for every host action. */
export const hostWho = (h: GalaxyHostFile) => `Reason · ${h.name}'s Admins see this`;

/** The write for an act, its body as Galaxy sends it: Verify carries the name staff saw, so a rename since refuses it, and
 * from a host's ask to be verified that ask's id, so one answered, withdrawn or sent again since does too. */
export function hostWrite(h: Pick<GalaxyHostFile, 'id' | 'name'>, act: HostAct, reason: string, askId?: string) {
  const at = `/galaxy/hosts/${encodeURIComponent(h.id)}`;
  if (act === 'verify') return { method: 'POST' as const, path: `${at}/verify`, body: { reason, name: h.name, ...(askId && { askId }) } };
  if (act === 'unverify') return { method: 'DELETE' as const, path: `${at}/verify`, body: { reason } };
  return { method: 'POST' as const, path: `${at}/${act}`, body: { reason } };
}

/** The page after a write the API made, from its answer, so the host isn't read (and audited) again. */
export function afterAct(h: GalaxyHostFile, act: HostAct, reason: string, answer: { status?: GalaxyHostFile['status'] }, now: string): GalaxyHostFile {
  if (act === 'verify') return { ...h, verified: { at: now, by: null } };
  if (act === 'unverify') return { ...h, verified: null };
  if (act === 'suspend') return { ...h, status: 'suspended', suspendReason: reason };
  return { ...h, status: answer.status ?? h.status, suspendReason: null };
}

// ---------- Parent ----------
// Galaxy turns a typed link into an id with GET /galaxy/hosts?q=; here the picker searches the same read (on Return) and
// the chosen row's id goes. "None" takes it out from under its parent, as Galaxy's empty link does.
export const NO_PARENT = '';

/** The picker's lines, less what the API's parentRule refuses that a row shows: the host itself, an archived host, and
 * any host at all while this one has clubs (one level deep). None comes first while it has a parent. A pick that is a
 * club already, or suspended from archived, isn't on the row: the API's refusal says so. */
export function parentChoices(h: GalaxyHostFile, found: readonly GalaxyHostRow[]) {
  return [
    ...(h.parent ? [{ key: NO_PARENT, label: 'None', value: undefined as string | undefined }] : []),
    ...(h.clubs.length ? [] : found.filter((r) => r.id !== h.id && r.status !== 'archived')).map((r) => ({ key: r.id, label: r.name, value: `@${r.slug}` })),
  ];
}

/** Whether Set is on: a choice made, and not the parent it already has. */
export const parentReady = (h: GalaxyHostFile, picked: string | null) => picked !== null && picked !== (h.parent?.id ?? NO_PARENT);

export const parentWrite = (h: GalaxyHostFile, picked: string, reason: string) => ({
  method: 'PUT' as const,
  path: `/galaxy/hosts/${encodeURIComponent(h.id)}/parent`,
  body: { parentId: picked === NO_PARENT ? null : picked, reason },
});

/** The page after a parent was set: the chosen row, or none. */
export const afterParent = (h: GalaxyHostFile, picked: string, found: readonly GalaxyHostRow[]): GalaxyHostFile => {
  const p = found.find((r) => r.id === picked);
  return { ...h, parent: picked === NO_PARENT ? null : p ? { id: p.id, slug: p.slug, name: p.name } : h.parent };
};

/** A host search, the list's and the picker's: Galaxy's GET /galaxy/hosts?q=, a pasted link or "@link" read as the link,
 * as Galaxy's Set parent reads it. */
export const hostSearch = (q: string) => {
  const t = q.trim();
  const link = /heyorbit\.in\//i.test(t) ? t.replace(/^.*heyorbit\.in\//i, '').split(/[?#]/)[0]!.replace(/^\/+|\/+$/g, '') : t.replace(/^@/, '');
  return `/galaxy/hosts?q=${encodeURIComponent(link)}`;
};
/** Host searches take 2 characters, as the API and Galaxy do. */
export const HOST_MIN = 2;

/** The signed agreement, as a file under a fixed name. */
export const AGREEMENT_FILE = 'agreement.pdf';
