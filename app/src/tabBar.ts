// The tab bar's numbers and its orb's words (APP53 S13), pure so tabBar.test.ts runs them on Node; src/look/TabBar.tsx draws
// it. It folds to one disc while a tab's page scrolls down and opens out when it scrolls up: a tab's screen passes its scroll
// on with useTabBarScroll. Orbit's own since 2 Jan 2027: HQ keeps the one they shared (mobile/src/tabs.tsx).
import { type ComponentRef, createContext, useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

export const TabBarScroll = createContext<(y: number) => void>(() => {});
/** Whether the bar is folded right now: Home's city line folds with it. */
export const TabBarSmall = createContext(false);
export const useTabBarSmall = () => useContext(TabBarSmall);

export const BAR = 52; // the bar's height, and the orb's across
export const SIDE = 20; // from the screen's sides
export const GAP = 8; // between the bar and the orb
const MOST = 302; // the two tabs are never wider
/** The tabs with their words folded away: two icons, with the orb's line beside them. */
export const PAIR = 100;
/** The tabs on a tablet's left edge, the orb 16 under them; both are centred down the screen. */
export const RAIL = 88;
export const RAIL_TABS = 164;
export const RAIL_ORB = 64;
const RAIL_GAP = 16;

/** The old screens' name for a window's width (src/window.ts). */
export type Layout = 'phone' | 'portrait' | 'landscape';

/** Where the bar starts, as far in as the orb ends: 20 on a phone, and centred on an open Duo, where it stops growing. */
export const barSide = (width: number) => (width < 500 ? SIDE : Math.round((width - MOST - GAP - BAR) / 2));

/** How many letters the orb's line may have to take two lines at most, in what's left between the tabs and the orb. */
export const lineRoom = (width: number, fontScale: number) => Math.floor((2 * (width - 2 * barSide(width) - PAIR - BAR - 2 * GAP - 24)) / (8 * fontScale));

/** How far up the bar sits: on iOS low over the home indicator, as the system's bar does; on Android above its own. */
export const barBottom = (insetBottom: number, ios: boolean) => (ios ? Math.max(insetBottom - 12, 12) : insetBottom + 12);

/** The orb's centre on a `width` by `height` screen, which the chat's colours spread from. `aside`: a ticket stands beside it. */
export function orbCentre(width: number, height: number, insetBottom: number, ios: boolean, layout: Layout = 'phone', aside = false) {
  if (layout !== 'phone') return { x: SIDE + RAIL / 2, y: height / 2 + (RAIL_TABS + RAIL_GAP) / 2 };
  return { x: width - barSide(width) - (aside ? BESIDE + GAP : 0) - BAR / 2, y: height - barBottom(insetBottom, ios) - BAR / 2 };
}

/** After a scroll step of `dy` points ending at `y`: true to fold, false to open out, null to stay as it is. */
export function barAfterScroll(y: number, dy: number): boolean | null {
  if (y <= 40 || dy < -4) return false; // near the top, or any scroll up
  return dy > 4 ? true : null;
}

export function useTabBarScroll() {
  const onY = useContext(TabBarScroll);
  return (e: NativeSyntheticEvent<NativeScrollEvent>) => onY(e.nativeEvent.contentOffset.y);
}

// What a tab does when it's tapped while it's the open one: back up to its page's top.
const tops = new Map<string, () => void>();
export function onTabAgain(tab: string, up: () => void) {
  tops.set(tab, up);
  return () => void (tops.get(tab) === up && tops.delete(tab));
}
export const tabAgain = (tab: string) => tops.get(tab)?.();
/** A tab's page, for its ScrollView's ref: a tap on its own tab takes it to its top. */
export function useTabTop(tab: string) {
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => onTabAgain(tab, () => page.current?.scrollTo({ y: 0 })), [tab]);
  return page;
}

/** The ticket in the bar, on Home: between its disc and the orb once the page is scrolled, or `beside` the orb all the time
 * where the screen's too short for a pocket (an iPhone Duo shut). `open`: its deck is over the page. */
export type BarTicket = { pearl: boolean; big: string; small: string; says: string; onPress: () => void; beside: boolean; open: boolean };
let ticket: BarTicket | null = null;
const watching = new Set<() => void>();
export function setBarTicket(next: BarTicket | null) {
  ticket = next;
  watching.forEach((l) => l());
}
export const barTicket = () => ticket;
const watch = (l: () => void) => {
  watching.add(l);
  return () => void watching.delete(l);
};
export const useBarTicket = () => useSyncExternalStore(watch, barTicket);
/** How wide it is beside the orb. */
export const BESIDE = 148;

// The orb's line, asking people to ask Orbit (docs/design/app/inbox/inbox-bar.html). It fits the tab, the hour and the day;
// `roll` (0 to 1) picks among them, so it differs from one showing to the next. None longer than `most` letters: null when
// large text on a small phone leaves room for none of them.
const LINES: Record<string, string[]> = {
  index: ['Tell me your mood, I’ll find a plan.', 'Bored? Ask me what’s on.', 'Not sure what to do? Ask me.'],
  search: ['Can’t find it? Just ask me.', 'Describe it, I’ll look for you.', 'Comedy, runs, jams? Just ask.'],
};
export function orbNudge(tab: string, at: Date, roll: number, most = Infinity): string | null {
  const hour = at.getHours();
  const day = at.getDay(); // 0 is Sunday
  const all = [...(LINES[tab] ?? LINES.index!)];
  if (hour >= 5 && hour < 12) all.push('Morning! What’s the plan?');
  else if (hour >= 17 && hour < 21) all.push('Free tonight? Ask me what’s on.');
  else if (hour >= 21 || hour < 5) all.push('Still up? Ask me what’s on late.');
  if (day === 5 || day === 6 || day === 0) all.push('Weekend plans? I can help.');
  const lines = all.filter((l) => l.length <= most);
  return lines[Math.min(lines.length - 1, Math.floor(Math.max(0, roll) * lines.length))] ?? null;
}
