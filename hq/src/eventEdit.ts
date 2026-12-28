// An event's editors (EventDetails3, EventPeople3; Acts and Inside the fest in EventPeople3's pattern, plan Q6), ported
// from Galaxy's event page (events/details.tsx, events/lineup.tsx) and their actions (actions.ts setEventDetails,
// addEventPerson, setEventPeople, editPerson, the fest item actions, setEventActs). Pure for Node's tests
// (eventEdit.test.ts); the screens are app/(in)/(staff)/events/[id]/.
// Reads: GET /galaxy/events/:id, GET /galaxy/events/:id/lineup (neither writes an audit row) and GET /galaxy/persons?q=
// (the Add sheet's search, on Return only).
// Each list save sends `shown`, the list as the editor opened it, so the API refuses (409 stale) a list changed since.
// The fest items' order has no `shown` in the API (OrderFestItems is { ids }): it refuses an order that isn't every item
// once, which is its stale check, and the body is Galaxy's.
import {
  boxOf,
  DETAIL_LABELS,
  detailsOf,
  type EventAct,
  type EventDetails,
  type EventLanguage,
  FEST_ITEM_KINDS,
  FEST_TYPES,
  type FestItemKind,
  formatLines,
  keysOf,
  type PersonLink,
  parseLines,
  type StaffEvent,
  type StaffFestItem,
  type StaffLineup,
  MAX_EVENT_PEOPLE,
  type StaffPerson,
  type TeamEvent,
  typedClip,
} from '@orbit/contract';

import { initials } from './account.ts';

export { formatLines, parseLines };

const enc = encodeURIComponent;

// ---------- What the event screen and its editors share ----------
// The event screen's reads (and every editor's answer) by event id, so an editor opens on the list the screen showed,
// reads nothing more, and the screen shows what an editor saved. Each open event screen holds its entry (counted, so
// the same event twice in the stack keeps it until both close). Each part (the event, the lineup) has its version, raised
// by every save of it: a read that started before a save answers the part as it was, so it's dropped rather than undo
// the save, and a save of one part never drops a read of the other.

export type Shared = { event?: StaffEvent; lineup?: StaffLineup };
type Part = keyof Shared;
type Entry = Shared & { v: Record<Part, number>; held: number };
const all = new Map<string, Entry>();
const subs = new Set<() => void>();
const tell = () => {
  for (const f of subs) f();
};
export const shared = (id: string): Shared | undefined => all.get(id); // the entry itself: a stable snapshot
/** A part's version now: a read notes it when it starts and hands it to share. */
export const version = (id: string, part: Part) => all.get(id)?.v[part] ?? 0;
/** An event screen opening: holds the entry until the function it answers is called. */
export function hold(id: string) {
  const e = all.get(id);
  all.set(id, e ? { ...e, held: e.held + 1 } : { v: { event: 0, lineup: 0 }, held: 1 });
  return () => {
    const now = all.get(id);
    if (!now) return;
    if (now.held > 1) all.set(id, { ...now, held: now.held - 1 });
    else all.delete(id);
    tell();
  };
}
/** A read's answer of one part, for an open event screen, unless that part was saved after the read started (`from`). */
export function share<K extends Part>(id: string, part: K, value: NonNullable<Shared[K]>, from: number) {
  const e = all.get(id);
  if (!e || e.v[part] !== from) return;
  all.set(id, { ...e, [part]: value });
  tell();
}
/** A save (an editor's, or the event screen's own), for the event screen when it's open: each part given is put and its
 * version raised; `touched` raises a part's version with nothing to put (a person saved before the lineup came). */
export function update(id: string, put: Shared, touched: Part[] = []) {
  const e = all.get(id);
  if (!e) return;
  const v = { ...e.v };
  for (const k of [...(Object.keys(put) as Part[]), ...touched]) v[k]++;
  all.set(id, { ...e, ...put, v });
  tell();
}
export const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** A refused list save offers Reload only when the list itself moved (stale, a person or host gone): elsewise
 * (offline, your own host) Reload would only throw away what's here. */
export const reloads = (error: string) => ['stale', 'noPerson', 'noHost'].includes(error);

/** A person's own fields saved: in the shared lineup too, with the role they have there. */
export const withPerson = (l: StaffLineup, p: StaffPerson): StaffLineup => ({ ...l, people: l.people.map((x) => (x.id === p.id ? { ...p, role: x.role } : x)) });

export const lineupPath = (id: string) => `/galaxy/events/${enc(id)}/lineup`;

/** Event3's On the page values: how many people ("4"), acts ("1 host") and things inside the fest; none when empty. */
export function lineupValues(l: StaffLineup | undefined) {
  if (!l) return { people: undefined, acts: undefined, fest: undefined };
  const n = l.acts.length;
  return {
    people: l.people.length ? String(l.people.length) : undefined,
    acts: n ? `${n} ${n === 1 ? 'host' : 'hosts'}` : undefined,
    fest: l.festItems.length ? String(l.festItems.length) : undefined,
  };
}

// ---------- Details (EventDetails3) ----------

type Key = keyof EventDetails;
/** What's typed: each of the category's boxes as text, the age ('' Any, '18', '21'), the languages and the meetup's switch. */
export type DetailsDraft = { boxes: Partial<Record<Key, string>>; minAge: string; languages: EventLanguage[]; inRoom: boolean };

export const detailsDraft = (e: StaffEvent['event']): DetailsDraft => ({
  boxes: Object.fromEntries(keysOf(e.category).map((k) => [k, boxOf(k, e.details)])),
  minAge: e.minAge ? String(e.minAge) : '',
  languages: e.languages ?? [], // an older API doesn't send it
  inRoom: e.inRoom,
});

/** The draft once there's one: what's typed is never replaced by a read that comes later (a lock, a refusal, a pull). */
export const keepDraft = <T>(draft: T | null, loaded: T | null): T | null => draft ?? loaded;

export const AGE_OPTIONS = [
  { key: '', label: 'Any' },
  { key: '18', label: '18+' },
  { key: '21', label: '21+' },
];
export const FEST_TYPE_OPTIONS = [{ key: '', label: 'None' }, ...FEST_TYPES.map((t) => ({ key: t, label: t }))];

export type DetailField =
  | { key: Key; kind: 'pick'; label: string }
  | { key: Key; kind: 'team'; label: string }
  | { key: Key; kind: 'line'; label: string }
  | { key: Key; kind: 'box'; heading: string; hint: string };

/** The category's boxes as Galaxy draws them: fest type a choice, team sizes 1 to 10, the lists a box each ("name |
 * brief" lines, highlights one a line) under its heading, the rest a line of up to 120. */
export function detailFields(category: string | null): DetailField[] {
  return keysOf(category).map((k): DetailField => {
    const label = DETAIL_LABELS[k];
    if (k === 'festType') return { key: k, kind: 'pick', label };
    if (k === 'teamMin' || k === 'teamMax') return { key: k, kind: 'team', label };
    const at = label.indexOf(' (');
    if (at > 0) return { key: k, kind: 'box', heading: label.slice(0, at), hint: label.slice(at + 2, -1) };
    return { key: k, kind: 'line', label };
  });
}

/** A list box's note under it, EventDetails3's: "One per line: name | brief", each list in its own words. */
export const boxNote = (hint: string) => (hint.includes('|') ? `One per line: ${hint}` : null);

/** PATCH /galaxy/events/:id/details, as Galaxy's setEventDetails: the boxes whole, the age, the
 * languages when they aren't `was`, inRoom on a meetup only. */
export function detailsWrite(id: string, category: string | null, d: DetailsDraft, was: readonly EventLanguage[] = []) {
  return {
    path: `/galaxy/events/${enc(id)}/details`,
    body: {
      details: detailsOf(category, (k) => (d.boxes[k] ?? '').trim()),
      minAge: d.minAge ? Number(d.minAge) : null,
      ...(d.languages.join() !== was.join() ? { languages: d.languages } : {}),
      ...(category === 'meetups' ? { inRoom: d.inRoom } : {}),
    },
  };
}

/** The event screen's page after a details save, from the API's answer (the event as its team reads it). */
export function afterDetails(s: StaffEvent, answer: TeamEvent): StaffEvent {
  const { onlineLink: _private, ...event } = answer;
  return { ...s, event };
}

// ---------- People (EventPeople3) ----------

export type Credit = { personId: string; role: string };
export type OnEvent = StaffPerson & { role: string };

export const creditsOf = (people: readonly OnEvent[]): Credit[] => people.map((p) => ({ personId: p.id, role: p.role }));
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const personRow = (p: OnEvent) => ({ face: initials(p.name), title: p.name, sub: [p.role, p.headline].filter(Boolean).join(' · ') });

/** PUT /galaxy/events/:id/people: the whole list, and `shown`, the list the editor opened on. */
export const peopleWrite = (id: string, shown: Credit[], people: Credit[]) => ({ path: `/galaxy/events/${enc(id)}/people`, body: { shown, people } });

/** Someone new, saved at once as on the web: only the addition, to the list as the API has it (`shown`), so the
 * editor's own moves, roles and removals stay pending for Save. Null when that list is full: Save takes them then. */
export const addWrite = (id: string, shown: Credit[], made: Credit) => (shown.length >= MAX_EVENT_PEOPLE ? null : peopleWrite(id, shown, [...shown, made]));

/** The Add sheet's search, 80 characters at most as Galaxy's; empty reads the first 50 by name. */
export function personsPath(q: string) {
  const t = q.trim().slice(0, 80);
  return `/galaxy/persons${t ? `?q=${enc(t)}` : ''}`;
}

/** POST /galaxy/persons: someone new, from a name and a line. */
export const newPersonBody = (name: string, headline: string) => ({ name: name.trim(), headline: headline.trim() });

/** Links as the box shows them, one a line: the label, then the https address ("Website https://asha.in"). */
export const linksText = (links: readonly PersonLink[]) => links.map((l) => `${l.label} ${l.url}`).join('\n');
/** And back, as Galaxy's editPerson: split at the last space. */
export const linksOf = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const at = l.lastIndexOf(' ');
      return { label: l.slice(0, Math.max(at, 0)).trim(), url: l.slice(at + 1) };
    });

export type PersonDraft = { role: string; name: string; headline: string; bio: string; links: string; clip: string };
export const personDraft = (p: OnEvent): PersonDraft => ({ role: p.role, name: p.name, headline: p.headline, bio: p.bio ?? '', links: linksText(p.links), clip: p.clip ?? '' });

/** PATCH /galaxy/persons/:id, as Galaxy's editPerson; null when only the role (the list's, saved with it) changed.
 * The sheet refuses a clip that isn't one before this. */
export function personWrite(p: OnEvent, d: PersonDraft) {
  const body = { name: d.name.trim(), headline: d.headline.trim(), bio: d.bio.trim() || null, links: linksOf(d.links) };
  const clip = typedClip(d.clip);
  const was = { name: p.name, headline: p.headline, bio: p.bio, links: p.links.map(({ label, url }) => ({ label, url })) };
  // Sent only when it's changed here, so saving a name never clears a clip someone else has just added.
  const newClip = clip !== (p.clip ?? null);
  return same(body, was) && !newClip ? null : { path: `/galaxy/persons/${enc(p.id)}`, body: { ...body, ...(newClip && { clip }) } };
}

// ---------- Acts ----------

export const actRow = (a: EventAct) => ({ face: initials(a.name), title: a.name, sub: [a.slug, a.shown ? 'Shown' : 'Hidden'].join(' · ') });
/** PUT /galaxy/events/:id/acts: the host ids in order, and `shown`, the list the editor opened on. */
export const actsWrite = (id: string, shown: string[], hostIds: string[]) => ({ path: `/galaxy/events/${enc(id)}/acts`, body: { shown, hostIds } });

// ---------- Inside the fest ----------

export type ItemDraft = { title: string; kind: FestItemKind; when: string; where: string; about: string; team: string; prize: string; actHostId: string };
export const itemDraft = (it?: StaffFestItem): ItemDraft => ({
  title: it?.title ?? '',
  kind: it?.kind ?? FEST_ITEM_KINDS[0],
  when: it?.when ?? '',
  where: it?.where ?? '',
  about: it?.about ?? '',
  team: it?.team ?? '',
  prize: it?.prize ?? '',
  actHostId: it?.actHostId ?? '',
});
/** A fest item's body, as Galaxy's festItem: trimmed, the optional ones null when empty. */
export const itemBody = (d: ItemDraft) => ({
  title: d.title.trim(),
  kind: d.kind,
  when: d.when.trim(),
  where: d.where.trim(),
  about: d.about.trim(),
  team: d.team.trim() || null,
  prize: d.prize.trim() || null,
  actHostId: d.actHostId.trim() || null,
});
export const itemRow = (it: StaffFestItem) => ({ face: initials(it.title), title: it.title, sub: [it.kind, it.when, it.where].filter(Boolean).join(' · ') });
export const addItemPath = (id: string) => `/galaxy/events/${enc(id)}/fest-items`;
export const itemPath = (itemId: string) => `/galaxy/fest-items/${enc(itemId)}`;
/** PUT /galaxy/events/:id/fest-items/order: every item's id, in the new order. */
export const orderWrite = (id: string, ids: string[]) => ({ path: `/galaxy/events/${enc(id)}/fest-items/order`, body: { ids } });
