// The home and lock screen widgets and the long-press menu of both host apps: Event Partner's Events and Door, Play
// Partner's Today. The screens hand over what they've just read (launch/widgets.ts, station/widgets.ts); nothing here
// asks the API or runs in the background. What's shown is worked out by launch/ and station/widgetPlan.ts.
// - What the app last knew is kept in one small file, so a launch that only opens the scanner doesn't blank the rest.
// - iPhone gets a timeline: the same facts at the times their words change, and 15 minutes on, how old they are. Android
//   has one picture until the app is next open, so it always says when.
// - Signed out, a launch that starts signed out, and a seat that ended take it all away: widgets, menu, Edit Widget's
//   list, the file and the Live Activity. A build from before the modules has none of it, and nothing here ever throws.
import type { Me } from '@orbit/contract';
import { font } from '@orbit/mobile/theme';
import { alpha, palette } from '@orbit/tokens';
import { Directory, File, Paths } from 'expo-file-system';
import * as QuickActions from 'expo-quick-actions';
import { Platform } from 'react-native';

import { doorActivity } from './launch/doorActivity';
import * as launch from './launch/widgetPlan';
import { movesOff } from './livePlan';
import { dueActivity } from './station/dueActivity';
import * as station from './station/widgetPlan';
import { seats } from './station/seats';
import { isStation, thisApp } from './variant';
import { type Look, loading, type MenuItem, type Shown, type WidgetProps } from './widgetCard';
import { quiet, warn } from './widgetWarn';

const android = Platform.OS === 'android';
const look: Look = isStation
  ? {
      ground: palette.indigo, ink: palette.stone, dim: alpha(palette.stone, 0.8), fill: palette.lilac, track: alpha(palette.stone, 0.18), button: alpha(palette.charcoal, 0.62), label: palette.stone,
      walkin: palette.iris, free: alpha(palette.stone, 0.1), blocked: alpha(palette.stone, 0.26), face: font.num,
    }
  : {
      ground: palette.iris, ink: palette.charcoal, dim: alpha(palette.charcoal, 0.88), fill: palette.charcoal, track: alpha(palette.charcoal, 0.2), button: alpha(palette.charcoal, 0.84), label: palette.stone,
      walkin: alpha(palette.charcoal, 0.42), free: '', blocked: '', face: font.num,
    };

// The names app.config.ts gives them, which of the plans each draws, and on Android the size, one widget each.
type Names = [name: string, plan: 'Events' | 'Door' | 'Today', size?: WidgetProps['size']][];
const NAMES: Names = isStation
  ? android ? [['Today', 'Today', 'small'], ['TodayWide', 'Today', 'medium'], ['TodayShort', 'Today', 'short']] : [['Today', 'Today']]
  : android ? [['Events', 'Events', 'small'], ['EventsWide', 'Events', 'medium'], ['Door', 'Door', 'small'], ['DoorWide', 'Door', 'medium'], ['DoorShort', 'Door', 'short']] : [['Events', 'Events'], ['Door', 'Door']];

/** Edit Widget's first choice and its default, in app.config.ts too: the host or venue the app is on. */
const AS_APP = { name: 'As in the app', value: 'App' };

function load() {
  try {
    /* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without them */
    const W: typeof import('expo-widgets') = require('expo-widgets');
    const { cardWidget }: typeof import('./widgetLayout') = require('./widgetLayout');
    /* eslint-enable @typescript-eslint/no-require-imports */
    if (!android && !W.widgetsDirectory) warn('no shared folder, is the App Group set up?');
    const none = loading(thisApp.label, `${thisApp.scheme}://`);
    // Made at each launch, which is when the phone gets the layout and what shows before anything is read.
    const made = NAMES.map(([name, plan, size]) => ({ plan, size, widget: W.createWidget<WidgetProps, { host?: string }>(name, cardWidget, { look, hosts: {}, picked: '', none, ...(size && { size }) }) }));
    // The trial build kept the event's picture here; nothing draws it now.
    if (W.widgetsDirectory) quiet('old picture not deleted', () => dropFile(new File(new Directory(W.widgetsDirectory!), 'door.jpg')));
    return made;
  } catch (e) {
    warn('not in this build', e);
    return null;
  }
}
const dropFile = (f: File) => f.exists && f.delete();
const made = load();

// ---------- what the app last knew ----------
type Kept = launch.Kept | station.Kept;
let who: { me: Me; picked: string | null } | null = null;
let kept: Kept = { hosts: {} };
let era = 0; // moved by clearing, so a slow answer never brings back the last account's
export const widgetEra = () => era;

const store = () => new File(Paths.cache, 'widgets.json');
function read(owner: string): Kept {
  try {
    const f = store();
    const was = f.exists ? (JSON.parse(f.textSync()) as { owner?: string; app?: string; kept?: Kept }) : null;
    return was?.owner === owner && was.kept?.hosts ? was.kept : { hosts: {} };
  } catch (e) {
    warn('nothing kept', e);
    return { hosts: {} };
  }
}

/** Something newer: `f` puts it in what's kept, and the widgets and menu follow. */
export function seen<K extends Kept>(f: (k: K) => K) {
  if (!who) return;
  try {
    const next = f(kept as K);
    if (next === kept) return; // nothing newer
    kept = next;
  } catch (e) {
    return warn('not worked out', e);
  }
  soon();
}

/** Who's signed in, and the picked host or venue: at launch, sign-in, each read of the account and each pick. */
export function widgetsFor(me: Me | null, picked: string | null) {
  if (!me) return clear();
  const first = who?.me.id !== me.id;
  if (first) {
    if (who) clear();
    kept = read(me.id);
  } else if (movesOff(about(kept), on(who!), on({ me, picked }))) activity.end();
  who = { me, picked };
  seen((k) => {
    const left = isStation ? station.prune(k as station.Kept, who!) : launch.prune(k as launch.Kept, who!);
    if (about(k) && !about(left)) activity.end(true); // the seat it was for ended
    return left;
  });
  // What's still up from before the app was closed: followed again if it's the one we know of, else ended.
  if (first) quiet('Live Activity not taken over', () => activity.takeOver(isStation ? station.dueUp(kept as station.Kept, Date.now()) : launch.doorUp(kept as launch.Kept, Date.now())));
}
/** What the Live Activity is for: a door, or the next booking due. */
const about = (k: Kept) => ('door' in k ? k.door : 'due' in k ? k.due : undefined);
export const activity = isStation ? dueActivity : doorActivity;
/** The host or venue the app is on. */
const on = isStation ? station.on : launch.on;

function clear() {
  era++;
  who = null;
  kept = { hosts: {} };
  clearTimeout(timer);
  quiet('file not deleted', () => dropFile(store()));
  activity.forget();
  draw();
}

// ---------- drawing ----------
let timer: ReturnType<typeof setTimeout> | undefined;
/** A screen's reads land one after another: drawn once they have. */
function soon() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    quiet('not kept', () => who && store().writeSync(JSON.stringify({ owner: who.me.id, kept })));
    draw();
  }, 300);
}

let menuUp = ''; // as last set, so it's only set when it changes
let listUp = '';
function draw() {
  const t = Date.now();
  quiet('widgets not updated', () => {
    if (!made) return;
    const times = android ? [t] : isStation ? station.stationMoments(kept as station.Kept, t) : launch.launchMoments(kept as launch.Kept, t);
    const plans = times.map((at): Partial<Record<Names[number][1], Shown>> => (isStation ? station.stationPlan(kept as station.Kept, who, at, android) : launch.launchPlan(kept as launch.Kept, who, at, android)));
    for (const { plan, size, widget } of made) {
      // Through JSON: iOS can't store an undefined or a null.
      const props = plans.map((p) => JSON.parse(JSON.stringify({ look, size, ...p[plan]! })) as WidgetProps);
      quiet(`${plan} not updated`, () => (android ? widget.updateSnapshot(props[0]!) : widget.updateTimeline(props.map((x, i) => ({ date: new Date(times[i]!), props: x })))));
    }
  });
  quiet('Edit Widget’s list not updated', () => {
    if (android || !made) return;
    const mine = !who ? [] : isStation ? seats(who.me).map((s) => ({ name: s.name, value: s.hostId })) : launch.places(who).map((p) => ({ name: p.name, value: p.id }));
    const list = JSON.stringify(mine);
    if (list === listUp) return;
    for (const { widget } of made) widget.setConfigurationParameterEnum('host', [AS_APP, ...mine]);
    listUp = list;
  });
  quiet('menu not updated', () => {
    const items = isStation ? station.stationMenu(kept as station.Kept, who, t) : launch.launchMenu(kept as launch.Kept, who, t);
    const menu = JSON.stringify(items);
    if (menu === menuUp) return;
    menuUp = menu;
    return QuickActions.setItems(items.map(menuItem));
  });
}

// iPhone's own symbols; Android's are drawn from assets/menu (app.config.ts).
const SYMBOLS: Record<MenuItem['icon'], string> = {
  scan: 'qrcode.viewfinder', find: 'person.fill.viewfinder', plus: 'plus', inbox: 'tray', money: 'banknote', day: 'calendar', chat: 'bubble.left', walkin: 'person.badge.plus', block: 'nosign',
};
const menuItem = ({ id, title, subtitle, icon, link }: MenuItem): QuickActions.Action => ({ id, title, ...(subtitle && { subtitle }), icon: android ? `menu_${icon}` : `symbol:${SYMBOLS[icon]}`, params: { link } });
