// The launch (APP53 S12, docs/design/app/start): the flat wordmark, unlit as the phone's own launch picture has it, lights
// a letter at a time. Once what's under it is ready its halves part, up and down, and it comes forward. After six seconds it
// says so and offers a way in. With less motion the letters are lit from the start and the whole of it fades.
import { palette } from '@orbit/tokens';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { keptWords } from '../keptRules';
import { Button } from '../look/Button';
import { EASE, time } from '../look/motion';
import { edge, gap } from '../look/sizes';
import { T } from '../look/T';
import { color } from '../theme';
import { useLessMotion, useMove } from '../useLayout';
import { type Letter, Letters, MARK } from './Mark';
import { lights, LIT_MS, markWidth, SLOW_MS, slowRise } from './motion';

const OR: readonly [Letter, ...Letter[]] = ['o', 'r'];
const BIT: readonly [Letter, ...Letter[]] = ['b', 'i', 't'];
const UNLIT = '#493f6f'; // the launch picture's

/** `ready`: what's under it can be shown. `keptAt`: when Home's copy on this phone came, if it has one. `opened` goes from 0
 * to 1 as it parts, for what's under it to come forward by. `onLeave`: it's about to part. `onDone`: it's gone. */
export function Splash({ ready, keptAt, opened, onLeave, onDone }: { ready: boolean; keptAt: () => Date | null; opened: Animated.Value; onLeave: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const still = useLessMotion();
  const move = useMove();
  const mark = markWidth(width, Platform.OS);
  const tall = mark.drawn / MARK;

  const [light] = useState(() => new Animated.Value(0));
  const [grown] = useState(() => new Animated.Value(0));
  const [risen] = useState(() => new Animated.Value(0));
  const [lit, setLit] = useState(false);
  const [slow, setSlow] = useState<{ kept: Date | null } | null>(null);
  const [going, setGoing] = useState(false); // they tapped Go in

  useEffect(() => {
    if (still) {
      light.setValue(1);
      const t = setTimeout(() => setLit(true), 0);
      return () => clearTimeout(t);
    }
    // The letters' own steps are in `lights`, so the clock under them runs evenly.
    const on = Animated.timing(light, { toValue: 1, duration: LIT_MS, easing: Easing.linear, useNativeDriver: true });
    const grow = Animated.timing(grown, { toValue: 1, duration: LIT_MS, easing: Easing.bezier(...EASE), useNativeDriver: true });
    grow.start();
    on.start(() => setLit(true));
    return () => {
      on.stop();
      grow.stop();
    };
  }, [grown, light, still]);

  const parting = lit && (ready || going);
  const live = useRef({ keptAt, onLeave, onDone });
  useEffect(() => {
    live.current = { keptAt, onLeave, onDone };
  });
  useEffect(() => {
    if (!parting) return;
    live.current.onLeave();
    const part = Animated.timing(opened, { toValue: 1, duration: time.open, easing: Easing.bezier(...EASE), useNativeDriver: true });
    part.start();
    // By the clock and not by the animation's own word, which can be lost: nothing may leave this up.
    const t = setTimeout(() => live.current.onDone(), time.open + 40);
    return () => clearTimeout(t);
  }, [opened, parting]);

  useEffect(() => {
    if (parting) return;
    const t = setTimeout(() => {
      setSlow({ kept: live.current.keptAt() });
      move(risen, 1, time.move);
      AccessibilityInfo.announceForAccessibility(SLOW);
    }, SLOW_MS);
    return () => clearTimeout(t);
  }, [move, parting, risen]);

  const away = (height + tall) / 2 + 24;
  const half = (to: number) => ({ transform: [{ translateY: opened.interpolate({ inputRange: [0, 1], outputRange: [0, still ? 0 : to] }) }] });
  const gone = opened.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const halfOf = (letters: typeof OR, from: number, to: number) => (
    <Animated.View style={[StyleSheet.absoluteFill, half(to)]}>
      <Letters of={letters} width={mark.drawn} color={UNLIT} />
      {letters.map((l, i) => (
        <Animated.View key={l} style={[StyleSheet.absoluteFill, { opacity: light.interpolate({ inputRange: [...lights(from + i)], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
          <Letters of={[l]} width={mark.drawn} color={palette.pearl} />
        </Animated.View>
      ))}
    </Animated.View>
  );
  return (
    <Animated.View style={[styles.root, still && { opacity: gone }]} accessibilityViewIsModal pointerEvents={parting ? 'none' : 'auto'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dark, !still && { opacity: gone }]} />
      <Animated.View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Orbit"
        style={[
          { width: mark.drawn, height: tall },
          {
            transform: [
              { translateY: risen.interpolate({ inputRange: [0, 1], outputRange: [0, -slowRise(height)] }) },
              // The phone's own picture is smaller on Android and on a tablet, so it grows from that as it lights.
              { scale: grown.interpolate({ inputRange: [0, 1], outputRange: [mark.native / mark.drawn, 1] }) },
            ],
          },
        ]}>
        {halfOf(OR, 0, -away)}
        {halfOf(BIT, OR.length, away)}
      </Animated.View>
      {slow && (
        <Animated.View style={[styles.says, { bottom: insets.bottom + gap.row, opacity: still ? 1 : gone }]}>
          <T size="title" line={1.06} accessibilityRole="header" style={styles.centred}>
            {SLOW}
          </T>
          <T quiet line={1.45} textBreakStrategy="balanced" style={[styles.centred, styles.line]}>
            {slow.kept ? `It keeps trying. You can go in with what your phone kept ${keptWords(slow.kept)}.` : 'It keeps trying. You can go in and wait there.'}
          </T>
          <View style={styles.act}>
            <Button label="Go in" main onPress={() => setGoing(true)} />
          </View>
        </Animated.View>
      )}
    </Animated.View>
  );
}

const SLOW = 'Orbit is slow to answer';

const styles = StyleSheet.create({
  // Above everything until it takes itself off.
  root: { ...StyleSheet.absoluteFill, zIndex: 2000, elevation: 2000, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  dark: { backgroundColor: color.ground },
  says: { position: 'absolute', alignSelf: 'center', width: '100%', maxWidth: 480, paddingHorizontal: edge.phone },
  centred: { textAlign: 'center' },
  line: { marginTop: gap.row },
  act: { marginTop: gap.wide, alignItems: 'center' },
});
