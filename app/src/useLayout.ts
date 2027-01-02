import { useCallback } from 'react';
import { Animated, Easing, useWindowDimensions } from 'react-native';

import { useAccessibility } from './glass';
import { EASE, lasts } from './look/motion';
import { layoutOf } from './window';

/** The window's layout, page margin and content width right now (src/window.ts), following a rotate or a resize. */
export function useLayout() {
  const { width } = useWindowDimensions();
  return { width, ...layoutOf(width) };
}

// From the iPhone's largest ordinary text size and Android's "Largest" up, things stack rather than squeeze.
const LARGE = 1.3;
/** Whether the phone's text is large. */
export const useLargeText = () => useWindowDimensions().fontScale >= LARGE;

/** Whether less motion is asked for, on the phone or in Orbit's own Appearance. */
export const useLessMotion = () => useAccessibility('reduceMotionChanged');

/** Moves `value` to `to` in one of the drawn times (look/motion.ts), or puts it there at once with less motion. Opacity and
 * transforms only, which the phone moves by itself. */
export function useMove() {
  const still = useLessMotion();
  return useCallback(
    (value: Animated.Value, to: number, ms: number, done?: () => void) =>
      Animated.timing(value, { toValue: to, duration: lasts(ms, still), easing: Easing.bezier(...EASE), useNativeDriver: true }).start(({ finished }) => finished && done?.()),
    [still],
  );
}
