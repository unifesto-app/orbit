// The next ticket and near you this week outside the app, and the icon's long-press menu (boards orbit-widgets, 30 Dec
// 2026). host.tsx gathers what they show and hands it over; signing out, and a launch that starts signed out, clear all
// of it (src/session.ts). A build from before the native modules has none of it, and nothing here throws into the app.
import { Directory, File, Paths } from 'expo-file-system';
import * as QuickActions from 'expo-quick-actions'; // does nothing on a build without its module
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { font } from '../theme';
import type { Look } from './look';
import { getPhotos } from './photos';
import { EMPTY, type Input, lockTimeline, menuFor, NONE, type Photo, photosFor, type Starts, startsNow, ticketAt, ticketTimeline, weekAt, weekTimeline } from './plan';

const android = Platform.OS === 'android';

// What failed, and the native error's code: never its message, which can carry a path or a URL.
const warn = (what: string, e?: unknown) => {
  const code = (e as { code?: unknown } | null | undefined)?.code;
  console.warn(`Widgets: ${what}${typeof code === 'string' && /^[A-Z_]+$/.test(code) ? ` (${code})` : ''}`);
};
const quiet = <T>(what: string, f: () => T): T | undefined => {
  try {
    const r = f();
    if (r instanceof Promise) r.catch((e) => warn(what, e));
    return r;
  } catch (e) {
    warn(what, e);
    return undefined;
  }
};

const made = quiet('not in this build', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without them */
  const { widgetsDirectory }: typeof import('expo-widgets') = require('expo-widgets');
  const it: typeof import('./made') = require('./made');
  const { look }: { look: Look } = require('./look');
  /* eslint-enable @typescript-eslint/no-require-imports */
  if (!widgetsDirectory) warn('no shared folder, is the App Group set up?');
  return { ...it, look: { ...look, face: font.num }, dir: widgetsDirectory as string | null }; // null without the App Group
});

// Each widget as last drawn this launch, so the same again costs nothing.
const drawn = new Map<string, string>();
const fresh = (name: string, as: unknown) => {
  const text = JSON.stringify(as);
  if (drawn.get(name) === text) return false;
  drawn.set(name, text);
  return true;
};
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)); // no undefined, which iOS can't store

type Drawable<C> = { updateSnapshot(p: { look: Look; card: C }): void; updateTimeline(e: { date: Date; props: { look: Look; card: C } }[]): void };
function put<C>(name: string, widgets: readonly Drawable<C>[], over: () => { date: Date; card: C }[], once: () => C) {
  quiet(`${name} not updated`, () => {
    if (!made) return;
    const { look } = made;
    if (android) {
      const card = plain(once());
      if (fresh(name, card)) widgets.forEach((w) => w.updateSnapshot({ look, card }));
      return;
    }
    const entries = over();
    // The first is dated now, which is always new.
    if (fresh(name, entries.map((e, k) => (k ? e : e.card)))) widgets.forEach((w) => w.updateTimeline(entries.map((e) => ({ date: e.date, props: plain({ look, card: e.card }) }))));
  });
}
function putAll(i: Input, now: number, near: boolean) {
  if (!made) return;
  put('Next ticket', made.tickets, () => ticketTimeline(i, now), () => ticketAt(i, now, true));
  if (made.lock) put('Lock screen', [made.lock], () => lockTimeline(i, now), () => ({ ...NONE, title: '', brief: '' }));
  if (near) put('Near you', [made.week], () => weekTimeline(i, now), () => weekAt(i, now, true));
}
function putMenu(i: Input | null, now: number) {
  const items = menuFor(i, now, android);
  if (!fresh('menu', items)) return;
  const icons = { ticket: 'ticket', search: 'magnifyingglass', saved: 'star', chat: 'bubble.left', login: 'person.badge.plus' } as const;
  // Android's are drawables of ours (app.json, scripts/shortcuts.cjs).
  quiet('menu not set', () => QuickActions.setItems(items.map(({ href, ...x }) => ({ ...x, icon: android ? `shortcut_${x.id}` : (`symbol:${icons[x.id]}` as const), params: { href } }))).catch((e) => {
    drawn.delete('menu'); // Android needs a screen up: the next draw tries again
    warn('menu not set', e);
  }));
}

// The pictures, 400 px at most, in the folder a widget can read, each named by its link's own random end.
const folder = () => (made?.dir ? new Directory(made.dir) : null);
const nameOf = (url: string) => `p-${url.split(/[?#]/)[0]!.split('/').pop()!.replace(/\.\w+$/, '').replace(/[^\w-]/g, '').slice(-60)}.jpg`;
const files = () => (folder()?.list() ?? []).filter((f): f is File => f instanceof File && f.name.startsWith('p-'));
const forget = (keep: readonly string[]) => files().forEach((f) => !keep.includes(f.name) && f.delete());
const onPhone = (urls: readonly string[]) => {
  const has = new Map((quiet('pictures not read', files) ?? []).map((f) => [f.name, f.uri]));
  return Object.fromEntries(urls.flatMap((u) => (has.has(nameOf(u)) ? [[u, has.get(nameOf(u))!]] : [])));
};

// A picture's copy, 400 px at its longest, as a file of the app's own; null when any step fails.
let nth = 0;
async function smaller({ url, wide }: Photo): Promise<File | null> {
  const full = new File(Paths.cache, `widget-poster-${++nth}`); // its own name, as another can be on its way too
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
    const { ImageManipulator, SaveFormat }: typeof import('expo-image-manipulator') = require('expo-image-manipulator');
    await File.downloadFileAsync(url, full, { idempotent: true });
    const small = await ImageManipulator.manipulate(full.uri).resize(wide ? { width: 400 } : { height: 400 }).renderAsync();
    return new File((await small.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri);
  } catch (e) {
    warn('no picture', e);
    return null;
  } finally {
    quiet('picture not deleted', () => full.exists && full.delete());
  }
}

const STARTS = 'orbit.widgets.starts';
function starts(tickets: Input['tickets'], now: number): Starts {
  return (
    quiet('starts not kept', () => {
      const raw = Storage.getItemSync(STARTS);
      const next = startsNow(JSON.parse(raw ?? '{}') as Starts, tickets, now);
      // Only once there's a ticket: a phone that has kept nothing still gets its welcome (src/welcome.ts).
      if (JSON.stringify(next) !== (raw ?? '{}')) Storage.setItemSync(STARTS, JSON.stringify(next));
      return next;
    }) ?? {}
  );
}

let turn = 0; // moved by every newer draw and by clearing, so a slow picture never brings back what's gone
let showing = false; // something of theirs is up, since this launch

export type Given = Omit<Input, 'starts' | 'photos' | 'near'>;
/** Draw it all. `near` null: Home hasn't said yet, so what's up of it stays. */
export function drawWidgets(given: Given | null, near: Input['near'] | null) {
  const now = Date.now();
  const mine = ++turn;
  const base: Input = { ...(given ?? EMPTY), near: near ?? [], starts: given ? starts(given.tickets, now) : {}, photos: {} };
  putMenu(given && base, now);
  if (!made) return;
  quiet('not drawn', () => {
    const wanted = photosFor(base, now);
    const urls = wanted.map((p) => p.url);
    const nothing = ticketAt(base, now).is === 'none';
    if (near === null && nothing && !showing) return; // at a launch, before the first answers
    showing = !nothing;
    const draw = () => putAll({ ...base, photos: onPhone(urls) }, now, near !== null);
    draw();
    void (async () => {
      const has = onPhone(urls);
      const got = await getPhotos(made.dir ? wanted.filter((x) => !has[x.url]) : [], {
        make: smaller,
        put: (p, cut) => new File(folder()!, nameOf(p.url)).write(cut.bytesSync()),
        drop: (cut) => quiet('picture not deleted', () => cut.delete()),
        still: () => mine === turn,
      });
      if (mine !== turn) return;
      if (got) draw();
      if (near !== null) forget(urls.map(nameOf)); // the ones nothing shows any more, once the widgets have moved on
    })().catch((e) => warn('no picture', e));
  });
}

/** Everything of the account's off the home and lock screens, its pictures and its menu lines too: at sign-out, and at a
 * launch signed out. */
export function clearWidgets() {
  turn++;
  showing = false;
  drawn.clear();
  const now = Date.now();
  putMenu(null, now);
  putAll(EMPTY, now, true);
  quiet('pictures not deleted', () => forget([]));
  quiet('starts not deleted', () => Storage.getItemSync(STARTS) !== null && Storage.removeItemSync(STARTS));
}
