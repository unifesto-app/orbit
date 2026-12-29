// The four states every partner screen shares (Play Partner Take 19: NewTodayLoading, NewTodayOffline, NewTodayFailed,
// NewPayoutFailed). A skeleton of soft pulsing blocks while it loads, never a spinner; "No signal · As of 6:40 PM" over
// the page as last loaded; "Couldn’t load …" with Try again when there's nothing to show; and the amber line that keeps
// a failed row in place. The words are the screen's.
import { functional } from '@orbit/tokens';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { useAmounts } from './amounts';
import { clock } from './format';
import { Glass, useAccessibility } from './glass';
import { Figures, layout } from './parts';
import { color, font, radius, stoneAt } from './theme';

// Reduce Motion, read once by Loading for all its blocks.
const Still = createContext(false);

// iOS doesn't read a live region or an alert as it appears, so say it once, and again when the words change.
function useSay(text: string) {
  useEffect(() => {
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, [text]);
}

/** One pulsing block, Stone at 8%, the size of what it stands for. Pulses 1 → 0.5 → 1 over 1.6s; still under Reduce Motion
 * when inside Loading. */
export function Skeleton({ width, height, round = false, style }: { width: ViewStyle['width']; height: number; round?: boolean; style?: ViewStyle }) {
  const still = useContext(Still);
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) return;
    const half = (toValue: number) => Animated.timing(fade, { toValue, duration: 800, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([half(0.5), half(1)]));
    loop.start();
    return () => {
      loop.stop();
      fade.setValue(1);
    };
  }, [still, fade]);
  return <Animated.View style={[s.block, { width, height, opacity: fade }, round && { borderRadius: height / 2 }, style]} />;
}

/** What's loading, read as one busy thing ("Loading today"); its Skeleton blocks and any headings go inside. */
export function Loading({ label, children, style }: { label: string; children: ReactNode; style?: ViewStyle }) {
  const still = useAccessibility('reduceMotionChanged');
  return (
    <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }} style={style}>
      <Still.Provider value={still}>{children}</Still.Provider>
    </View>
  );
}

// The board's nudge: an amber dot, a title and its line, and Try again when there's something to try.
function Notice({ title, line, onRetry }: { title: string; line?: string; onRetry?: () => void }) {
  useSay(useAmounts().said(line ? `${title}. ${line}` : title));
  return (
    <View style={s.notice}>
      <View style={s.dot} />
      <View style={s.words} accessible accessibilityLiveRegion="polite">
        <Text style={s.title}>{title}</Text>
        {line && (
          <Text style={s.line}>
            <Figures>{line}</Figures>
          </Text>
        )}
      </View>
      {onRetry && (
        <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={4} style={({ pressed }) => pressed && s.pressed}>
          <Glass style={s.retry}>
            <Text style={s.retryText}>Try again</Text>
          </Glass>
        </Pressable>
      )}
    </View>
  );
}

/** Over the page as last loaded: "No signal", and when that was ("As of 6:40 PM", load.ts's asOf). */
export function NoSignal({ asOf }: { asOf: Date | null }) {
  return <Notice title="No signal" line={asOf ? `As of ${clock(asOf)}` : undefined} />;
}

/** Nothing to show: "Couldn’t load today" / "Orbit didn’t answer." and Try again. */
export function Failed({ title, line = 'Orbit didn’t answer.', onRetry }: { title: string; line?: string; onRetry: () => void }) {
  return <Notice title={title} line={line} onRetry={onRetry} />;
}

/** Under a row whose action didn't reach Orbit, which stays as it was: "Couldn’t check them in. Try again." */
export function FailedLine({ children }: { children: string }) {
  useSay(children);
  return (
    <Text style={s.amber} accessibilityRole="alert">
      {children}
    </Text>
  );
}

const DOT = 10;

const s = StyleSheet.create({
  block: { maxWidth: '100%', borderRadius: radius.sm, backgroundColor: stoneAt(0.08) },
  notice: { marginTop: 24, marginHorizontal: layout.side, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: functional.amber },
  words: { flex: 1, minWidth: 0 },
  title: { fontFamily: font.label, fontSize: 16, lineHeight: 22, color: color.text },
  line: { marginTop: 2, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  retry: { height: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  retryText: { fontFamily: font.label, fontSize: 14, color: color.text },
  pressed: { opacity: 0.7 },
  amber: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: functional.amber },
});
