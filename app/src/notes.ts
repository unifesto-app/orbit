// The app's one note (APP55 S24): "Removed from saved", Undo. showNote puts one up from anywhere, and it goes by itself; with a
// screen reader on (or, on Android, any accessibility service, which covers Switch Access) it stays until it's closed, so
// nobody loses Undo to a timer (noteKeeper.ts). Who draws it: the tab bar on its own pages (look/TabBar.tsx), NoteHost
// everywhere else (note.tsx).
// ponytail: iOS Switch Control isn't exposed to React Native, so it gets the timer; a native check needs a rebuild.
import { router, useIsFocused } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { noteKeeper } from './noteKeeper';
import type { Said } from './said';

export type { Note, Shown } from './noteKeeper';

const keeper = noteKeeper((words) => AccessibilityInfo.announceForAccessibility(words));
export const { show: showNote, hide: hideNote, tapped: noteTapped, now: noteNow, subscribe: onNote } = keeper;
export const useNote = () => useSyncExternalStore(onNote, noteNow);

/** A note for something done, from the rules that know what it was. */
export const sayIt = ({ text, small, refunds }: Said) =>
  showNote({ text, small, ...(refunds && { action: { label: 'See the refund', run: () => router.push('/account/refunds') } }) });

// Where it goes, which changes with the page and not with the note.
let where = { stays: false, inTabs: false, under: 0 };
const listeners = new Set<() => void>();
const put = (next: Partial<typeof where>) => {
  where = { ...where, ...next };
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Whether it stays till it's closed, and so has to have a Close. */
export const useNoteStays = () => useSyncExternalStore(subscribe, () => where.stays);
/** Keeps that current. Used once, by NoteHost. */
export function useWatchAssisted() {
  useEffect(() => {
    const android = Platform.OS === 'android';
    const set = (on: boolean) => {
      keeper.stay(on);
      put({ stays: on });
    };
    void (android ? AccessibilityInfo.isAccessibilityServiceEnabled() : AccessibilityInfo.isScreenReaderEnabled()).then(set);
    const sub = AccessibilityInfo.addEventListener(android ? 'accessibilityServiceChanged' : 'screenReaderChanged', set);
    return () => sub.remove();
  }, []);
}

/** The tab bar says when it's the one in view, and draws the note itself then. */
export function useNoteInTabs(on: boolean) {
  useEffect(() => {
    put({ inTabs: on });
    return () => put({ inTabs: false });
  }, [on]);
}
export const useIsNoteInTabs = () => useSyncExternalStore(subscribe, () => where.inTabs);

/** How far up the screen an old page's own bar comes: a note stands over it, till the page is redrawn. */
export function useNoteOver(height: number) {
  const inView = useIsFocused();
  useEffect(() => {
    if (!inView || !height) return;
    put({ under: height });
    return () => put({ under: 0 });
  }, [height, inView]);
}
export const useNoteUnder = () => useSyncExternalStore(subscribe, () => where.under);
