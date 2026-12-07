// The splash (hq-canvas Main.dc.html, Take 1): the lockup (scripts/splash.cjs) on Charcoal, the native splash's own
// picture at its own size, so taking over from it shows no seam. It holds while the first screen lays out under it,
// then fades to Home or Sign in. With Reduce Motion on it just goes. The O zoom is cut for now (hq-app-build-plan.md).
import { useAccessibility } from '@orbit/mobile/glass';
import { color } from '@orbit/mobile/theme';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Platform, StyleSheet, View } from 'react-native';

export const LOCKUP = require('../assets/splash/lockup.png'); // 300 by 120 points
// app.json's imageWidth: Android's splash keeps only a 192 circle in the middle, so the lockup is smaller there.
const WIDTH = Platform.OS === 'android' ? 180 : 300;
const SIZE = { width: WIDTH, height: (WIDTH * 120) / 300 };
const HOLD = 300;
const FADE = 300;

export function Splash() {
  const still = useAccessibility('reduceMotionChanged');
  const reduce = useRef(still); // read when the hold ends: the setting comes in a moment after the first render
  useEffect(() => {
    reduce.current = still;
  }, [still]);
  const [opacity] = useState(() => new Animated.Value(1));
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => {
      if (reduce.current) return setShown(false);
      Animated.timing(opacity, { toValue: 0, duration: FADE, useNativeDriver: true }).start(() => setShown(false));
    }, HOLD);
    return () => clearTimeout(t);
  }, [opacity]);
  if (!shown) return null;
  return (
    <Animated.View style={[styles.page, { opacity }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={LOCKUP} style={SIZE} />
    </Animated.View>
  );
}

// The splash, still, over everything while the app isn't in front (app/_layout.tsx): the app switcher's picture of it.
export function Cover() {
  return (
    <View style={styles.page} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={LOCKUP} style={SIZE} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, pointerEvents: 'none', alignItems: 'center', justifyContent: 'center', backgroundColor: color.ground },
});
