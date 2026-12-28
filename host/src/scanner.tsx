// What the two ticket scanners share: Event Partner's Door (app/scan.tsx) and Play Partner's Check in (app/checkin.tsx).
// The camera's permission, the finder, the glass circles and pills, the glow from the foot, and the result card's frame,
// rising over the camera with its colour as a dot. What a card says is each screen's own.
import { DARK_TINT as DARK, Glass, useAccessibility } from '@orbit/mobile/glass';
import { color, figures, font, groundAt, stoneAt } from '@orbit/mobile/theme';
import { alpha, functional } from '@orbit/tokens';
import { useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Tone } from './launch/door';

// A card's dot, and its glow from the foot of the screen (Lilac a little stronger, as the board has it).
export const TONE: Record<Tone, string> = { in: color.accent, amber: functional.amber, red: functional.love };
const GLOW: Record<Tone, number> = { in: 0.5, amber: 0.32, red: 0.32 };
export const SAME_MS = 2500;
export const ICON = {
  close: require('../assets/tabs/close.png'),
  sound: require('../assets/tabs/sound.png'),
  mute: require('../assets/tabs/mute.png'),
};

export const feel = (t: Tone) =>
  void Haptics.notificationAsync(t === 'in' ? Haptics.NotificationFeedbackType.Success : t === 'amber' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error);

/** Asked on the first open, so Scan goes straight to the camera; read again on coming back from Settings. */
export function useCamera() {
  const [perm, ask, get] = useCameraPermissions({ request: true });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && void get());
    return () => sub.remove();
  }, [get]);
  return [perm, ask] as const;
}

export const Glow = ({ tone }: { tone: Tone }) => (
  <View pointerEvents="none" style={[styles.glow, { backgroundImage: `radial-gradient(90% 75% at 50% 100%, ${alpha(TONE[tone], GLOW[tone])} 0%, transparent 72%)` }]} />
);

/** The finder's corners, with the line under them while there's no card. */
export const Finder = ({ hint }: { hint: boolean }) => (
  <>
    <View style={styles.finder} pointerEvents="none">
      <View style={[styles.corner, styles.tl]} />
      <View style={[styles.corner, styles.tr]} />
      <View style={[styles.corner, styles.br]} />
      <View style={[styles.corner, styles.bl]} />
    </View>
    {hint && <Text style={styles.hint}>Point at the QR on their ticket</Text>}
  </>
);

export function Circle({ label, selected, disabled, onPress, children }: { label: string; selected?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      hitSlop={4}
      style={({ pressed }) => [disabled && styles.off, pressed && styles.pressed]}
    >
      <Glass tint={DARK} style={styles.circle}>
        {children}
      </Glass>
    </Pressable>
  );
}

/** A glass pill, 44 tall, or 52 and wide (`big`); `main` is the lighter one: Scan next, Let in. */
export function Btn({ label, onPress, main, big, grow, spoken, gone, disabled }: { label: ReactNode; onPress: () => void; main?: boolean; big?: boolean; grow?: boolean; spoken?: string; gone?: boolean; disabled?: boolean }) {
  // `gone`: kept in place, invisible and dead, so the button beside it doesn't slide under a late tap.
  return (
    <Pressable
      onPress={onPress}
      disabled={gone || disabled}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityElementsHidden={gone}
      importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
      hitSlop={4}
      style={({ pressed }) => [grow && styles.grow, disabled && styles.off, gone && styles.gone, pressed && styles.pressed]}
    >
      <Glass tint={main ? stoneAt(0.14) : DARK} style={[styles.btn, big && styles.big, main && styles.main]}>
        <Text style={[styles.btnText, big && styles.bigText]}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

/** A card's glass, first inside `styles.card`. */
export const CardFace = () => (
  <>
    <Glass style={StyleSheet.absoluteFill} />
    <View style={[StyleSheet.absoluteFill, styles.cardShade]} />
  </>
);

/** A dot in the card's colour beside its big word. */
export const Word = ({ tone, header, children }: { tone: Tone; header?: boolean; children: ReactNode }) => (
  <View style={styles.wordRow}>
    <View style={[styles.dot, { backgroundColor: TONE[tone] }]} />
    <Text style={styles.word} accessibilityRole={header ? 'header' : undefined}>
      {children}
    </Text>
  </View>
);

/**
 * One result, rising over the camera. `children` draws its lines and buttons, each button's press through `tap`; `spoken`
 * is all its words, for the screen reader.
 */
export function ResultCard({ bottom, tone, word, spoken, error, children }: { bottom: number; tone: Tone; word: ReactNode; spoken: string; error: string | null; children: (tap: (f: () => void) => () => void) => ReactNode }) {
  const still = useAccessibility('reduceMotionChanged');
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) rise.setValue(1);
    else Animated.timing(rise, { toValue: 1, duration: 260, useNativeDriver: true }).start();
  }, [rise, still]);
  // A card's buttons wait a moment, so the second half of a double tap on the last card's button lands on nothing.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setArmed(true), 350);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => AccessibilityInfo.announceForAccessibility(spoken), [spoken]); // VoiceOver; TalkBack has the live region
  return (
    <Animated.View
      accessibilityLiveRegion="assertive"
      style={[styles.card, { bottom }, { opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] }]}
    >
      <CardFace />
      <Word tone={tone} header>
        {word}
      </Word>
      {children((f) => () => armed && f())}
      {error && (
        <Text style={styles.err} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </Animated.View>
  );
}

/** How many are here: − n + and Let n in. */
export function HowMany({ n, max, onN, label, onLetIn, tap }: { n: number; max: number; onN: (n: number) => void; label: ReactNode; onLetIn: () => void; tap: (f: () => void) => () => void }) {
  return (
    <View style={styles.actions}>
      <Circle label="Fewer here" disabled={n <= 1} onPress={tap(() => onN(n - 1))}>
        <Text style={styles.glyph}>−</Text>
      </Circle>
      <Text style={styles.count}>{n}</Text>
      <Circle label="More here" disabled={n >= max} onPress={tap(() => onN(n + 1))}>
        <Text style={styles.glyph}>+</Text>
      </Circle>
      <Btn main big grow label={label} spoken={`Let ${n} in`} onPress={tap(onLetIn)} />
    </View>
  );
}

const CORNER = 36;
export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  dark: { backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  off: { opacity: 0.4 },
  gone: { opacity: 0 },
  glow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 460 },
  top: { position: 'absolute', top: 0, left: 20, right: 20, zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mid: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  title: { fontFamily: font.headline, fontSize: 17, lineHeight: 22, color: color.text },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  circle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  close: { width: 14, height: 14, tintColor: color.text },
  mark: { width: 20, height: 20, tintColor: color.text },
  glyph: { fontFamily: font.label, fontSize: 20, lineHeight: 24, color: color.text },
  ask: { position: 'absolute', left: 0, right: 0 },
  finder: { position: 'absolute', alignSelf: 'center', top: '23%', width: 240, height: 240 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: color.text },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 22 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 22 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 22 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 22 },
  hint: { position: 'absolute', top: '23%', marginTop: 264, left: 20, right: 20, textAlign: 'center', fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  foot: { position: 'absolute', alignSelf: 'center' },
  btn: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.22) },
  big: { height: 52, paddingHorizontal: 22, borderRadius: 26 },
  main: { borderColor: stoneAt(0.24) },
  btnText: { fontFamily: font.label, fontSize: 15, color: color.text },
  bigText: { fontSize: 16 },
  card: { position: 'absolute', left: 16, right: 16, zIndex: 3, borderRadius: 33, overflow: 'hidden', padding: 20, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.16) },
  cardShade: { backgroundColor: groundAt(0.86) },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  word: { flexShrink: 1, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text },
  line: { marginLeft: 22, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.secondary },
  count: { minWidth: 28, textAlign: 'center', ...figures, fontSize: 28, color: color.text },
  actions: { marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  err: { marginTop: 6, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
});
