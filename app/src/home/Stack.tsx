// Home's stack (APP54 S14): passes one behind another. A swipe is a paging scroll, so it follows the finger: the front pass
// goes with it, and the ones behind are held where they stand by the same scroll and come forward as it goes. Next does the
// same with a tap. With less motion Next swaps them with no slide. It's moved by the phone itself, never by React.
import { Children, type ComponentRef, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, type NativeScrollEvent, type NativeSyntheticEvent, StyleSheet, View } from 'react-native';

import { NextPass } from '../look/Pass';
import { corner, edge, type Tone, tone } from '../look/sizes';
import { useLessMotion } from '../useLayout';
import { behind } from './passes';

const BACK = 20; // how far the two behind stand out over the front one
const SIDE = edge.pass; // round it, so its shadow shows and it goes off past the screen's edge

/** The passes are its children, one for each of `items`: `on` is its colour, all that's seen of it till it comes forward, and
 * `says` what a screen reader hears when it does. */
export function Stack({ items, width, height, children }: { items: readonly { key: string; on: Tone; says: string }[]; width: number; height: number; children: ReactNode }) {
  const still = useLessMotion();
  const page = width + 2 * SIDE;
  const [x] = useState(() => new Animated.Value(0));
  const pager = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const count = items.length;
  // The front one is known by its key, so one that's added or gone before it never changes what they're looking at; when
  // it's the one that's gone, the next takes its place.
  const [front, setFront] = useState<{ i: number; key?: string }>({ i: 0, key: items[0]?.key });
  const found = items.findIndex((p) => p.key === front.key);
  const now = found >= 0 ? found : Math.min(front.i, count - 1);
  // Set while rendering, as React suggests for state that follows a prop: the one in its place is the one to keep from here.
  if (found < 0 && items[now] && front.key !== items[now].key) setFront({ i: now, key: items[now].key });
  const keys = items.map((p) => p.key).join(' ');
  const order = useRef(items);
  useEffect(() => {
    order.current = items;
  });
  const passes = Children.toArray(children);

  // Other passes than before, or another width: the same pass, where it is now.
  useEffect(() => {
    pager.current?.scrollTo({ x: now * page, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a swipe changes `now` too, and has already gone there
  }, [keys, page]);

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
        useNativeDriver: true,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const i = Math.max(0, Math.round(e.nativeEvent.contentOffset.x / page));
          setFront((was) => (was.i === i && was.key === order.current[i]?.key ? was : { i, key: order.current[i]?.key }));
        },
      }),
    [page, x],
  );
  const go = (to: number) => {
    pager.current?.scrollTo({ x: to * page, animated: !still && to > now });
    AccessibilityInfo.announceForAccessibility(items[to]!.says);
  };
  return (
    // Isolated: the passes' order over one another is theirs alone, and never puts one over something else on the page.
    <View style={{ height: height + BACK, marginHorizontal: -SIDE, isolation: 'isolate' }}>
      <Animated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        scrollEnabled={count > 1}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        removeClippedSubviews={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ width: count * page }}>
        {items.map(({ key, on }, i) => {
          const near = i >= now - 1 && i <= now + 3; // the rest are only the room they take
          return (
            <View key={key} style={{ width: page, zIndex: count - i }} importantForAccessibility={i === now ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={i !== now}>
              {near && (
                <Animated.View style={[styles.place, place(x, i, page, width)]}>
                  <NextPass.Provider value={count > 1 ? () => go(i + 1 < count ? i + 1 : 0) : undefined}>{passes[i]}</NextPass.Provider>
                  {i > 0 && <Animated.View style={[StyleSheet.absoluteFill, styles.veil, { backgroundColor: tone[on].fill, opacity: x.interpolate({ inputRange: [(i - 1) * page, i * page], outputRange: [1, 0], extrapolate: 'clamp' }) }]} />}
                </Animated.View>
              )}
            </View>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

// Where pass `i` stands for how far the pager has gone: held in place till it's the front one, a step up and in for each
// pass before it, and then it goes with the page.
function place(x: Animated.Value, i: number, page: number, width: number) {
  const steps = [3, 2, 1, 0].map((d) => ({ at: (i - d) * page, ...behind(d, width) }));
  const of = (k: 'up' | 'scale' | 'seen') => x.interpolate({ inputRange: steps.map((s) => s.at), outputRange: steps.map((s) => s[k]), extrapolate: 'clamp' });
  return {
    opacity: of('seen'),
    transform: [{ translateX: x.interpolate({ inputRange: [(i - 1) * page, i * page], outputRange: [-page, 0], extrapolateRight: 'clamp' as const }) }, { translateY: of('up') }, { scale: of('scale') }],
  };
}

const styles = StyleSheet.create({
  place: { marginTop: BACK, marginHorizontal: SIDE, transformOrigin: 'top' },
  veil: { borderRadius: corner.pass, borderCurve: 'continuous', pointerEvents: 'none' },
});
