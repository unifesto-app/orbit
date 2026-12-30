import { alpha, palette } from '@orbit/tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Image, type ImageSourcePropType, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useAccessibility } from './glass';
import { BLOOM_END, BLOOM_R, BLOOM_RATIO, BRIGHT, FAR, fit, INTRO_MS, LIGHT, NEAR, ROOM, TURN } from './splashMotion';
import { color } from './theme';

/** One app's splash. Images baked by docs/context/artifacts/orbit-brand-set/splash_art.py. */
export type SplashArt = {
  /** The app's name, for VoiceOver and TalkBack. */
  name: string;
  /** The logo as it starts, at its brightest, and in its end colour; and its size on the 390-wide board. */
  logo: ImageSourcePropType;
  lit: ImageSourcePropType;
  end: ImageSourcePropType;
  width: number;
  height: number;
  /** The light, baked small and large, and the still room it leaves (the same ramp, as a CSS gradient). */
  near: ImageSourcePropType;
  far: ImageSourcePropType;
  room: string;
};
const ART = 5; // the images above, all loaded before the light sets off

/** The faint glow behind the logo before the light. */
const GLOW = `radial-gradient(closest-side, ${alpha(palette.iris, 0.24)}, ${alpha(palette.indigo, 0.08)} 60%, ${alpha(palette.indigo, 0)})`;

// Orbit's own times (app/src/splash/Splash.tsx).
const EXIT_MS = 350;
/** On screen at least this long from mount, even with Reduce Motion. */
const HOLD_MS = 2600;
/** Never stuck: it leaves by this time whatever has or hasn't happened. */
const CAP_MS = 30000;
/** The first screen mounts under it once the app is ready; the intro waits this long, so that render is done first. */
const SETTLE_MS = 450;
/** Start by this time even if the art or the app is slow. */
const START_CAP_MS = 2000;
/** Gone this long after the fade's own end, if its callback was lost. */
const FALLBACK_MS = 2000;

const timing = (value: Animated.Value, s: { to: number; ms: number; ease: readonly [number, number, number, number] }, delay = 0) =>
  Animated.timing(value, { toValue: s.to, duration: s.ms, delay, easing: Easing.bezier(...s.ease), useNativeDriver: true });

/**
 * The launch splash of Event Partner, Play Partner and Orbit HQ, over the first screen: Orbit's "smooth bloom" (owner,
 * 30 Dec 2026) on React Native's own Animated, as these apps have no Reanimated. Transform and opacity only, on the
 * native driver. It plays once, rests lit until the app is ready, then fades. While it's up it takes every touch; it's
 * gone from the tree after `onDone`. Render it after what it covers, and before anything that must cover it.
 *
 * `ready`: the app can show its first screen. `onLeave`: the cap got there first, so mount it now. `onDone`: it has left.
 */
export function Splash({ art, ready, onLeave, onDone }: { art: SplashArt; ready: boolean; onLeave?: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const { scale } = fit(width, height);
  // Read when the intro would set off: the setting comes in a moment after the first render. With it on, straight to the
  // lit end, and gone with no fade.
  const reduced = useAccessibility('reduceMotionChanged');
  const reducedRef = useRef(reduced);
  const [v] = useState(() => ({ light: new Animated.Value(0), bright: new Animated.Value(0), turn: new Animated.Value(0), shown: new Animated.Value(1) }));
  const live = useRef({ alive: true, started: false, waiting: false, art: 0, settled: false, introDone: false, held: false, ready, exiting: false, done: false });
  const calls = useRef({ onLeave, onDone });
  useEffect(() => {
    reducedRef.current = reduced;
    calls.current = { onLeave, onDone };
  }, [reduced, onLeave, onDone]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const finish = () => {
    const l = live.current;
    if (l.done || !l.alive) return;
    l.done = true;
    calls.current.onDone();
  };

  const startExit = () => {
    const l = live.current;
    if (l.exiting || !l.alive) return;
    l.exiting = true;
    if (!l.ready) calls.current.onLeave?.();
    if (reducedRef.current) return finish();
    later(EXIT_MS + FALLBACK_MS, finish); // first, so even a throw below can't leave the splash up
    Animated.timing(v.shown, { toValue: 0, duration: EXIT_MS, useNativeDriver: true }).start(({ finished }) => finished && finish());
  };

  // Leaves once the intro has played, the hold is up and the first screen has had its time to render.
  const tick = () => {
    const l = live.current;
    if (l.introDone && l.held && l.settled) startExit();
  };

  const start = () => {
    const l = live.current;
    if (l.started || l.exiting || !l.alive) return;
    // Behind a system prompt (HQ's Face ID comes up at launch) it holds its first frame and plays once back in front.
    if (AppState.currentState === 'inactive' || AppState.currentState === 'background') {
      l.waiting = true;
      return;
    }
    l.started = true;
    const introDone = () => {
      l.introDone = true;
      tick();
    };
    if (reducedRef.current) {
      v.light.setValue(BLOOM_END); // lit at once, and still
      v.turn.setValue(1);
      introDone();
      return;
    }
    Animated.parallel([
      Animated.sequence(LIGHT.map((s) => timing(v.light, s))),
      Animated.sequence(BRIGHT.map((s) => timing(v.bright, s))),
      timing(v.turn, TURN, TURN.after),
    ]).start();
    later(INTRO_MS, introDone);
  };

  const artLoaded = () => {
    const l = live.current;
    l.art++;
    if (l.art >= ART && l.settled) start();
  };

  useEffect(() => {
    const l = live.current;
    l.alive = true; // (again, after React's dev-only StrictMode unmount and remount)
    later(START_CAP_MS, start);
    later(HOLD_MS, () => {
      l.held = true;
      tick();
    });
    later(CAP_MS, startExit);
    later(CAP_MS + EXIT_MS + FALLBACK_MS, finish); // the last word
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !l.waiting) return;
      l.waiting = false;
      later(SETTLE_MS, start);
    });
    const pending = timers.current;
    return () => {
      l.alive = false;
      sub.remove();
      pending.forEach(clearTimeout);
      pending.length = 0;
    };
    // Runs once: the clocks belong to this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const l = live.current;
    l.ready = ready;
    if (!ready) return;
    // The first screen mounts in this same commit; its render lands before anything moves, or fades.
    const t = setTimeout(() => {
      l.settled = true;
      if (l.art >= ART) start();
      tick();
    }, SETTLE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const move = useMemo(
    () => ({
      bloom: { transform: [{ scale: v.light.interpolate({ inputRange: [0, BLOOM_END], outputRange: [0.001, (BLOOM_END * scale) / BLOOM_R] }) }] },
      near: { opacity: v.light.interpolate({ ...NEAR, extrapolate: 'clamp' }) },
      far: { opacity: v.light.interpolate({ ...FAR, extrapolate: 'clamp' }) },
      room: { opacity: v.light.interpolate({ ...ROOM, extrapolate: 'clamp' }) },
      start: { opacity: v.turn.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) },
    }),
    [v, scale],
  );

  const box = useLogoBox(art);
  // fadeDuration: Android fades an image in by default, and these are the first frame. needsOffscreenAlphaCompositing:
  // without it Android fades each layer on its own, and the Charcoal shows through the light on the way out.
  return (
    <Animated.View style={[styles.root, { opacity: v.shown }]} needsOffscreenAlphaCompositing accessible accessibilityRole="image" accessibilityLabel={art.name}>
      <Glow />
      <View style={styles.stage}>
        <Animated.View style={[styles.abs, styles.bloom, move.bloom]}>
          <Animated.View style={[styles.abs, move.near]}>
            <Image source={art.near} style={styles.bloom} fadeDuration={0} onLoad={artLoaded} />
          </Animated.View>
          <Animated.View style={[styles.abs, move.far]}>
            <Image source={art.far} style={styles.bloom} fadeDuration={0} onLoad={artLoaded} />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundImage: art.room }, move.room]} />
      <View style={styles.stage}>
        <Animated.View style={[styles.abs, move.start]}>
          <Image source={art.logo} style={box} fadeDuration={0} onLoad={artLoaded} />
        </Animated.View>
        <Animated.View style={[styles.abs, { opacity: v.bright }]}>
          <Image source={art.lit} style={box} fadeDuration={0} onLoad={artLoaded} />
        </Animated.View>
        <Animated.View style={[styles.abs, { opacity: v.turn }]}>
          <Image source={art.end} style={box} fadeDuration={0} onLoad={artLoaded} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/** The splash's first frame, still and opaque from its first render: HQ's cover while it isn't in front. */
export function SplashStill({ art }: { art: SplashArt }) {
  const box = useLogoBox(art);
  return (
    <View style={[styles.root, styles.still]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Glow />
      <View style={styles.stage}>
        <Image source={art.logo} style={box} fadeDuration={0} />
      </View>
    </View>
  );
}

function useLogoBox(art: SplashArt) {
  const { width, height } = useWindowDimensions();
  const { logo } = fit(width, height);
  return { width: art.width * logo, height: art.height * logo };
}

function Glow() {
  const { width, height } = useWindowDimensions();
  const { logo } = fit(width, height);
  return (
    <View style={styles.stage}>
      <View style={[styles.glow, { width: 510 * logo, height: 360 * logo }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // No zIndex: HQ's Cover, drawn after it, must stay on top.
  root: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: color.ground },
  still: { pointerEvents: 'none' },
  // Centres what's in it 48.58% of the way down, as on the board, whatever the window.
  stage: { position: 'absolute', top: 0, left: 0, right: 0, height: '97.16%', alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  glow: { position: 'absolute', backgroundImage: GLOW },
  bloom: { width: 2 * BLOOM_R, height: (2 * BLOOM_R) / BLOOM_RATIO },
});
