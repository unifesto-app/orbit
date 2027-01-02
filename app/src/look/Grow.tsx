// The growing panel (APP55 S21): it opens out of what was tapped, over the page, and goes back into it. Location grows from
// the place button, and Save from its star (S39). What was tapped is its `seed`, drawn small in the corner as the panel
// starts and ends, so the one turns into the other. With less motion it fades in at its full size.
import { alpha, palette } from '@orbit/tokens';
import { type ComponentRef, type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { NoGlass } from '../glass';
import { useLessMotion } from '../useLayout';
import { type Box, overSpot, partWay, type Room, sameBox } from './growth';
import { EASE, time } from './motion';
import { SOLID } from './Panel';
import { SHADE } from './Pass';
import { corner } from './sizes';
import { useBackCloses } from './useBackCloses';

/** What a panel grows from: what was tapped, how far over its top the panel stands, and whether less motion is asked for
 * (known where it's tapped, and not yet on a screen that only just opened). */
export type From = { at: RefObject<ComponentRef<typeof View> | null>; lift: number; still: boolean };
/** What was tapped, as it looks: its colour, and what's in it. */
export type Seed = { fill: string; body: ReactNode };

const OUT = 12; // how far to the left of it the panel stands
const FOOT = 16; // `foot` from the panel's edges

/** `height` is how tall it wants to be, undefined till that's known: it's drawn unseen till then. It's cut to what fits, and
 * grows or shrinks when it changes, in `ms`. `foot` stays at the panel's foot as it does,
 * told whether anything is cut. Once `open` is false it goes back to where
 * it came from, then `onGone`. `onShut`: a tap beside it, Android's back button, or a screen reader's own way out. */
export function Grow({ from, seed, width, height, edges, ms: lasts = time.move, open, onShut, onGone, foot, children }: {
  from: From | null;
  seed?: Seed;
  width: number;
  height: number | undefined;
  edges: Pick<Room, 'top' | 'bottom' | 'side'>;
  ms?: number;
  open: boolean;
  onShut: () => void;
  onGone: () => void;
  foot?: (cut: boolean) => ReactNode;
  children: ReactNode;
}) {
  const host = useRef<ComponentRef<typeof View>>(null);
  const [screen, setScreen] = useState<{ width: number; height: number }>();
  const [spot, setSpot] = useState<Box | null>(); // where what was tapped is; null when there's nothing to grow from
  const { leg, go } = useLeg();
  const [dark, there, shown, seeded] = useState(() => [0, 0, 0, 0].map((v) => new Animated.Value(v)))[0] as [Animated.Value, Animated.Value, Animated.Value, Animated.Value];
  const still = useLessMotion() || !!from?.still;
  const grows = from !== null && !still;
  const { top, bottom, side } = edges;
  const lift = from?.lift ?? 0;
  const box = useMemo(
    () => (screen && spot !== undefined && height !== undefined ? overSpot(spot, { width, height }, lift, OUT, { ...screen, top, bottom, side }) : undefined),
    [bottom, height, lift, screen, side, spot, top, width],
  );
  useBackCloses(true, onShut);

  useEffect(() => {
    if (!screen || spot !== undefined) return;
    void spotOf(from, host.current).then(setSpot);
  }, [from, screen, spot]);

  // Out of what was tapped, and after that to wherever it has to be.
  const stands = useRef<Box | null>(null);
  useEffect(() => {
    if (!open || !box || (stands.current && sameBox(stands.current, box))) return;
    const first = stands.current === null;
    stands.current = box;
    if (!first) return go(box, still ? 0 : lasts);
    const out = grows && spot ? spot : null;
    const ms = out ? time.open : time.change;
    go(box, out ? time.open : 0, out ?? undefined);
    fade(dark, 1, ms);
    if (out && seed) there.setValue(1);
    else fade(there, 1, ms);
    if (!out) return shown.setValue(1);
    fade(shown, 1, ms);
    if (!seed) return;
    seeded.setValue(1);
    fade(seeded, 0, time.change, undefined, false);
  }, [box, dark, go, grows, lasts, open, seed, seeded, shown, spot, still, there]);

  // And back into it, where it is now: its words may be others, as the place button's are.
  const gone = useRef(onGone);
  const hasSeed = seed !== undefined;
  useEffect(() => {
    gone.current = onGone;
  });
  useEffect(() => {
    if (open) return;
    if (!stands.current) return gone.current();
    let here = true;
    void (grows ? spotOf(from, host.current) : Promise.resolve(null)).then((to) => {
      if (!here) return;
      fade(dark, 0, to ? time.move : time.tick, () => gone.current());
      if (!to) return fade(there, 0, time.tick);
      setSpot(to);
      go(to, time.move, undefined, true);
      fade(shown, 0, time.tick);
      if (hasSeed) fade(seeded, 1, time.move, undefined, false);
      else fade(there, 0, time.move);
    });
    return () => {
      here = false;
    };
  }, [dark, from, go, grows, hasSeed, open, seeded, shown, there]);

  const at = leg
    ? { left: along(leg, 'left'), top: along(leg, 'top'), width: along(leg, 'width'), height: along(leg, 'height') }
    : { left: 0, top: 0, width, height: screen?.height ?? 0 };
  const wide = box?.width ?? width;
  return (
    <NoGlass>
      <View ref={host} style={styles.host} onLayout={({ nativeEvent: { layout: l } }) => setScreen((s) => (s?.width === l.width && s.height === l.height ? s : { width: l.width, height: l.height }))}>
        <Animated.View style={[styles.dark, { opacity: dark }]}>
          <Pressable style={styles.fill} onPress={onShut} accessible={false} importantForAccessibility="no" />
        </Animated.View>
        {/* The shadow is drawn once, where the panel ends up: redrawn as it grows, it would hold the growing up. */}
        {box && open && <Animated.View style={[styles.shadow, box, { opacity: shown }]} />}
        {/* Its edges and its fade are on two views: the phone plays the fade, and would take the edges over with it. */}
        <Animated.View style={[styles.fade, { opacity: there }]}>
          <Animated.View style={[styles.box, at]} pointerEvents={open ? 'auto' : 'none'} accessibilityViewIsModal onAccessibilityEscape={onShut}>
            <View style={styles.clip}>
              {seed && spot && (
                <Animated.View style={[styles.seed, { backgroundColor: seed.fill, opacity: seeded }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View style={[styles.face, { width: spot.width, height: spot.height }]}>{seed.body}</View>
                </Animated.View>
              )}
              <Animated.View style={[styles.content, { width: wide, minHeight: leg?.hold, opacity: shown, transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
                {children}
                {foot !== undefined && <View style={styles.foot}>{foot(box !== undefined && height !== undefined && box.height < height)}</View>}
              </Animated.View>
            </View>
            {/* Over what's in it, whose dark top and foot would break it. */}
            <View style={styles.edge} />
          </Animated.View>
        </Animated.View>
      </View>
    </NoGlass>
  );
}

// Each move of the panel's edges is one leg, from where they were to where they're going, on a value of its own. They aren't
// opacity or a transform, so JavaScript moves them: nothing else here waits on it. `hold`: how tall what's inside stays
// while the panel opens over it or goes back, so nothing in it rides on the edge.
type Leg = { from: Box; to: Box; t: Animated.Value; hold?: number };
function useLeg() {
  const [leg, setLeg] = useState<Leg | null>(null);
  const now = useRef<Leg | null>(null);
  const go = useCallback((to: Box, ms: number, out?: Box, back = false) => {
    const was = now.current;
    let from = out ?? to;
    if (!out) was?.t.stopAnimation((t) => (from = partWay(was.from, was.to, t)));
    const next = { from, to, t: new Animated.Value(ms ? 0 : 1), hold: out ? to.height : back ? from.height : undefined };
    now.current = next;
    setLeg(next);
    if (ms) Animated.timing(next.t, { toValue: 1, duration: ms, easing: Easing.bezier(...EASE), useNativeDriver: false }).start();
  }, []);
  return { leg, go };
}
const along = (l: Leg, edge: keyof Box) => l.t.interpolate({ inputRange: [0, 1], outputRange: [l.from[edge], l.to[edge]] });

// The fades stay with less motion, as Home's deck has them: only the growing is left out. The phone plays them, but for the
// seed's (`native`: false), which keeps time with the edges: with those held up, it would fill the whole panel.
const fade = (v: Animated.Value, toValue: number, duration: number, done?: () => void, native = true) =>
  Animated.timing(v, { toValue, duration, easing: Easing.bezier(...EASE), useNativeDriver: native }).start(({ finished }) => finished && done?.());

const SOON = 100;
type Measured = ComponentRef<typeof View> | null;
const inWindow = (v: Measured) =>
  new Promise<Box | null>((done) => {
    if (!v) return done(null);
    setTimeout(() => done(null), SOON); // something taken off the screen may never answer
    v.measureInWindow((left, top, width, height) => done(width && height ? { left, top, width, height } : null));
  });
/** Where what was tapped is, as the panel's own screen has it. */
async function spotOf(from: From | null, host: Measured): Promise<Box | null> {
  const [its, own] = await Promise.all([inWindow(from?.at.current ?? null), inWindow(host)]);
  return its && own && { ...its, left: its.left - own.left, top: its.top - own.top };
}

const styles = StyleSheet.create({
  host: { flex: 1 },
  fill: { ...StyleSheet.absoluteFill },
  dark: { ...StyleSheet.absoluteFill, backgroundColor: alpha(palette.charcoal, 0.42) },
  fade: { ...StyleSheet.absoluteFill, pointerEvents: 'box-none' },
  box: { position: 'absolute' },
  shadow: { position: 'absolute', borderRadius: corner.pass, borderCurve: 'continuous', pointerEvents: 'none', boxShadow: `0px 24px 70px ${alpha(SHADE, 0.6)}` },
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: corner.pass, borderCurve: 'continuous', backgroundColor: SOLID },
  edge: { ...StyleSheet.absoluteFill, borderRadius: corner.pass, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(palette.stone, 0.24), pointerEvents: 'none' },
  seed: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  face: { justifyContent: 'center' },
  content: { position: 'absolute', left: 0, top: 0, bottom: 0, transformOrigin: 'left top' },
  foot: { position: 'absolute', left: FOOT, right: FOOT, bottom: FOOT },
});
