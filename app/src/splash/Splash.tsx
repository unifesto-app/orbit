import { useEffect, useRef } from 'react';
import { Image, type ImageSourcePropType, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { alpha, palette } from '@orbit/tokens';

import { color } from '../theme';
import { BLOOM_END, BLOOM_R, BLOOM_RATIO, bloomLayers, fit } from './motion';

// Baked by scripts/splash-art.cjs. The logo (Take 4) three ways: as it is, brighter, and in Charcoal; and the light.
const LOGO: ImageSourcePropType = require('../../assets/splash/logo.png');
const LOGO_LIT: ImageSourcePropType = require('../../assets/splash/logo-lit.png');
const LOGO_INK: ImageSourcePropType = require('../../assets/splash/logo-ink.png');
const LOGO_RATIO = 1325.4 / 3981.8;
const NEAR: ImageSourcePropType = require('../../assets/splash/bloom-near.png');
const FAR: ImageSourcePropType = require('../../assets/splash/bloom-far.png');
const ART = 5; // the images above, all loaded before the light sets off
/** Unusual Studios' silver wordmark, the centred one (Unusual Studios/public/wordmark-original.webp), at 300 x 96. */
const STUDIO: ImageSourcePropType = require('../../assets/splash/unusual-studios.png');

/** The lit room: the logo's ramp from Pearl at the word to Indigo at the corners, in shares of the window so it fills
 * any. As RAMP in scripts/splash-art.cjs. */
const ROOM = `radial-gradient(ellipse 84.6% 52.1% at 50% 48.58%, ${palette.pearl} 0%, #c5bee7 16%, ${palette.lilac} 24%, ${palette.iris} 58%, #655996 84%, ${palette.indigo} 100%)`;
/** The faint glow behind the word before the light. */
const GLOW = `radial-gradient(closest-side, ${alpha(palette.iris, 0.24)}, ${alpha(palette.indigo, 0.08)} 60%, ${alpha(palette.indigo, 0)})`;

/** The whole intro, and the fade off Home after it. */
const INTRO_MS = 3000;
const EXIT_MS = 350;
const SPREAD = Easing.bezier(0.33, 0, 0.2, 1);
const EASE_OUT = Easing.bezier(0, 0, 0.58, 1);
const EASE_IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);

/** On screen at least this long from mount, even if the app is ready at once. */
const HOLD_MS = 2600;
/** Never stuck: leave by this time even if the app never says it is ready. */
const CAP_MS = 30000;
/** Home mounts under the splash once the app is ready; the intro waits this long after that, so Home's first render
 * and the art's loading are done before anything moves (React commits pause Reanimated's updates: "some lag and stuck
 * there", owner, 19 Nov 2026). Till then the splash is still: the logo on the launch screen's Charcoal. */
const SETTLE_MS = 450;
/** Start by this time whatever: the art (bundled, but read over the network from Metro in a dev build) or the
 * app being slow to be ready never leaves a still screen. */
const START_CAP_MS = 2000;
/** The JS fallback finishes the handover this long after the exit's own end, if its callback was lost. */
const FALLBACK_MS = 2000;

/**
 * The launch splash, over Home: "smooth bloom" (owner, 23 Dec 2026, in place of the rings and symbols). On Charcoal
 * with a faint glow, the logo's light blooms out as a soft ellipse, no edge to see, and lifts the whole screen to the
 * logo's ramp. The letters brighten as it gathers, then turn Charcoal; Unusual Studios' mark turns when the light gets
 * there. It plays once and rests, lit, until the app is ready, then fades away over Home.
 *
 * Kept light: no SVG (Android paints each one into a bitmap on the main thread), only images and gradients that move by
 * transform and opacity on the UI thread, and nothing at all once the intro is over.
 *
 * `ready`: the app can show Home (fonts today; auth later). `onLeave`: mount Home under it now. `onDone`: it has left.
 */
export function Splash({ ready, onLeave, onDone }: { ready: boolean; onLeave: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { logo, scale } = fit(width, height);
  // With reduced motion it goes straight to its lit end when it would have set off, and leaves with no fade.
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  const light = useSharedValue(0); // the bloom's radius, in the board's points
  const bright = useSharedValue(0); // the letters brightening, 1 at their brightest
  const ink = useSharedValue(0); // the letters turning Charcoal
  const studio = useSharedValue(0); // Unusual Studios' mark turning Charcoal
  const shown = useSharedValue(1);
  const live = useRef({ alive: true, started: false, art: 0, settled: false, introDone: false, held: false, ready, home: ready, exiting: false, done: false });
  const done = useRef(onDone);
  const leave = useRef(onLeave);
  useEffect(() => {
    done.current = onDone;
    leave.current = onLeave;
  }, [onDone, onLeave]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const finish = () => {
    const l = live.current;
    if (l.done) return;
    l.done = true;
    done.current();
  };

  const startExit = () => {
    const l = live.current;
    if (l.exiting) return;
    l.exiting = true;
    // Home is already under it once the app was ready; only when the cap got here first is it mounted now. Telling the
    // layout anyway would re-render the app's whole navigator just as the fade sets off.
    if (!l.home) leave.current();
    // Armed first, so even a throw below can't leave the splash up: if the UI thread's callback is lost.
    later(EXIT_MS + FALLBACK_MS, finish);
    shown.value = withTiming(0, { duration: EXIT_MS }, (ok) => {
      if (ok) scheduleOnRN(finish);
    });
  };

  // Leaves once the intro has played, the hold is up and the app is ready (or the cap is hit).
  const tick = () => {
    const l = live.current;
    if (l.introDone && l.held && l.ready) startExit();
  };

  const start = () => {
    const l = live.current;
    if (l.started || !l.alive) return; // a load finishing after unmount starts nothing
    l.started = true;
    const introDone = () => {
      l.introDone = true;
      tick();
    };
    if (reducedRef.current) {
      light.value = BLOOM_END; // lit at once, and still
      ink.value = 1;
      studio.value = 1;
      introDone();
      return;
    }
    // The approved board's keyframes, all set off in the same call.
    light.value = withSequence(withTiming(60, { duration: 360, easing: SPREAD }), withTiming(BLOOM_END, { duration: 2640, easing: SPREAD }));
    bright.value = withSequence(
      withTiming(1, { duration: 420, easing: EASE_OUT }),
      withTiming(0.29, { duration: 480, easing: EASE_OUT }),
      withTiming(0, { duration: 2100, easing: EASE_OUT }),
    );
    ink.value = withDelay(480, withTiming(1, { duration: 900, easing: EASE_IN_OUT }));
    studio.value = withDelay(1020, withTiming(1, { duration: 840, easing: EASE_IN_OUT }));
    later(INTRO_MS, introDone);
  };

  // Starts once the art has loaded and Home has settled under it.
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
    later(CAP_MS, () => {
      l.ready = true;
      tick();
    });
    // The last word: whatever happened above, the splash is gone by now.
    later(CAP_MS + EXIT_MS + FALLBACK_MS, finish);
    const pending = timers.current;
    return () => {
      l.alive = false;
      pending.forEach(clearTimeout);
    };
    // Runs once: the clocks and timers belong to this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const l = live.current;
    l.ready = ready;
    l.home = ready; // the layout mounts Home as soon as it's ready
    if (!ready) return;
    // Home mounts in this same commit; give its first render time to land before anything moves.
    if (!l.settled)
      later(SETTLE_MS, () => {
        l.settled = true;
        if (l.art >= ART) start();
      });
    // Ready only after the intro (very slow fonts): Home's first render gets its time before the fade too.
    if (l.introDone) later(SETTLE_MS, tick);
    else tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const shownStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const bloomStyle = useAnimatedStyle(() => ({ transform: [{ scale: Math.max((light.value * scale) / BLOOM_R, 0.001) }] }));
  const nearStyle = useAnimatedStyle(() => ({ opacity: bloomLayers(light.value)[0] }));
  const farStyle = useAnimatedStyle(() => ({ opacity: bloomLayers(light.value)[1] }));
  const roomStyle = useAnimatedStyle(() => ({ opacity: bloomLayers(light.value)[2] }));
  const brightStyle = useAnimatedStyle(() => ({ opacity: bright.value }));
  const inkStyle = useAnimatedStyle(() => ({ opacity: ink.value }));
  const studioStyle = useAnimatedStyle(() => ({ opacity: 0.82 * studio.value }));

  const word = { width: logo, height: logo * LOGO_RATIO };
  const glow = { width: logo * 2.125, height: logo * 1.5 };
  const mark = [styles.studio, { bottom: insets.bottom + 24 }];
  // fadeDuration: Android fades an image in by default, and these are the first frame. needsOffscreenAlphaCompositing:
  // without it Android fades each layer on its own, and the Charcoal shows through the light on the way out.
  return (
    <Animated.View style={[styles.root, shownStyle]} needsOffscreenAlphaCompositing accessible accessibilityRole="image" accessibilityLabel="Orbit">
      <View style={styles.stage}>
        <View style={[styles.abs, glow, styles.glow]} />
      </View>
      <View style={[mark, styles.quiet]}>
        <Image source={STUDIO} style={styles.studioArt} fadeDuration={0} />
      </View>
      <View style={styles.stage}>
        <Animated.View style={[styles.abs, styles.bloom, bloomStyle]}>
          <Animated.View style={[styles.abs, nearStyle]}>
            <Image source={NEAR} style={styles.bloom} fadeDuration={0} onLoad={artLoaded} />
          </Animated.View>
          <Animated.View style={[styles.abs, farStyle]}>
            <Image source={FAR} style={styles.bloom} fadeDuration={0} onLoad={artLoaded} />
          </Animated.View>
        </Animated.View>
      </View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.room, roomStyle]} />
      <View style={styles.stage}>
        <Image source={LOGO} style={[styles.abs, word]} fadeDuration={0} onLoad={artLoaded} />
        <Animated.View style={[styles.abs, brightStyle]}>
          <Image source={LOGO_LIT} style={word} fadeDuration={0} onLoad={artLoaded} />
        </Animated.View>
        <Animated.View style={[styles.abs, inkStyle]}>
          <Image source={LOGO_INK} style={word} fadeDuration={0} onLoad={artLoaded} />
        </Animated.View>
      </View>
      <Animated.View style={[mark, studioStyle]}>
        <Image source={STUDIO} style={styles.studioArt} tintColor={color.ground} fadeDuration={0} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Above Home until it removes itself.
  root: { ...StyleSheet.absoluteFill, zIndex: 2000, elevation: 2000, overflow: 'hidden', backgroundColor: color.ground },
  // Centres what's in it on the word, 48.58% of the way down as on the board, whatever the window.
  stage: { position: 'absolute', top: 0, left: 0, right: 0, height: '97.16%', alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  glow: { backgroundImage: GLOW },
  bloom: { width: 2 * BLOOM_R, height: (2 * BLOOM_R) / BLOOM_RATIO },
  room: { backgroundImage: ROOM },
  // Unusual Studios, small and centred at the foot, above the bottom safe area (owner, 25 Nov 2026).
  studio: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  quiet: { opacity: 0.6 },
  studioArt: { width: 60, height: 19.2 }, // both sides: Image takes a side left out from the art's own 300 x 96
});
