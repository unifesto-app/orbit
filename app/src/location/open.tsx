// Opening Location (APP55): whoever does says what it grows from, and it goes back into that (src/look/Grow.tsx).
import { router } from 'expo-router';
import { type ComponentRef, type ReactNode, useRef } from 'react';
import { View } from 'react-native';

import type { Place } from '../home/layout';
import type { From, Seed } from '../look/Grow';
import { useLessMotion } from '../useLayout';

/** What it grows from. `face` draws it with a place in it, as it looks once one is picked; a row in a list has none. */
type Opener = From & { face?: (place: Place | null) => Seed };
let opener: Opener | null = null;

/** What the panel that's opening grows from: nothing when a link opened it, or what did has gone. */
export const openedFrom = () => (opener?.at.current ? opener : null);
/** Once it has been, or a link would grow from a button that isn't in view. */
export const forgetOpener = () => {
  opener = null;
};
/** In place of a sheet that's over the page, with nothing to grow from. */
export function locationInstead() {
  forgetOpener();
  router.replace('/location');
}

/** Give `at` to what's tapped, and `open` to its tap. `lift`: how far over its top the panel stands. */
export function useOpenLocation(lift: number, face?: Opener['face']) {
  const at = useRef<ComponentRef<typeof View>>(null);
  const still = useLessMotion();
  const open = () => {
    opener = { at, lift, still, face };
    router.navigate('/location'); // once, however often it's tapped
  };
  return { at, open };
}

const OVER_ROW = 20;
/** A row in a list that opens it: `children` draws the row, given what its tap does. */
export function LocationRow({ children }: { children: (open: () => void) => ReactNode }) {
  const { at, open } = useOpenLocation(OVER_ROW);
  return (
    <View ref={at} collapsable={false}>
      {children(open)}
    </View>
  );
}
