// The booking screens' controls (src/app/book/[slug].tsx, src/app/slot/[venue].tsx): a glass chip, its pick marked with
// an accent dot as every chip's is (never accent text) and the lighter pill (owner, 24 Dec 2026), and a − and + stepper for how many. Buttons are glass, never
// squared: chips are pills and the stepper's buttons circles.
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { DARK_TINT, Glass, useAccessibility } from './glass';
import { color, figures, font, space, stoneAt } from './theme';

// `num`: the label is a date or a time (a day, a start), so it's set in figures. `tail` follows it after a dot, in
// figures with `tailNum` (a station's price), else in the chip's face ("Full"). `radio`: one of a question's choices, which
// can be a line or two long (src/questionFields.tsx); `hint` is then the question, for a screen reader that lands on the choice.
export function Chip({ label, tail, picked = false, disabled = false, num = false, tailNum = false, radio = false, hint, onPress }: { label: string; tail?: string; picked?: boolean; disabled?: boolean; num?: boolean; tailNum?: boolean; radio?: boolean; hint?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={space.small / 2}
      accessibilityRole={radio ? 'radio' : 'button'}
      accessibilityLabel={tail ? `${label} · ${tail}` : label}
      accessibilityHint={hint}
      accessibilityState={radio ? { checked: picked, disabled } : { selected: picked, disabled }}
      style={[radio && styles.most, disabled && styles.off]}>
      <Glass style={[styles.chip, radio && styles.radio]} tint={picked ? undefined : DARK_TINT}>
        {picked && <View style={styles.dot} />}
        <Text style={[styles.chipText, radio && styles.shrink, num && styles.num]}>
          {label}
          {!!tail && <>{' · '}<Text style={tailNum ? styles.num : styles.chipText}>{tail}</Text></>}
        </Text>
      </Glass>
    </Pressable>
  );
}

// `label` names what's counted, for screen readers ("Solo tickets", "Hours"). To VoiceOver and TalkBack it's one
// adjustable control: swipe up or down to change it (the − and + inside are for touch).
export function Stepper({ value, min = 0, max, label, onChange }: { value: number; min?: number; max: number; label: string; onChange: (n: number) => void }) {
  return (
    <View
      style={styles.stepper}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && value < max) onChange(value + 1);
        if (e.nativeEvent.actionName === 'decrement' && value > min) onChange(value - 1);
      }}>
      <Pressable onPress={() => onChange(value - 1)} disabled={value <= min} accessibilityRole="button" accessibilityLabel={`Fewer ${label.toLowerCase()}`} hitSlop={6}>
        <Glass tint={DARK_TINT} style={[styles.round, value <= min && styles.off]}>
          <Text style={styles.sign}>−</Text>
        </Glass>
      </Pressable>
      <Text style={styles.value}>{value}</Text>
      <Pressable onPress={() => onChange(value + 1)} disabled={value >= max} accessibilityRole="button" accessibilityLabel={`More ${label.toLowerCase()}`} hitSlop={6}>
        <Glass tint={DARK_TINT} style={[styles.round, value >= max && styles.off]}>
          <Text style={styles.sign}>+</Text>
        </Glass>
      </Pressable>
    </View>
  );
}

// The booking sheet's steps as one capsule on the tab bar's dark glass, the lighter pill sliding to the one you're on
// (owner, 19 Nov 2026: the Tickets sheet's Take 4, like Search's When capsule). Tap an earlier step to go back; a step
// you can't reach yet is grey. Without motion (Reduce Motion), the pill moves at once.
const STEPS_PAD = 4;
export function Steps<K extends string>({ steps, at, onPick }: { steps: readonly { key: K; label: string; ready: boolean }[]; at: K; onPick: (k: K) => void }) {
  const [width, setWidth] = useState(0);
  const still = useAccessibility('reduceMotionChanged');
  const [x] = useState(() => new Animated.Value(0));
  const i = Math.max(steps.findIndex((s) => s.key === at), 0);
  const seg = (width - 2 * STEPS_PAD) / steps.length;
  useEffect(() => {
    Animated.timing(x, { toValue: i * seg, duration: still ? 0 : 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [i, seg, still, x]);
  return (
    <Glass tint={DARK_TINT} style={styles.steps} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View style={[styles.slide, { width: seg, transform: [{ translateX: x }] }]} />}
      {steps.map((s) => (
        <Pressable
          key={s.key}
          onPress={() => onPick(s.key)}
          disabled={!s.ready}
          hitSlop={{ top: 6, bottom: 6 }} // 32 tall, 44 to the finger
          accessibilityRole="tab"
          accessibilityState={{ selected: s.key === at, disabled: !s.ready }}
          style={styles.step}>
          <Text style={[styles.stepText, !s.ready && styles.stepOff]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {s.label}
          </Text>
        </Pressable>
      ))}
    </Glass>
  );
}

const styles = StyleSheet.create({
  steps: { height: 40, borderCurve: 'continuous', borderRadius: 20, padding: STEPS_PAD, flexDirection: 'row' },
  // The tab bar's lighter pill for the open tab.
  slide: { position: 'absolute', top: STEPS_PAD, bottom: STEPS_PAD, left: STEPS_PAD, borderCurve: 'continuous', borderRadius: 16, backgroundColor: stoneAt(0.16), borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.24) },
  step: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: font.title, fontSize: 14, color: color.text },
  stepOff: { color: color.secondary },
  chip: { minHeight: 36, paddingHorizontal: 14, borderCurve: 'continuous', borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontFamily: font.medium, fontSize: 14, color: color.text },
  most: { maxWidth: '100%' },
  radio: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 22 },
  shrink: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
  num: { ...figures },
  dot: { width: 6, height: 6, borderCurve: 'continuous', borderRadius: 3, backgroundColor: color.accent },
  off: { opacity: 0.35 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  round: { width: 32, height: 32, borderCurve: 'continuous', borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  sign: { fontFamily: font.title, fontSize: 18, lineHeight: 22, color: color.text },
  value: { minWidth: 20, textAlign: 'center', ...figures, fontSize: 15, color: color.text },
});
