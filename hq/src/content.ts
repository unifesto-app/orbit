// App content (AppContent3, Slides3, Slide3; Galaxy's /app-content), pure for Node's tests (content.test.ts). The words
// Orbit itself puts in the app, each list saved whole. Reads: GET /galaxy/app-content, on opening the page and on a pull
// (not audit-logged). Writes: PUT /galaxy/app-content/:key { value, at }, `at` when the list was read (null if never
// saved), so a save over someone else's since is refused (409 changed); POST /galaxy/app-content/image?shape=strip|wide,
// one image (field `image`), refused unless it's the shape (the API never crops). Promote on an event (events.ts) saves
// the Promoted list through contentPath and atOf here. The screens are app/(in)/(staff)/app-content/ and
// contentEditor.tsx. HQ43a: Featured slides, Promoted, Ad strips; HQ43b adds Help, chips, Knowledge, Interests, Ask Orbit.
import {
  AD_PLACES,
  type Ad,
  type AdPlace,
  type ContentAdmin,
  type ContentKey,
  type ContentShape,
  indiaWhen,
  liveAt,
  PHOTO_MAX_BYTES,
  type Promotion,
  SLIDE_KINDS,
  type Slide,
} from '@orbit/contract';

export const CONTENT_PATH = '/galaxy/app-content';
export const contentPath = (key: ContentKey) => `${CONTENT_PATH}/${encodeURIComponent(key)}`;
export const imagePath = (shape: ContentShape) => `${CONTENT_PATH}/image?shape=${shape}`;
/** The `at` a list goes back with: when the read saw it saved, null if never. */
export const atOf = (c: ContentAdmin, key: ContentKey) => c.saved[key]?.at ?? null;

// ---------- What the page read, shared with its editors ----------
// The page (app-content/index.tsx) puts each read here; an editor opens on the list as the page showed it, and a save
// puts the saved list back so the page's counts and "Saved" line follow. Every save raises the version: a read that
// started before a save answers the list as it was, so it's dropped rather than undo the save.
let held: ContentAdmin | null = null;
let version = 0;
const subs = new Set<() => void>();
const tell = () => {
  for (const f of subs) f();
};
export const contentNow = () => held;
export const contentVersion = () => version;
/** A read's answer, unless a save came after the read started (`from`, contentVersion() when it started). */
export function putContent(c: ContentAdmin, from: number) {
  if (from !== version) return;
  held = c;
  tell();
}
/** A list saved: its value and new `at`, by this person. */
export function putList(key: ContentKey, value: unknown, at: string, by: string | null) {
  version++;
  if (held) held = { content: { ...held.content, [key]: value }, saved: { ...held.saved, [key]: { at, by } } };
  tell();
}
/** The page closed: nothing kept for the next visit, or the next account. */
export function dropContent() {
  version++;
  held = null;
  tell();
}
export const subscribeContent = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

// ---------- The page (AppContent3) ----------

export type ContentLine = { key: string; label: string; value: string; route: string };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** AppContent3's lines, in its order, each opening its editor. HQ43b adds Help answers, Ask Orbit chips, Knowledge and
 * Interests after these. */
export function contentLines(c: ContentAdmin, now: number): ContentLine[] {
  const { featured, promoted, ads } = c.content;
  return [
    { key: 'featured', label: 'Featured slides', value: String(featured.length), route: '/app-content/featured' },
    { key: 'promoted', label: 'Promoted', value: count(promoted.length, 'event', 'events'), route: '/app-content/promoted' },
    { key: 'ads', label: 'Ad strips', value: `${ads.filter((a) => liveAt(a, now)).length} live`, route: '/app-content/ads' },
  ];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Under an editor's title, as Slides3: "Saved 2 Dec by Karthik M.", the day in India. */
export function savedLine(s: ContentAdmin['saved'][ContentKey]) {
  if (!s) return 'Never saved';
  const d = new Date(Date.parse(s.at) + 330 * 60_000);
  return `Saved ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${s.by ? ` by ${s.by}` : ''}`;
}

// ---------- An editor's list ----------
// Each row keeps an id of its own while the editor is open, so an upload that finishes after a row moved or went lands
// on the row it started on, or nowhere.

export type Row<T> = { id: number; v: T };
export const rowsOf = <T>(list: readonly T[]): Row<T>[] => list.map((v, id) => ({ id, v }));
export const nextId = (rows: readonly Row<unknown>[]) => rows.reduce((m, r) => Math.max(m, r.id), -1) + 1;
export const patchRow = <T>(rows: readonly Row<T>[], id: number, p: Partial<T>): Row<T>[] => rows.map((r) => (r.id === id ? { id, v: { ...r.v, ...p } } : r));

// A link as staff paste it ("https://heyorbit.in/event/open-mic-night", or "/event/open-mic-night"), as the app's route.
export const route = (v: string | undefined) => v?.trim().replace(/^(https?:\/\/)?(www\.)?heyorbit\.in(?=\/)/, '') || undefined;
// Drops what's empty, so an untouched optional field isn't sent as "".
const tidy = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T;

/** Each list as it's sent, as Galaxy's editors send it. A pick keeps only its link and times; an image strip shows no
 * words, so its kicker and line go. */
export const VALUE = {
  featured: (rows: readonly Slide[]) =>
    rows.map((s) => (s.kind === 'pick' ? tidy({ kind: s.kind, href: route(s.href), starts: s.starts, ends: s.ends }) : tidy({ ...s, href: route(s.href) }))),
  promoted: (rows: readonly Promotion[]) => rows.map((p) => tidy({ ...p, href: route(p.href) })),
  ads: (rows: readonly Ad[]) => rows.map((a) => tidy({ ...a, href: route(a.href), ...(a.image ? { kicker: undefined, line: undefined } : {}) })),
};

/** Whether what's on screen would save something new: the list as sent against the list as read. */
export const changed = <T>(toValue: (rows: T[]) => unknown, rows: readonly Row<T>[], read: T[]) =>
  JSON.stringify(toValue(rows.map((r) => r.v))) !== JSON.stringify(toValue(read));

/** The body of a save: the whole list and the `at` it was read with (after a refusal, still that one). */
export const saveBody = <T>(toValue: (rows: T[]) => unknown, rows: readonly Row<T>[], at: string | null) => ({ value: toValue(rows.map((r) => r.v)), at });

/** A refused save offers Reload only when someone saved the list since: anything else, Reload would only throw away
 * what's typed. */
export const reloads = (error: string) => error === 'changed';

// What Galaxy's `required` boxes stop before a save: the first empty field, named by its row ("Ad 1: add a title"),
// so the API's schema words never show for a box left empty.
const first = <T>(rows: readonly T[], noun: string, check: (v: T) => string | null) => {
  for (const [i, v] of rows.entries()) {
    const p = check(v);
    if (p) return `${noun} ${i + 1}: ${p}`;
  }
  return null;
};
const empty = (v: string | undefined) => !v?.trim();
export const PROBLEM = {
  featured: (rows: readonly Slide[]) =>
    first(rows, 'Slide', (s) =>
      s.kind === 'pick' ? (empty(s.href) ? 'add its link' : null) : !s.image ? 'upload a 4:3 image' : empty(s.label) ? 'add a label' : null,
    ),
  promoted: (rows: readonly Promotion[]) => first(rows, 'Event', (p) => (empty(p.href) ? 'add its link' : null)),
  ads: (rows: readonly Ad[]) =>
    first(rows, 'Ad', (a) =>
      empty(a.title)
        ? 'add a title'
        : !a.image && empty(a.kicker)
          ? 'add a kicker'
          : !a.image && empty(a.line)
            ? 'add a line'
            : a.places.length === 0
              ? 'show it somewhere'
              : null,
    ),
};

// ---------- Rows ----------

type Timed = { starts?: string; ends?: string };
/** Whether it's on phones now, and until or from when, as Galaxy's badge: India time, whatever the phone's zone. */
export function timing(t: Timed, now: number) {
  if (liveAt(t, now)) return t.ends ? `Live until ${indiaWhen(t.ends)}` : 'Live';
  if (t.starts && Date.parse(t.starts) > now) return `Starts ${indiaWhen(t.starts)}`;
  return t.ends ? `Ended ${indiaWhen(t.ends)}` : 'Ended';
}

const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ');

/** Slides3's row: an image slide by its label, a pick by its link; under it the kind, where it opens and when. */
export const slideRow = (s: Slide, now: number) =>
  s.kind === 'image'
    ? { title: s.label || 'No label yet', sub: join(SLIDE_KINDS.image, route(s.href), timing(s, now)) }
    : { title: route(s.href) ?? 'No link yet', sub: join(SLIDE_KINDS.pick, timing(s, now)) };

export const promotedRow = (p: Promotion, now: number) => ({ title: route(p.href) ?? 'No link yet', sub: timing(p, now) });

const PLACES = Object.keys(AD_PLACES) as AdPlace[];
export const adRow = (a: Ad, now: number) => ({
  title: a.title || 'No title yet',
  sub: join(PLACES.filter((p) => a.places.includes(p)).map((p) => AD_PLACES[p]).join(', ') || 'Nowhere', timing(a, now)),
});

/** Shows on: a place ticked or unticked, the rest kept in Home, Search, Account order. */
export const togglePlace = (places: readonly AdPlace[], p: AdPlace): AdPlace[] =>
  places.includes(p) ? places.filter((q) => q !== p) : PLACES.filter((q) => q === p || places.includes(q));

export const BLANK = {
  featured: (): Slide => ({ kind: 'pick', href: '' }),
  promoted: (): Promotion => ({ href: '' }),
  ads: (): Ad => ({ kicker: '', title: '', line: '', colour: 'forest', places: ['home'] }),
};
export const MAX = { featured: 6, promoted: 10, ads: 10 };

// ---------- Images ----------
// The library crops to the shape on Android (its editor takes `aspect`). iOS's editor only crops square, which the API
// would always refuse, and HQ has no image manipulator to cut the shape as Event Partner does, so on iOS the photo goes
// as it is and the API's own words say when it isn't the shape. Android: never ask for media permission first.

export const ASPECT: Record<ContentShape, [number, number]> = { wide: [4, 3], strip: [9, 2] };
export const pickOptions = (shape: ContentShape, os: string) => ({
  mediaTypes: ['images' as const],
  allowsEditing: os === 'android',
  aspect: ASPECT[shape],
  quality: 0.85,
});
/** Over 5 MB never leaves the phone. */
export const tooBig = (bytes: number | null | undefined) => (bytes && bytes > PHOTO_MAX_BYTES ? 'That image is over 5 MB.' : null);
