// Orbit HQ outside the app (boards orbit-widgets, 30 Dec 2026): Your work, Needs you and Orbit today. They're drawn only
// from what the app reads when a person opens it (`widgetsSee`; a dashboard read writes an audit row, so none is made for a
// widget). Signing out, a launch that starts signed out and staff access that ended clear them all: session.ts says who's
// signed in (`sessionIs`). A build from before the native modules has none of it, and nothing here throws into the app.
import { font } from '@orbit/mobile/theme';
import { Platform } from 'react-native';

import { board } from '../tickets';
import { type Card, type Known, lockAt, type LockCard, needsAt, ticketsOf, timeline, todayAt, workAt } from '../widgetPlan';
import type { Look } from './look';

// What failed, and the native error's code: never its message, which can carry a path or a URL.
export const warn = (what: string, e?: unknown) => {
  const code = (e as { code?: unknown } | null | undefined)?.code;
  console.warn(`Widgets: ${what}${typeof code === 'string' && /^[A-Z_]+$/.test(code) ? ` (${code})` : ''}`);
};
const quiet = <T>(what: string, f: () => T): T | undefined => {
  try {
    return f();
  } catch (e) {
    warn(what, e);
    return undefined;
  }
};

const made = quiet('not in this build', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- optional: a static import throws on a build without them */
  const it: typeof import('./made') = require('./made');
  const { look }: { look: Look } = require('./look');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return { ...it, look: { ...look, face: font.num } };
});
/** Whether this build has widgets, so whether Home reads what only they show (host.tsx). */
export const hasWidgets = !!made;

export type Who = { id: string; staff: Known['staff'] } | null;
let who: Who | undefined; // undefined until the launch has read its session
let known: Omit<Known, 'staff'> = {};

const drawn = new Map<string, string>(); // each as last drawn this launch, so the same again costs nothing
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)); // no undefined, which iOS can't store
type Props<C> = { look: Look; card?: C };
type Widget<C> = { updateSnapshot(p: Props<C>): void; updateTimeline(e: { date: Date; props: Props<C> }[]): void };

/** `blank`: what hasn't been read goes back to the first look; else it stays as it was, with its own "Checked". */
function put<C extends Card | LockCard>(name: string, widgets: readonly Widget<C>[], card: (k: Known, now: number, fixed?: boolean) => C | null, blank: boolean) {
  if (!made) return;
  const { look } = made;
  const now = Date.now();
  const k = { staff: who?.staff ?? null, ...known };
  try {
    const one = Platform.OS === 'android' ? card(k, now, true) : null;
    const entries = Platform.OS === 'android' ? (one ? [{ date: new Date(now), card: one }] : []) : timeline(card, k, now);
    if (!entries.length && !blank) return;
    const text = JSON.stringify(entries.map((e, i) => (i ? e : e.card))); // the first is dated now, which is always new
    if (drawn.get(name) === text) return;
    drawn.set(name, text);
    for (const w of widgets) {
      if (!entries.length) w.updateSnapshot({ look });
      else if (Platform.OS === 'android') w.updateSnapshot(plain({ look, card: entries[0]!.card }));
      else w.updateTimeline(entries.map((e) => ({ date: e.date, props: plain({ look, card: e.card }) })));
    }
  } catch (e) {
    drawn.delete(name); // the next draw tries again
    warn(`${name} not updated`, e);
  }
}
function draw(blank: boolean) {
  if (!made) return;
  put('Your work', [made.work], workAt, blank);
  put('Needs you', made.needs, needsAt, blank);
  put('Lock screen', [made.lock], lockAt, blank);
  put('Orbit today', [made.today], todayAt, blank);
}

/** Who's signed in, at launch and at every change (session.ts). Never throws. */
export function sessionIs(next: Who) {
  const first = who === undefined;
  if (!first && JSON.stringify(who) === JSON.stringify(next)) return;
  if (next?.id !== who?.id || !next?.staff) known = {};
  if (!next) drawn.clear(); // cleared for certain, whatever was drawn before
  who = next;
  // At launch what's up stays until this launch has read more; after that, another account or another role's doesn't.
  draw(!first);
}

/** Something the app has just read for the person signed in. */
export function widgetsSee(read: Omit<Known, 'staff'>) {
  if (!who) return;
  known = { ...known, ...read };
  draw(false);
}
/** One of their papers was signed here. */
export function paperSigned() {
  if (known.papers) widgetsSee({ papers: { ...known.papers, toSign: Math.max(known.papers.toSign - 1, 0) } });
}
board.listen(() => {
  const b = board.get();
  if (b && who) widgetsSee({ tickets: ticketsOf(b, who.id, board.readAt()) });
});
