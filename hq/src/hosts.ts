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

// Galaxy's team words, the owner's seat named Owner as the board has it.
const ROLE = { admin: 'Admin', lead: 'Lead', crew: 'Crew' } as const;

/** Host3's page: tags, then Details, Team and Clubs. Parent and Agreement are the lines that do something. */
export function hostFile(h: GalaxyHostFile) {
  const tags: { text: string; tone: Tone }[] = [
    { text: HOST_STATUS_WORDS[h.status], tone: HOST_TONES[h.status] },
    ...(h.verified ? [{ text: 'Verified', tone: 'plain' as const }] : []),
    { text: kindWord(h.kind), tone: 'plain' },
  ];
  const a = h.agreement;
  const details = {
    verified: h.verified ? `since ${indiaDay(h.verified.at)}` : 'No',
    city: h.city,
    followers: whole(h.followers),
    shown: h.visibility === 'public' ? 'Public' : 'Private',
    website: h.website,
    parent: h.parent?.name ?? 'None',
    owner: [h.owner.name, h.owner.phone, h.owner.email].filter(Boolean).join(' · '),
    // null: no agreement published, so no line. A signed one opens its PDF.
    agreement: !a ? null : !a.signed ? 'Not signed' : `v${a.signed.version} · signed ${indiaDay(a.signed.at)}${a.current ? '' : ' · newer to sign'}`,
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
  unverify: { button: 'Unverify', title: 'Remove verification', bad: true },
};
/** Galaxy's `who` for every host action. */
export const hostWho = (h: GalaxyHostFile) => `Reason · ${h.name}'s Admins see this`;

/** The write for an act, its body as Galaxy sends it: Verify carries the name staff saw, so a rename since refuses it. */
export function hostWrite(h: GalaxyHostFile, act: HostAct, reason: string) {
  const at = `/galaxy/hosts/${encodeURIComponent(h.id)}`;
  if (act === 'verify') return { method: 'POST' as const, path: `${at}/verify`, body: { reason, name: h.name } };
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

/** The picker's lines: the found hosts but the host itself (the API refuses a host as its own parent), and None first
 * while it has a parent. */
export function parentChoices(h: GalaxyHostFile, found: readonly GalaxyHostRow[]) {
  return [
    ...(h.parent ? [{ key: NO_PARENT, label: 'None', value: undefined as string | undefined }] : []),
    ...found.filter((r) => r.id !== h.id).map((r) => ({ key: r.id, label: r.name, value: `@${r.slug}` })),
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

/** The search the picker reads: Galaxy's GET /galaxy/hosts?q=. */
export const hostSearch = (q: string) => `/galaxy/hosts?q=${encodeURIComponent(q)}`;

/** The signed agreement, as a file under a fixed name. */
export const AGREEMENT_FILE = 'agreement.pdf';
