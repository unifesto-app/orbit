// The next ticket and near you this week outside the app, the Live Activity, and the icon's long-press menu (boards
// orbit-widgets, 30 Dec 2026). host.tsx gathers what they show and hands it over; signing out, and a launch that starts signed out, clear all
// of it (src/session.ts). A build from before the native modules has none of it, and nothing here throws into the app.
import { Directory, File, Paths } from 'expo-file-system';
import * as QuickActions from 'expo-quick-actions'; // does nothing on a build without its module
import Storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';

import { font } from '../theme';
import type { Look } from './look';
import { getPhotos } from './photos';
import type { Running } from './tell';
import { EMPTY, type Hold, type Input, liveAt, type LiveCard, type LiveKept, liveNext, liveOn, lockTimeline, menuFor, NONE, type Photo, photosFor, type Starts, startsNow, ticketAt, ticketTimeline, weekAt, weekTimeline } from './plan';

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
const LIVE = 'orbit.widgets.live'; // LiveKept, so a later launch knows the one that's up
const keptLive = () => quiet('Live Activity not known', () => JSON.parse(Storage.getItemSync(LIVE) ?? 'null') as LiveKept | null) ?? null;

// The push token of the one that's up, for the API (tell.ts): read when asked, and `onToken` runs when iOS gives a new one.
let onToken = () => {};
export const whenLiveToken = (f: () => void) => void (onToken = f);
let heard: { id: string; sub: { remove(): void } } | null = null;
type Activity = ReturnType<NonNullable<NonNullable<typeof made>['live']>['start']>;
function hear(a: Activity | undefined) {
  if (heard?.id === a?.getId()) return;
  heard?.sub.remove();
  heard = a ? { id: a.getId(), sub: a.addPushTokenListener(() => onToken()) } : null;
}
/** What the API is told is running, a hold's left out; null on a phone or a build without them. */
export async function liveList(): Promise<Running[] | null> {
  const live = made?.live;
  if (!live) return null;
  const up = keptLive()?.up;
  const what = up && liveOn(up.link);
  const token = what && (await live.getInstances().find((a) => a.getId() === up.id)?.getPushToken().catch(() => null));
  return token ? [{ token, ...what }] : [];
}
/** At the front: the API may have moved the card on, or they've swiped it away, so the next draw doesn't take it as known. */
export const recheckLive = () => void drawn.delete('live');
/** The Live Activity as `card` has it (liveNext decides): the one that's up moved on, or started; every other one ended. */
function putLive(card: LiveCard | null) {
  const live = made?.live;
  if (!live || !fresh('live', card)) return;
  quiet('Live Activity not drawn', () => {
    const kept = keptLive();
    const save = (k: LiveKept) => {
      const text = k.up || Object.keys(k.gone).length ? JSON.stringify(k) : null;
      quiet('Live Activity not kept', () => (text ? Storage.setItemSync(LIVE, text) : kept && Storage.removeItemSync(LIVE)));
    };
    const running = live.getInstances();
    const next = liveNext(kept, running.map((a) => a.getId()), card, Date.now());
    save(next.keep);
    for (const a of running) if (next.end.includes(a.getId())) quiet('Live Activity not ended', () => a.end('immediate'));
    const on = running.find((a) => a.getId() === next.update);
    quiet('Live Activity not heard', () => hear(on));
    if (!card) return;
    const props = plain(card);
    const turns = card.at > Date.now() ? new Date(card.at) : undefined; // iOS draws it again then, with the app closed too
    if (on) return on.update(props, turns);
    if (!next.start) return;
    try {
      const a = live.start(props, card.link, turns);
      save({ ...next.keep, up: { id: a.getId(), link: card.link, since: card.since } });
      quiet('Live Activity not heard', () => hear(a));
    } catch (e) {
      drawn.delete('live'); // switched off in Settings, or the app isn't in front: the next draw tries again
      throw e;
    }
  });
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
const nameOf = ({ url, mini }: Pick<Photo, 'url' | 'mini'>) => `p-${mini ? 'mini-' : ''}${url.split(/[?#]/)[0]!.split('/').pop()!.replace(/\.\w+$/, '').replace(/[^\w-]/g, '').slice(-60)}.jpg`;
const files = () => (folder()?.list() ?? []).filter((f): f is File => f instanceof File && f.name.startsWith('p-'));
const forget = (keep: readonly string[]) => files().forEach((f) => !keep.includes(f.name) && f.delete());
const onPhone = (wanted: readonly Photo[]) => {
  const has = new Map((quiet('pictures not read', files) ?? []).map((f) => [f.name, f.uri]));
  return Object.fromEntries(wanted.flatMap((p) => (has.has(nameOf(p)) ? [[p.url, has.get(nameOf(p))!]] : [])));
};

// A picture's copy, 400 px at its longest, or for the Live Activity a 108 px square from its middle, as a file of the app's own; null when any step fails.
let nth = 0;
async function smaller({ url, wide, mini }: Photo): Promise<File | null> {
  const full = new File(Paths.cache, `widget-poster-${++nth}`); // its own name, as another can be on its way too
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- optional: a static import throws on a build without it
    const { ImageManipulator, SaveFormat }: typeof import('expo-image-manipulator') = require('expo-image-manipulator');
    await File.downloadFileAsync(url, full, { idempotent: true });
    const cut = ImageManipulator.manipulate(full.uri);
    if (mini) cut.resize(wide ? { height: 108 } : { width: 108 }).crop({ originX: wide ? 18 : 0, originY: wide ? 0 : 18, width: 108, height: 108 });
    else cut.resize(wide ? { width: 400 } : { height: 400 });
    const small = await cut.renderAsync();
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
/** Draw it all. `near` null: Home hasn't said yet, so what's up of it stays. Answers when the Live Activity next changes. */
export function drawWidgets(given: Given | null, near: Input['near'] | null, hold: Hold | null): number | null {
  const now = Date.now();
  const mine = ++turn;
  const base: Input = { ...(given ?? EMPTY), near: near ?? [], starts: given ? starts(given.tickets, now) : {}, photos: {} };
  putMenu(given && base, now);
  if (!made) return null;
  quiet('not drawn', () => {
    const wanted = photosFor(base, now);
    const big = wanted.filter((p) => !p.mini);
    const drawLive = () => putLive(given && liveAt({ ...base, photos: onPhone(wanted.filter((p) => p.mini)) }, hold, now).card);
    drawLive();
    const nothing = ticketAt(base, now).is === 'none';
    if (near === null && nothing && !showing) return; // at a launch, before the first answers
    showing = !nothing;
    const draw = () => putAll({ ...base, photos: onPhone(big) }, now, near !== null);
    draw();
    void (async () => {
      const got = await getPhotos(made.dir ? wanted.filter((p) => !onPhone([p])[p.url]) : [], {
        make: smaller,
        put: (p, cut) => new File(folder()!, nameOf(p)).write(cut.bytesSync()),
        drop: (cut) => quiet('picture not deleted', () => cut.delete()),
        still: () => mine === turn,
      });
      if (mine !== turn) return;
      if (got) {
        draw();
        drawLive();
      }
      if (near !== null) forget(wanted.map(nameOf)); // the ones nothing shows any more, once the widgets have moved on
    })().catch((e) => warn('no picture', e));
  });
  return (made.live && given && quiet('not timed', () => liveAt(base, hold, now).again)) ?? null;
}

/** Everything of the account's off the home and lock screens, its pictures and its menu lines too: at sign-out, and at a
 * launch signed out. */
export function clearWidgets() {
  turn++;
  showing = false;
  drawn.clear();
  const now = Date.now();
  putMenu(null, now);
  putLive(null);
  putAll(EMPTY, now, true);
  quiet('pictures not deleted', () => forget([]));
  quiet('Live Activity not forgotten', () => Storage.getItemSync(LIVE) !== null && Storage.removeItemSync(LIVE));
  quiet('starts not deleted', () => Storage.getItemSync(STARTS) !== null && Storage.removeItemSync(STARTS));
}
