// App content (AppContent3, Slides3, Slide3; Galaxy's /app-content), pure for Node's tests (content.test.ts). The words
// Orbit itself puts in the app, each list saved whole. Reads: GET /galaxy/app-content, on opening the page and on a pull
// (not audit-logged). Writes: PUT /galaxy/app-content/:key { value, at }, `at` when the list was read (null if never
// saved), so a save over someone else's since is refused (409 changed); POST /galaxy/app-content/image?shape=strip|wide,
// one image (field `image`), refused unless it's the shape (the API never crops). Promote on an event (events.ts) saves
// the Promoted list through contentPath and atOf here. The screens are app/(in)/(staff)/app-content/ and
// contentEditor.tsx. HQ43a: Featured slides, Promoted, Ad strips; HQ43b: Help, chips, Knowledge, Interests, Ask Orbit.
import {
  AD_PLACES,
  type Ad,
  type AdPlace,
  type AskAdmin,
  type CategorySlug,
  categories,
  type ContentAdmin,
  type ContentKey,
  type ContentShape,
  type HelpAnswer,
  hasPage,
  indiaWhen,
  type Knowledge,
  liveAt,
  PHOTO_MAX_BYTES,
  type Promotion,
  SLIDE_KINDS,
  type Slide,
  type Staff,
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

/** AppContent3's lines, in its order, each opening its editor. */
export function contentLines(c: ContentAdmin, now: number): ContentLine[] {
  const { featured, promoted, ads, help, asks, knowledge, interests } = c.content;
  return [
    { key: 'featured', label: 'Featured slides', value: String(featured.length), route: '/app-content/featured' },
    { key: 'promoted', label: 'Promoted', value: count(promoted.length, 'event', 'events'), route: '/app-content/promoted' },
    { key: 'ads', label: 'Ad strips', value: `${ads.filter((a) => liveAt(a, now)).length} live`, route: '/app-content/ads' },
    { key: 'help', label: 'Help answers', value: String(help.length), route: '/app-content/help' },
    { key: 'asks', label: 'Ask Orbit chips', value: String(asks.length), route: '/app-content/asks' },
    { key: 'knowledge', label: 'Knowledge', value: String(knowledge.length), route: '/app-content/knowledge' },
    { key: 'interests', label: 'Interests', value: String(interests.length), route: '/app-content/interests' },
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
  help: (rows: readonly HelpAnswer[]) => [...rows],
  asks: (rows: readonly Chip[]) => rows.map((r) => r.text),
  knowledge: (rows: readonly Knowledge[]) => [...rows],
  interests: (rows: readonly Interest[]) => rows.filter((r) => r.shown).map((r) => r.slug),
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
  help: (rows: readonly HelpAnswer[]) => first(rows, 'Question', (h) => (empty(h.q) ? 'add a question' : empty(h.a) ? 'add an answer' : null)),
  asks: (rows: readonly Chip[]) => first(rows, 'Chip', (c) => (empty(c.text) ? 'add its words' : null)),
  knowledge: (rows: readonly Knowledge[]) => first(rows, 'Entry', (e) => (empty(e.title) ? 'add a title' : empty(e.body) ? 'add what it should know' : null)),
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
  help: (): HelpAnswer => ({ q: '', a: '' }),
  asks: (): Chip => ({ text: '' }),
  knowledge: (): Knowledge => ({ title: '', body: '' }),
};
export const MAX = { featured: 6, promoted: 10, ads: 10, help: 20, asks: 6, knowledge: 50 };

// ---------- Help, chips, Knowledge, Interests ----------

/** A chip is plain text; while edited it's held as { text }, so it has a field to patch, and goes back as text. */
export type Chip = { text: string };
export const chipRows = (list: unknown): Chip[] => (list as string[]).map((text) => ({ text }));

/** Interests as Galaxy's editor lists them: every category, shown ones first in the app's order, then the hidden ones in
 * Orbit's order. Staff never add one: each one's drawing ships in the app. */
export type Interest = { slug: CategorySlug; shown: boolean };
export const interestRows = (list: unknown): Interest[] => {
  const shown = list as CategorySlug[];
  return [...shown.map((slug) => ({ slug, shown: true })), ...categories.filter((c) => !shown.includes(c.slug)).map((c) => ({ slug: c.slug, shown: false }))];
};
export const interestRow = (r: Interest) => ({ title: categories.find((c) => c.slug === r.slug)?.label ?? r.slug, sub: r.shown ? 'Shown' : 'Hidden' });
/** A tap shows or hides a category. */
export const flipInterest = (r: Interest) => ({ shown: !r.shown });
/** Galaxy keeps Save off with every category hidden. */
export const interestsStop = (rows: readonly Interest[]) => (rows.some((r) => r.shown) ? null : 'Show at least one.');

// ---------- Ask Orbit (AppContent3's second group; Galaxy's AskPanel) ----------
// GET /galaxy/ask writes an audit row ("ask.read"), so the page reads it on opening and on a pull only, and Latest
// questions shows what the page read. PUT /galaxy/ask/switch {on} answers {on}. Both need the app-content page, as the
// page itself does (api/src/ask.ts `platform`).

export const ASK_PATH = '/galaxy/ask';
export const ASK_SWITCH_PATH = '/galaxy/ask/switch';
/** Who the API lets flip the switch: the app-content page, as GET /galaxy/ask. */
export const maySwitchAsk = (staff: Staff | null | undefined) => hasPage(staff, 'app-content');
let ask: AskAdmin | null = null;
let askVersion = 0;
export const askNow = () => ask;
export const askVersionNow = () => askVersion;
/** A read's answer, unless the switch was flipped after the read started. */
export function putAsk(a: AskAdmin, from: number) {
  if (from !== askVersion) return;
  ask = a;
  tell();
}
/** The switch saved. */
export function putAskOn(on: boolean) {
  askVersion++;
  if (ask) ask = { ...ask, on };
  tell();
}
export function dropAsk() {
  askVersion++;
  ask = null;
  tell();
}

/** Model cost, in dollars as the API counts it (Galaxy's `dollars`). */
export const dollars = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
const indiaDate = (ms: number) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);

/** AppContent3's Ask Orbit lines after the switch: Model key, Cost today (the India day), Latest questions. */
export const askLines = (a: AskAdmin, now: number) => ({
  key: a.keySet ? 'Set' : 'Not set',
  today: dollars(a.days.find((d) => d.day === indiaDate(now))?.costUsd ?? 0),
  latest: String(a.log.length),
});

/** Galaxy's day column, "24 Dec", from the API's India day. */
export const dayLabel = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m! - 1]}`;
};

export const ASK_STATES: Record<AskAdmin['log'][number]['status'], { text: string; tone: 'plain' | 'act' | 'bad' }> = {
  ok: { text: 'Answered', tone: 'plain' },
  refused: { text: 'Refused', tone: 'act' },
  error: { text: 'Failed', tone: 'bad' },
};
type Asked = AskAdmin['log'][number];
export const askRow = (e: Asked) => ({ title: e.question, sub: join(e.who ?? 'No name yet', indiaWhen(e.at)), tag: ASK_STATES[e.status] });
/** A question's sheet, Galaxy's columns after the question: the reply, then Who, When, State, Tokens, Cost. */
export const askDetail = (e: Asked) => ({
  reply: e.reply ?? '–',
  lines: [
    ['Who', e.who ?? 'No name yet'],
    ['When', indiaWhen(e.at)],
    ['State', ASK_STATES[e.status].text],
    ['Tokens', e.tokens.toLocaleString('en-IN')],
    ['Cost', dollars(e.costUsd)],
  ] as const,
});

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
