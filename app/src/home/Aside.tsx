// A row on Home that can be pulled aside (APP54 S20): what's behind it does the same as its hold menu and a screen reader's
// actions, so nobody needs the swipe. Held down, it stays lit with the rest of the page dark and its menu under it.
import { alpha, palette } from '@orbit/tokens';
import { useFocusEffect } from 'expo-router';
import { createContext, type ComponentRef, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { time } from '../look/motion';
import { SHADE } from '../look/Pass';
import { curve, gap } from '../look/sizes';
import { T } from '../look/T';
import { useBackCloses } from '../look/useBackCloses';
import { color } from '../theme';
import { useMove } from '../useLayout';

/** `aside`: its words on the strip behind the row, where it's one of the two there. */
export type RowAct = { label: string; aside?: string; onPress: () => void };
type Held = { node: ReactNode; x: number; y: number; width: number; height: number; acts: readonly RowAct[] };

const Hold = createContext<(h: Held) => void>(() => {});
const ACT = 84; // one of the two behind the row

let close: (() => void) | undefined; // the row that's aside now: another one pulled puts it back

// The pull itself, outside React: it's the phone that moves the row, and only this knows how far it is.
function puller(x: Animated.Value, room: number, move: ReturnType<typeof useMove>) {
  let out = 0;
  const back = () => {
    out = 0;
    move(x, 0, time.change);
  };
  const pan = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => room > 0 && Math.abs(g.dx) > 12 && Math.abs(g.dx) > 1.5 * Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false, // the page doesn't take it back half way
    onPanResponderGrant: () => {
      if (close !== back) close?.();
      close = back;
    },
    onPanResponderMove: (_, g) => x.setValue(Math.min(0, Math.max(-room - 24, out + g.dx))),
    onPanResponderRelease: (_, g) => {
      if (out + g.dx >= -room / 2 && g.vx >= -0.5) return back();
      out = -room;
      move(x, -room, time.change);
    },
    onPanResponderTerminate: back,
  });
  return { back, handlers: pan.panHandlers, gone: () => void (close === back && (close = undefined)) };
}

/** `children` is drawn with what a tap and a hold on it do. */
export function Aside({ acts, children }: { acts: readonly RowAct[]; children: (on: { onLongPress: () => void; a11y: object }) => ReactNode }) {
  const move = useMove();
  const hold = useContext(Hold);
  const box = useRef<ComponentRef<typeof View>>(null);
  const [x] = useState(() => new Animated.Value(0));
  const behind = acts.filter((a) => a.aside !== undefined);
  const room = behind.length * ACT;
  const pull = useMemo(() => puller(x, room, move), [move, room, x]);
  useEffect(() => pull.gone, [pull]);
  const act = (a: RowAct) => {
    pull.back();
    a.onPress();
  };
  const row = (on: { onLongPress: () => void; a11y: object }) => children(on);
  const a11y = {
    accessibilityActions: acts.map((a) => ({ name: a.label, label: a.label })),
    onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => acts.find((a) => a.label === e.nativeEvent.actionName)?.onPress(),
  };
  const onLongPress = () => box.current?.measureInWindow((left, top, width, height) => hold({ node: row({ onLongPress: () => {}, a11y: {} }), x: left, y: top, width, height, acts }));
  return (
    <View ref={box} collapsable={false} style={styles.box} {...pull.handlers}>
      <View style={[styles.behind, { width: room }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {behind.map((a, i) => (
          <Pressable key={a.label} onPress={() => act(a)} accessible={false} style={[styles.act, { backgroundColor: i ? GREY : palette.lilac }]}>
            <T strong line={1.15} ink={i ? palette.pearl : palette.ink} style={styles.centred}>
              {a.aside}
            </T>
          </Pressable>
        ))}
      </View>
      <Animated.View style={[styles.row, { transform: [{ translateX: x }] }]}>{row({ onLongPress, a11y })}</Animated.View>
    </View>
  );
}

const MENU = 250;
const ITEM = 52;

/** The page rows are held on. The menu is over all of it, and a tap beside it or Android's back button puts it away. */
export function HoldPage({ children }: { children: ReactNode }) {
  const [held, setHeld] = useState<Held | null>(null);
  const move = useMove();
  const [seen] = useState(() => new Animated.Value(0));
  const open = useCallback(
    (h: Held) => {
      setHeld(h);
      seen.setValue(0);
      move(seen, 1, time.change);
    },
    [move, seen],
  );
  const away = useCallback(() => setHeld(null), []);
  useBackCloses(held !== null, away);
  useFocusEffect(useCallback(() => away, [away])); // another tab, or a page over this one: it isn't there to come back to
  const { width, height, fontScale } = useWindowDimensions();
  const grown = Math.min(fontScale, 24 / 17);
  const wide = Math.min(width - 2 * gap.block, MENU * Math.max(1, grown));
  const tall = held ? held.acts.length * ITEM * Math.max(1, grown) : 0;
  const under = held ? held.y + held.height + gap.small : 0;
  const top = held && under + tall > height - gap.far ? Math.max(gap.far, held.y - tall - gap.small) : under;
  return (
    <Hold.Provider value={open}>
      {/* Out of a screen reader's reach while the menu's over it; on iOS the menu is modal. */}
      <View collapsable={false} style={styles.page} importantForAccessibility={held ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {held && (
        <Animated.View accessibilityViewIsModal style={[styles.over, { opacity: seen }]}>
          <Pressable onPress={away} accessibilityRole="button" accessibilityLabel="Close the menu" style={styles.dark} />
          <View style={[styles.lit, { left: held.x, top: held.y, width: held.width }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {held.node}
          </View>
          <View accessibilityRole="menu" style={[styles.menu, { top, width: wide, left: held.x + held.width - wide }]}>
            {held.acts.map((a, i) => (
              <Pressable
                key={a.label}
                onPress={() => {
                  away();
                  a.onPress();
                }}
                accessibilityRole="menuitem"
                style={({ pressed }) => [styles.item, i > 0 && styles.ruled, pressed && styles.pressed]}>
                <T line={1.2} ink={palette.pearl} numberOfLines={1}>
                  {a.label}
                </T>
              </Pressable>
            ))}
          </View>
        </Animated.View>
      )}
    </Hold.Provider>
  );
}

const GREY = '#3a3944';
const styles = StyleSheet.create({
  page: { flex: 1 },
  box: { overflow: 'hidden' },
  behind: { position: 'absolute', right: 0, top: 0, bottom: 0, flexDirection: 'row' },
  act: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  centred: { textAlign: 'center' },
  row: { backgroundColor: color.ground },
  over: { ...StyleSheet.absoluteFill, zIndex: 10 },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: alpha(palette.charcoal, 0.72) },
  lit: { position: 'absolute', pointerEvents: 'none' },
  menu: {
    position: 'absolute', borderRadius: curve(44), borderCurve: 'continuous', overflow: 'hidden', backgroundColor: alpha('#2c2a36', 0.99),
    boxShadow: `0px 24px 60px ${alpha(SHADE, 0.6)}, inset 0px 1px 0px rgba(255, 255, 255, 0.2)`,
  },
  item: { minHeight: ITEM, justifyContent: 'center', paddingHorizontal: gap.block },
  ruled: { borderTopWidth: 1, borderTopColor: alpha(palette.pearl, 0.2) },
  pressed: { backgroundColor: alpha(palette.pearl, 0.1) },
});
