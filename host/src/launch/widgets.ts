// Event Partner's Door outside the app (trial, 30 Dec 2026): a small home widget on both platforms, and on iPhone a Live
// Activity. The scanner (src/app/scan.tsx) hands over its count, signing out (src/session.ts) clears everything. Play
// Partner and a build from before the module have none of it, and nothing here ever throws into the app.
// - The widget shows the last door this phone opened; before one, and after sign-out, "Open a door in Event Partner".
// - The Live Activity starts at an event's first count here, once: swiped away, it stays away. It ends when check-in
//   closes. ponytail: that's a timer in the running app; with the app killed, iOS ends it at 8 hours. A push from the
//   API ends it on time, and moves it with other doors' scans.
import type { TeamEvent } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { font } from '@orbit/mobile/theme';
import { palette } from '@orbit/tokens';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { isLaunch } from '../variant';
import { CHECK_IN_CLOSES_AFTER } from './day';
import type { DoorProps, Look } from './doorLayout';
import { doorIs, doorNow, isAnswer } from './widgetPlan';

const look: Look = { ground: palette.iris, ink: palette.charcoal, light: palette.stone, face: font.num };

// What failed, and the native error's code: never its message, which can carry a path or a URL.
const warn = (what: string, e?: unknown) => {
  const code = (e as { code?: unknown } | null | undefined)?.code;
  console.warn(`Door widget: ${what}${typeof code === 'string' && /^[A-Z_]+$/.test(code) ? ` (${code})` : ''}`);
};

function load() {
  if (!isLaunch) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without them */
    const W: typeof import('expo-widgets') = require('expo-widgets');
    const { doorWidget, doorActivity }: typeof import('./doorLayout') = require('./doorLayout');
    /* eslint-enable @typescript-eslint/no-require-imports */
    if (!W.widgetsDirectory) warn('no shared folder, is the App Group set up?');
    return {
      // Made at each launch, which is when the phone gets the layout and the empty text.
      widget: W.createWidget<DoorProps>('Door', doorWidget, { look }),
      activity: Platform.OS === 'ios' ? W.createLiveActivity<DoorProps>('Door', doorActivity) : null,
      dir: W.widgetsDirectory as string | null, // null without the App Group
    };
  } catch (e) {
    warn('not in this build', e);
    return null;
  }
}
const made = load();

type At = { hostId: string; eventId: string; title: string };
let turn = 0; // moved by every newer count and by clearing, so a slow answer never brings back an old door
let about: { eventId: string; event?: Promise<Result<TeamEvent>>; photo?: string; saving?: Promise<string | null> } | null = null;
let shown: string | null = null; // the event on the widget since this launch
let live: string | null = null; // the event the activity was started for
let closing: ReturnType<typeof setTimeout> | undefined;

// The widget is an extra: when a step fails, the app goes on without it.
const quiet = (what: string, f: () => unknown) => {
  try {
    void Promise.resolve(f()).catch((e) => warn(what, e));
  } catch (e) {
    warn(what, e);
  }
};

const photoFile = () => (made?.dir ? new File(new Directory(made.dir), 'door.jpg') : null);
const forgetPhoto = () => {
  const f = photoFile();
  if (f?.exists) f.delete();
};

// The event's picture, 400 px at most, in the folder the widget can read; null when any step fails.
async function savePhoto(e: TeamEvent, wanted: () => boolean): Promise<string | null> {
  const url = e.wide ?? e.poster;
  const to = photoFile();
  if (!url || !to) return null;
  const full = new File(Paths.cache, `door-poster-${e.id}`); // its own name, as another event's can be on its way too
  try {
    await File.downloadFileAsync(url, full, { idempotent: true });
    const small = await ImageManipulator.manipulate(full.uri).resize(e.wide ? { width: 400 } : { height: 400 }).renderAsync();
    const cut = new File((await small.saveAsync({ compress: 0.8, format: SaveFormat.JPEG })).uri);
    if (!wanted()) {
      cut.delete(); // signed out, or on another event, meanwhile
      return null;
    }
    if (to.exists) to.delete();
    await cut.move(to);
    if (!about) forgetPhoto(); // signed out during the move
    return to.uri;
  } catch (e) {
    warn('no picture', e);
    return null;
  } finally {
    quiet('picture not deleted', () => full.exists && full.delete());
  }
}

/**
 * This phone's count at a door, on the widget and the Live Activity. `read` gets the event, for its picture and when
 * check-in closes. Crew can't read it: no picture then, and the activity ends on the scanner's "Check-in closed".
 */
export async function showDoor(at: At, count: { in: number; booked: number }, read: () => Promise<Result<TeamEvent>>) {
  if (!made) return;
  const mine = ++turn;
  try {
    if (about?.eventId !== at.eventId) about = { eventId: at.eventId };
    const now = about;
    const asked = (now.event ??= read());
    const r = await asked;
    if (!r.ok && !isAnswer(r.status) && now.event === asked) now.event = undefined; // the next count asks again
    const e = r.ok ? r.data : null;
    if (mine !== turn) return;
    const closes = e?.endsAt ? Date.parse(e.endsAt) + CHECK_IN_CLOSES_AFTER : null;
    const is = doorIs(e, Date.now());
    if (is !== 'open') {
      // Closed with nothing shown since this launch: what's up may be this door, from before the app was closed.
      if (shown === at.eventId || (is === 'closed' && shown === null)) clearDoor();
      return;
    }
    shown = at.eventId;
    clearTimeout(closing);
    if (closes && closes - Date.now() < 2 ** 31) closing = setTimeout(clearDoor, closes - Date.now()); // longer overflows
    const draw = (photo: string | null) => {
      const door = doorNow(at, count, photo, Date.now());
      quiet('widget not updated', () => made.widget.updateSnapshot({ look, door }));
      quiet('Live Activity not shown', () => follow(at.eventId, { look, door }, closes));
    };
    draw(now.photo ?? null); // the count never waits for the picture
    if (now.photo || !e) return;
    const photo = await (now.saving ??= savePhoto(e, () => about === now));
    if (photo) now.photo = photo;
    else now.saving = undefined; // the next count tries again
    if (photo && mine === turn) draw(photo);
  } catch (e) {
    warn('door not shown', e);
  }
}

function follow(eventId: string, props: DoorProps, closes: number | null) {
  const activity = made?.activity;
  if (!activity) return;
  const stale = closes ? new Date(closes) : undefined;
  const on = activity.getInstances();
  if (live === eventId) return Promise.all(on.map((a) => a.update(props, stale)));
  live = eventId; // before the start: one that iOS refuses isn't asked for again at every scan
  for (const a of on) quiet('Live Activity not ended', () => a.end('immediate')); // another event's, or this one's from before the app was closed
  activity.start(props, props.door!.link, stale);
}

/** Back to the empty text, the activity gone and the picture deleted: at sign-out, a launch signed out, and when check-in closes. */
export function clearDoor() {
  if (!made) return;
  turn++;
  about = null;
  shown = null;
  live = null;
  clearTimeout(closing);
  quiet('widget not cleared', () => made.widget.updateSnapshot({ look }));
  quiet('Live Activity not ended', () => Promise.all((made.activity?.getInstances() ?? []).map((a) => a.end('immediate'))));
  quiet('picture not deleted', forgetPhoto);
}
