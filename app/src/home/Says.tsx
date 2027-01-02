// What Home says when there's no stack to show, or something to know about the one there is (APP54 S16): a line over it, a
// pass with no colour that says what's wrong and has the way on, and the shapes of a pass while the first answer's awaited.
import { alpha, palette } from '@orbit/tokens';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Button } from '../look/Button';
import { PassSheet } from '../look/Pass';
import { corner, gap, tone } from '../look/sizes';
import { T } from '../look/T';
import { useLessMotion } from '../useLayout';
import { behind } from './passes';

/** How much further down the stack starts for the line over it. */
export const LINE = 36;

/** One line over the stack. */
export function SaysLine({ text, left, right }: { text: string; left: number; right: number }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.line, { marginLeft: left, marginRight: right }]}>
      <T numberOfLines={2}>{text}</T>
    </View>
  );
}

/** A pass that only says something. */
export function SaysPass({ title, line, act, width }: { title: string; line: string; act: { label: string; onPress: () => void }; width: number }) {
  return (
    <PassSheet on="over" width={width}>
      <View style={styles.says}>
        <View accessibilityRole="alert" accessibilityLiveRegion="polite">
          <T size="title" line={1.04} ink={tone.over.text} accessibilityRole="header">
            {title}
          </T>
          <T ink={tone.over.soft} textBreakStrategy="balanced" style={styles.why}>
            {line}
          </T>
        </View>
        <Button {...act} main on="over" style={styles.act} />
      </View>
    </PassSheet>
  );
}

// Each shape stands in the room its words will have: how tall that is, how wide and tall the shape, and what's over it.
const SHAPES = [
  { room: 35, width: 250, height: 24, top: 0 },
  { room: 29, width: 160, height: 18, top: 8 },
  { room: 23, width: 270, height: 12, top: 4 },
  { room: 21, width: 140, height: 12, top: 4 },
] as const;
const BREATH = 900; // one way; with less motion the shapes are still

/** A stack on its way, as big as the one that's coming. */
export function LoadingPass({ width, height }: { width: number; height: number }) {
  const still = useLessMotion();
  const [seen] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) return seen.setValue(1);
    const to = (toValue: number) => Animated.timing(seen, { toValue, duration: BREATH, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([to(0.55), to(1)]));
    loop.start();
    return () => loop.stop();
  }, [seen, still]);
  return (
    <View accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }} style={{ paddingTop: 20 }}>
      {[2, 1].map((d) => {
        const b = behind(d, width);
        return <View key={d} style={[styles.back, { top: 20 + b.up, left: (width * (1 - b.scale)) / 2, width: width * b.scale }]} />;
      })}
      <PassSheet on="over" width={width} height={height}>
        <Animated.View style={[styles.shapes, { opacity: seen }]}>
          <View style={styles.photo} />
          <View style={styles.words}>
            {SHAPES.map((s, i) => (
              <View key={i} style={{ height: s.room, marginTop: s.top, justifyContent: 'center' }}>
                <View style={[styles.shape, { width: s.width, height: s.height }]} />
              </View>
            ))}
            <View style={styles.acts}>
              <View style={[styles.pill, { width: 108 }]} />
              <View style={[styles.pill, { width: 70 }]} />
            </View>
          </View>
        </Animated.View>
      </PassSheet>
    </View>
  );
}

const FAINT = alpha(palette.pearl, 0.1);

const styles = StyleSheet.create({
  line: { minHeight: LINE },
  says: { paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.wide, gap: gap.block },
  why: { marginTop: gap.small, maxWidth: 480 },
  act: { alignSelf: 'flex-start' },
  back: { position: 'absolute', height: 80, borderRadius: corner.pass, borderCurve: 'continuous', backgroundColor: tone.over.fill, boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.3)' },
  shapes: { flex: 1 },
  photo: { flex: 1, backgroundImage: `linear-gradient(180deg, ${FAINT} 40%, ${alpha(palette.pearl, 0)})` },
  words: { paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.wide },
  shape: { borderRadius: corner.photo, backgroundColor: FAINT },
  acts: { flexDirection: 'row', gap: gap.small, marginTop: gap.block },
  pill: { height: 44, borderRadius: 22, backgroundColor: FAINT },
});
