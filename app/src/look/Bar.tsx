// The bar at the foot of every redrawn screen (APP53 S06): a big word and a small line on the left, one or two buttons on
// the right. It asks "are you sure?" in itself, in place of the phone's alerts, says what went wrong, has a light going over
// it while something's on its way, and rides up on the keyboard. A screen can also raise it only to say something.
import { alpha, palette } from '@orbit/tokens';
import { useNavigation } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, BackHandler, Dimensions, Easing, Keyboard, type KeyboardEvent, Platform, StyleSheet, View } from 'react-native';

import { useLargeText, useLessMotion, useMove } from '../useLayout';
import { Button, Round } from './Button';
import { EASE, time } from './motion';
import { usePage } from './Page';
import { Panel } from './Panel';
import { corner, fade, gap } from './sizes';
import { T } from './T';

export type Act = { label: string; says?: string; onPress: () => void; main?: boolean; disabled?: boolean };
export type Ask = { title: string; line?: string; no: Act; yes: Act };

const SOFT = alpha(palette.pearl, 0.76);
const KEYS = 16; // over the keyboard

/** `note`: it's up only to say something, so nothing under it goes dark, and its words may take more lines. `onClose`: it has a
 * Close. `over`: what it stands over, if that's further up than its own place. Once `leaving` it goes down, then `onGone`. `still`:
 * less motion is asked for, so it fades where it stands. */
type AsNote = { note?: boolean; still?: boolean; onClose?: () => void; over?: number; leaving?: boolean; onGone?: () => void };

/** `big` and `small` are what it says; `trouble` takes the small line's place. `busy`: on its way, with nothing to tap. `ask`:
 * the question it grows into, which Android's back button answers no. `place`: where it stands on a tablet, over its own column. `onHeight`: how tall it is, for the
 * page's `barRoom`. */
export function Bar({ big, small, trouble, acts = [], busy = false, ask, place, onHeight, note = false, still = false, onClose, over = 0, leaving = false, onGone }: {
  big: string;
  small?: string;
  trouble?: string;
  acts?: readonly Act[];
  busy?: boolean;
  ask?: Ask;
  place?: { left: number; width: number };
  onHeight?: (height: number) => void;
} & AsNote) {
  const page = usePage();
  const large = useLargeText();
  const move = useMove();
  const { host, lift, onLayout } = useKeyboard();
  const up = lift !== undefined;
  const line = trouble ?? small;

  // It comes up from below when it first shows, and its words come in when it starts or stops asking.
  const [risen] = useState(() => new Animated.Value(0));
  const [said] = useState(() => new Animated.Value(1));
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (!note) return move(risen, 1, time.step);
    Animated.timing(risen, { toValue: leaving ? 0 : 1, duration: time.step, easing: Easing.bezier(...EASE), useNativeDriver: true }).start(({ finished }) => finished && leaving && gone.current?.());
  }, [leaving, move, note, risen]);
  const asking = ask !== undefined;
  const was = useRef(asking);
  useEffect(() => {
    if (was.current === asking) return;
    was.current = asking;
    said.setValue(0);
    move(said, 1, time.move);
  }, [asking, move, said]);

  // A screen reader hears what it says now. Android reads a live region by itself; the iPhone is told.
  const words = ask ? [ask.title, trouble ?? ask.line] : [big, line];
  const spoken = words.filter(Boolean).join(', ');
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  useBackAsNo(ask && (busy ? () => {} : ask.no.onPress));

  const stacked = large && acts.length > 1;
  const lines = note ? (large ? 3 : 2) : large ? 2 : 1;
  const tall = large ? 76 : 64;
  return (
    <View ref={host} onLayout={onLayout} style={styles.host}>
      {!up && !note && <View style={[styles.ground, { height: page.foot + 80 }]} />}
      <Animated.View
        pointerEvents={leaving ? 'none' : 'auto'}
        onLayout={(e) => onHeight?.(e.nativeEvent.layout.height)}
        style={[
          styles.place,
          place ?? { left: page.left, right: page.right },
          { bottom: up ? lift + KEYS : Math.max(page.foot, over), opacity: risen, transform: [{ translateY: risen.interpolate({ inputRange: [0, 1], outputRange: [still ? 0 : gap.wide, 0] }) }] },
        ]}>
        <Panel round={asking ? corner.panel : tall / 2} style={[styles.face, !asking && styles.pill]} accessibilityRole={asking ? 'alert' : undefined} accessibilityLiveRegion={note ? 'none' : 'polite'}>
          <Animated.View style={[asking ? styles.ask : [styles.bar, { minHeight: tall }, large && styles.barLarge, stacked && styles.stacked], { opacity: said }]}>
            {ask ? (
              <>
                <View>
                  <T size="name" line={1.2}>
                    {ask.title}
                  </T>
                  {(trouble ?? ask.line) !== undefined && (
                    <T line={1.4} ink={SOFT} style={styles.askLine}>
                      {trouble ?? ask.line}
                    </T>
                  )}
                </View>
                <View style={styles.answers}>
                  <Button {...ask.no} disabled={busy || ask.no.disabled} steady={!large} />
                  <Button {...ask.yes} main={ask.yes.main ?? true} disabled={busy || ask.yes.disabled} steady={!large} />
                </View>
              </>
            ) : (
              <>
                <View style={stacked ? undefined : styles.words}>
                  <T size="name" numberOfLines={lines}>
                    {big}
                  </T>
                  {line !== undefined && (
                    <T size="small" ink={SOFT} numberOfLines={trouble !== undefined ? undefined : large ? 2 : 1} style={styles.small}>
                      {line}
                    </T>
                  )}
                </View>
                {!busy && acts.length > 0 && (
                  <View style={[styles.acts, stacked && styles.answers]}>
                    {acts.map((a) => (
                      <Button key={a.label} {...a} steady />
                    ))}
                  </View>
                )}
                {onClose && <Round icon="close" label="Close" onPress={onClose} style={styles.close} />}
              </>
            )}
          </Animated.View>
          {busy && <Light />}
        </Panel>
      </Animated.View>
    </View>
  );
}

const HALF = 0.5; // the light where it's drawn
// Android's back button closes the question before it leaves the page; while the answer's on its way it does nothing.
function useBackAsNo(no: (() => void) | undefined) {
  const navigation = useNavigation();
  const now = useRef(no);
  useEffect(() => {
    now.current = no;
  });
  const asking = no !== undefined;
  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      now.current?.();
      return true;
    });
    return () => sub.remove();
  }, [asking, navigation]);
}

// Lilac light going over the bar while something's on its way; with less motion it stands still.
function Light() {
  const still = useLessMotion();
  const [at] = useState(() => new Animated.Value(HALF));
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (still) return at.setValue(HALF);
    at.setValue(0);
    const loop = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1600, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [at, still]);
  return (
    <View style={styles.light} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View style={[styles.beam, { width: width * 2, transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-width * 1.4, width * 0.6] }) }] }]} />
    </View>
  );
}

// How far up the keyboard comes into the screen something's on, for the bar and Location's panel: undefined with none. On an iPhone every page and sheet ends
// at the phone's foot, and a sheet is measured from its own top, so it's how tall the keyboard is. On Android it's measured
// from where the screen really ends, so it's right whether the keyboard covers the window or makes it shorter.
export function useKeyboard() {
  const host = useRef<ComponentRef<typeof View>>(null);
  const keys = useRef<number>(undefined); // the keyboard's top, down the screen
  const [lift, setLift] = useState<number>();
  const measure = useCallback(() => {
    const top = keys.current;
    if (top === undefined) return setLift(undefined);
    if (Platform.OS === 'ios') return setLift(Math.max(0, Dimensions.get('window').height - top));
    host.current?.measureInWindow((_x, y, _w, h) => setLift(Math.max(0, y + h - top)));
  }, []);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const show = (e: KeyboardEvent) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e); // up with it, at its own speed
      keys.current = e.endCoordinates.screenY;
      measure();
    };
    const hide = (e: KeyboardEvent) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e);
      keys.current = undefined;
      measure();
    };
    // Up already, for what comes up over it.
    const now = Keyboard.metrics();
    if (now) {
      keys.current = now.screenY;
      measure();
    }
    const subs = [Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', show), Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', hide)];
    return () => subs.forEach((s) => s.remove());
  }, [measure]);
  return { host, lift, onLayout: measure };
}

const styles = StyleSheet.create({
  host: { ...StyleSheet.absoluteFill, pointerEvents: 'box-none' },
  // What's under the bar goes dark, so the page ends before it.
  ground: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(palette.charcoal, 0, 0.9, (t) => `${t * 20}px`, 4)}, ${palette.charcoal} 48px)` },
  place: { position: 'absolute' },
  face: { overflow: 'hidden' },
  pill: { borderCurve: 'circular' }, // round ends, as every pill has
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: gap.part, paddingLeft: 24, paddingRight: 10, paddingVertical: 8 },
  barLarge: { paddingLeft: 28, paddingRight: 12 },
  stacked: { flexDirection: 'column', alignItems: 'stretch', justifyContent: 'center', rowGap: gap.row, paddingVertical: 16 },
  words: { flex: 1 },
  small: { marginTop: 1 },
  acts: { flexDirection: 'row', gap: gap.small, flexShrink: 0, maxWidth: '70%' },
  close: { marginLeft: -gap.small }, // as near the button as the buttons are to each other
  ask: { padding: gap.block, paddingLeft: gap.wide, gap: gap.block },
  askLine: { marginTop: 4 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: gap.small, maxWidth: '100%' },
  light: { ...StyleSheet.absoluteFill, overflow: 'hidden', pointerEvents: 'none' },
  beam: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundImage: `linear-gradient(100deg, ${alpha(palette.lilac, 0)} 30%, ${alpha(palette.lilac, 0.3)} 50%, ${alpha(palette.lilac, 0)} 70%)` },
});
