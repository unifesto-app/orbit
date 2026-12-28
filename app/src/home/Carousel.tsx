import { alpha } from '@orbit/tokens';
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  type ImageSourcePropType,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';

import { DARK_TINT, Glass, useAccessibility } from '../glass';
import { Figures } from '../rows';
import { color, font, groundAt, stoneAt } from '../theme';

export type CarouselSlide = {
  key: string;
  image: ImageSourcePropType;
  edge: string;
  label: string;
  action?: string; // the pill's label; no pill without one
  href?: string; // the event or host page the slide opens; a still poster without one
  mark?: string; // "Promoted" on a paid slide, so the boost is never hidden, and "21+": the only words allowed over a poster
};

// ponytail: the owner set no timing; 5 s, pause while touched, loop, off under Reduce Motion or a screen reader
// are the proposed defaults.
const ADVANCE_MS = 5000;
const DISSOLVE = 24; // how far the flat colour above a poster runs into it: more would tint art near its top
const PEEK_GAP = 16; // between a tablet's open poster and the neighbours peeking either side
const PEEK_DIM = 0.55; // those neighbours' opacity

// Home's slide on the phone, over its poster: the header's wash (50% at the top, 30% where the poster starts, clear 38px
// below) and the pill's shade (35% at the bottom; none with no pill), and under them the poster's top-row colour, solid
// down to the poster and gone DISSOLVE px into it. `edge` is #rrggbb. A CSS gradient, not an Svg: on Android each Svg is
// painted into a bitmap its own size on the main thread, for every slide.
const shade = (edge: string, top: number, height: number, pill: boolean) => {
  const at = (y: number) => `${(y / height) * 100}%`;
  const wash = `linear-gradient(180deg, ${groundAt(0.5)} 0%, ${groundAt(0.3)} ${at(top)}, ${groundAt(0)} ${at(top + 38)}, ${groundAt(0)} 68%, ${groundAt(pill ? 0.35 : 0)} 100%)`;
  return `${wash}, linear-gradient(180deg, ${alpha(edge, 1)} 0%, ${alpha(edge, 1)} ${at(top)}, ${alpha(edge, 0)} ${at(top + DISSOLVE)}, ${alpha(edge, 0)} 100%)`;
};

// Home's carousel (owner's calls, 15 Nov 2026): each slide is a 4:3 poster edge to edge, its top at the header's
// bottom (`top`), with the poster's own top-edge colour flat above it (owner, 24 Dec 2026, on both platforms; it was a
// blurred copy on iOS), so it reads as running to the top. A light wash behind the header keeps it readable; one small
// pill on the tab bar's dark glass centred at the bottom, no text on the poster.
// `tablet` (owner, 24 Dec 2026): a whole poster `poster` wide with its corners rounded, `left` in from the window's
// edge, the open slide's colour a band behind the top of the page, from edge to edge. With `peek` the strip runs the
// window's width and the neighbours show either side; without, it's just the poster, for a column beside it.
export function Carousel({
  slides,
  top,
  tablet,
}: {
  slides: CarouselSlide[];
  top: number;
  tablet?: { poster: number; left: number; peek: boolean };
}) {
  const { width: windowWidth } = useWindowDimensions();
  const width = tablet?.poster ?? windowWidth; // a poster's
  const posterHeight = (width * 3) / 4;
  const height = tablet ? posterHeight : top + posterHeight; // a slide's
  const peek = !!tablet?.peek;
  const gap = peek ? PEEK_GAP : 0;
  const lead = peek ? tablet!.left : 0; // before the first poster in the strip
  const stage = peek ? windowWidth : width; // the strip's
  const step = width + gap; // from one slide to the next

  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const [x] = useState(() => new Animated.Value(0)); // the strip's scroll, for a tablet's band and its dimmed neighbours
  const [index, setIndex] = useState(0);
  // A rotate or a resize changes `step`. The slide stays: scrolls are read only once the strip has been put back on it at
  // its new size (onContentSizeChange), and the timer reads the step when it pages, so it goes on.
  const slide = useRef(0);
  const settled = useRef(step);
  const stepNow = useRef(step);
  useEffect(() => {
    stepNow.current = step;
  }, [step]);
  // A press and a drag are tracked apart: Android cancels the touch once the scroll takes over the gesture.
  const [touching, setTouching] = useState(false);
  const [dragging, setDragging] = useState(false);
  const reduceMotion = useAccessibility('reduceMotionChanged');
  const screenReader = useAccessibility('screenReaderChanged');
  const auto = slides.length > 1 && !reduceMotion && !screenReader;
  const active = Math.min(index, Math.max(0, slides.length - 1));

  // One timer per slide: fill the active dot, then page on. Swipes and this both move `index` through onScroll.
  useEffect(() => {
    if (!auto || touching || dragging) return;
    progress.setValue(0);
    const fill = Animated.timing(progress, {
      toValue: 1,
      duration: ADVANCE_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    fill.start(({ finished }) => {
      if (finished)
        scroller.current?.scrollTo({
          x: ((active + 1) % slides.length) * stepNow.current,
          animated: true,
        });
    });
    return () => fill.stop();
  }, [auto, touching, dragging, active, slides.length, progress]);

  if (slides.length === 0) return null;

  const poster = (s: CarouselSlide) => (
    <Image
      source={s.image}
      resizeMode="cover"
      style={{ position: 'absolute', top: tablet ? 0 : top, width, height: posterHeight }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={s.label}
    />
  );
  // Over slide i: 1 when it's open, `off` a slide away.
  const near = (i: number, off: number) =>
    x.interpolate({ inputRange: [(i - 1) * step, i * step, (i + 1) * step], outputRange: [off, 1, off], extrapolate: 'clamp' });
  // The last poster before the first and the first after the last, so a neighbour always peeks. Only drawn, never paged to.
  const ends = peek && slides.length > 1 ? [{ s: slides[slides.length - 1]!, at: -1 }, { s: slides[0]!, at: slides.length }] : [];

  return (
    <View style={tablet && { width: stage, paddingTop: top }}>
      {tablet &&
        slides.map((s, i) => (
          <Animated.View
            key={s.key}
            style={[
              styles.layer,
              {
                left: peek ? 0 : -tablet.left,
                width: windowWidth,
                height: top + posterHeight * 0.9,
                opacity: near(i, 0),
                backgroundImage: `linear-gradient(180deg, ${s.edge} 0%, ${alpha(s.edge, 0.7)} 55%, ${alpha(s.edge, 0)} 100%)`,
              },
            ]}
          />
        ))}
      <View style={[styles.clip, tablet && (peek ? styles.open : styles.poster), { height }]}>
        <Animated.ScrollView
          ref={scroller}
          horizontal
          pagingEnabled={!peek}
          {...(peek && { snapToInterval: step, decelerationRate: 'fast' as const, disableIntervalMomentum: true })}
          scrollEnabled={slides.length > 1}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingLeft: lead, paddingRight: stage - lead - width, gap }}
          onContentSizeChange={() => {
            settled.current = step;
            scroller.current?.scrollTo({ x: slide.current * step, animated: false });
          }}
          scrollEventThrottle={16}
          // eslint-disable-next-line react-hooks/refs -- the listener reads them on a scroll, never in render
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
            useNativeDriver: true,
            listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
              if (settled.current !== step) return;
              slide.current = Math.max(0, Math.min(slides.length - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
              setIndex(slide.current);
            },
          })}
          onTouchStart={() => setTouching(true)}
          onTouchEnd={() => setTouching(false)}
          onTouchCancel={() => setTouching(false)}
          onScrollBeginDrag={() => setDragging(true)}
          onScrollEndDrag={() => setDragging(false)}
          onMomentumScrollEnd={() => setDragging(false)}>
          {/* `edge` fills in while the image loads, and on the phone's Home stays above the poster. */}
          {slides.map((s, i) => (
            <Animated.View key={s.key} style={[{ width, height, backgroundColor: s.edge }, tablet && styles.poster, peek && { opacity: near(i, PEEK_DIM) }]}>
              {poster(s)}
              {!tablet && <View style={[styles.layer, { width, height, backgroundImage: shade(s.edge, top, height, !!s.action) }]} />}
            </Animated.View>
          ))}
          {ends.map(({ s, at }) => (
            <View key={at} aria-hidden style={[styles.layer, styles.poster, { left: lead + at * step, width, height, backgroundColor: s.edge, opacity: PEEK_DIM }]}>
              {poster(s)}
            </View>
          ))}
        </Animated.ScrollView>
        {/* The app's frosted glass (src/glass.tsx). Only the pill opens the page, never the poster (owner, 15 Nov
          2026: "in home carousel, only the button should work"); a swipe that starts on it doesn't page. */}
        <View style={[styles.over, { left: lead, width }]}>
          {slides[active].action && (
            <Pressable
              style={[styles.pill, tablet && styles.tabletPill]}
              disabled={!slides[active].href}
              onPress={() => router.push(slides[active].href!)}
              accessibilityRole={slides[active].href ? 'button' : undefined}
              hitSlop={6}>
              <Glass style={[styles.pillGlass, tablet && styles.tabletPillGlass]} tint={DARK_TINT}>
                <Text style={[styles.pillText, tablet && styles.tabletPillText]}>{slides[active].action}</Text>
              </Glass>
            </Pressable>
          )}
          {/* A paid slide says so, small on the glass at the bottom left, level with the pill (owner, 19 Nov 2026). */}
          {slides[active].mark && (
            <Glass style={[styles.mark, tablet && styles.tabletMark]} tint={DARK_TINT}>
              <Text style={styles.markText}><Figures text={slides[active].mark} /></Text>
            </Glass>
          )}
        </View>
      </View>

      {slides.length > 1 && (
        <View style={[styles.dots, tablet && styles.tabletDots, { marginLeft: lead, width }]} accessible accessibilityLabel={`Slide ${active + 1} of ${slides.length}`}>
          {slides.map((s, i) =>
            i === active ? (
              <View key={s.key} style={styles.active}>
                <Animated.View style={[styles.fill, auto && { transform: [{ scaleX: progress }] }]} />
              </View>
            ) : (
              <View key={s.key} style={styles.dot} />
            ),
          )}
        </View>
      )}
    </View>
  );
}

// The posters' corners (owner, 24 Dec 2026): the phone's at the bottom, all four on a tablet.
const CORNER = 16;

const styles = StyleSheet.create({
  clip: { borderCurve: 'continuous', borderBottomLeftRadius: CORNER, borderBottomRightRadius: CORNER, overflow: 'hidden' },
  open: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  poster: { borderCurve: 'continuous', borderRadius: CORNER, overflow: 'hidden' },
  over: { position: 'absolute', bottom: 0, top: 0, justifyContent: 'flex-end', pointerEvents: 'box-none' },
  layer: { position: 'absolute', top: 0, left: 0, pointerEvents: 'none' },
  // Centred on the slide (owner, 15 Nov 2026: "in carousel, make the button center").
  pill: { alignSelf: 'center', marginBottom: 12 },
  tabletPill: { marginBottom: 16 },
  // Fully round (owner: "rounded view ticket and view events and book ticket").
  pillGlass: { height: 36, paddingHorizontal: 16, borderCurve: 'continuous', borderRadius: 18, justifyContent: 'center' },
  tabletPillGlass: { height: 44, paddingHorizontal: 20, borderRadius: 22 },
  pillText: { fontFamily: font.title, fontSize: 14, color: color.text },
  tabletPillText: { fontSize: 15 },
  // Centred on the pill's height: 24 tall.
  mark: { position: 'absolute', left: 20, bottom: 18, height: 24, paddingHorizontal: 10, borderCurve: 'continuous', borderRadius: 12, justifyContent: 'center', pointerEvents: 'none' },
  tabletMark: { bottom: 26 },
  markText: { fontFamily: font.medium, fontSize: 11, color: color.text },
  dots: { marginTop: 12, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  tabletDots: { marginTop: 16 },
  dot: {
    width: 6,
    height: 6,
    borderCurve: 'continuous', borderRadius: 3,
    backgroundColor: stoneAt(0.3),
  },
  active: {
    width: 18,
    height: 6,
    borderCurve: 'continuous', borderRadius: 3,
    backgroundColor: stoneAt(0.3),
    overflow: 'hidden',
  },
  // Scaled from the left on the native thread while the slide's time runs.
  fill: {
    width: 18,
    height: 6,
    backgroundColor: color.accent,
    transformOrigin: 'left',
  },
});
