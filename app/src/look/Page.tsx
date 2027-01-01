// The page every redrawn screen stands in (APP53 S05): charcoal, its edges clear of the phone's own, scrolling, Back at the
// top left and what's `right` of it, and room for the bar at the foot. Once the page's own title has gone up under the top,
// it stands beside Back. A tab's page (`tab`) starts past the tabs on a tablet's left edge.
import { palette } from '@orbit/tokens';
import { router, useNavigation } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, type NativeScrollEvent, type NativeSyntheticEvent, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { barBottom } from '../tabBar';
import { color } from '../theme';
import { useLayout, useMove } from '../useLayout';
import { Round } from './Button';
import { time } from './motion';
import { edge as edges, fade, gap, TAP } from './sizes';
import { T } from './T';

/** Back to where they came from, or Home when a link opened this page. */
export const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Where things go on a page: how far down the top row is and where what's under it can start, the edges, and how far up
 * the bar stands. */
export function usePage(tab = false) {
  const insets = useSafeAreaInsets();
  const { width, rail, start, margin, columns } = useLayout();
  const row = insets.top + (rail ? gap.row : gap.hair);
  const foot = rail ? Math.max(insets.bottom + gap.part, 36) : barBottom(insets.bottom, Platform.OS === 'ios');
  const left = tab ? start : margin;
  return { width, rail, columns, left, right: margin, inner: width - left - margin, row, under: row + TAP, foot, bottom: insets.bottom };
}

/** `title` shows beside Back once the page is scrolled past `titleAt`. `edge`: another edge than the page's own, 12 or 36.
 * `over`: the page's own start, from the very top of the screen, as the Event photo is. `bar`: the bar, as `<Bar>`, with
 * `barRoom` its height. `stay`: no way back from here, by button or swipe, while money moves. `beside`: a fixed left
 * column, from 1000 wide. */
export function Page({ title, titleAt = 120, right, onBack = goBack, back = true, edge, over = false, tab = false, bar, barRoom = 64, stay = false, beside, onEnd, children }: {
  title?: string;
  titleAt?: number;
  right?: ReactNode;
  onBack?: () => void;
  back?: boolean;
  edge?: number;
  over?: boolean;
  tab?: boolean;
  bar?: ReactNode;
  barRoom?: number;
  stay?: boolean;
  beside?: { width: number; children: ReactNode };
  onEnd?: () => void;
  children: ReactNode;
}) {
  const p = usePage(tab);
  useStay(stay, onBack);
  const move = useMove();
  const [shown] = useState(() => new Animated.Value(0));
  const [passed, setPassed] = useState(false);
  const onScroll = ({ nativeEvent: n }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const now = n.contentOffset.y > titleAt;
    if (now !== passed) {
      setPassed(now);
      move(shown, now ? 1 : 0, time.change);
    }
    if (onEnd && n.layoutMeasurement.height + n.contentOffset.y >= n.contentSize.height - 400) onEnd();
  };
  const two = beside !== undefined && p.columns === 2;
  const side = edge ?? p.left;
  const topRow = back || right !== undefined || title !== undefined;
  return (
    <View style={styles.screen}>
      {two && <View style={[styles.beside, { left: p.left, top: over ? 0 : p.under + gap.block, width: beside.width }]}>{beside.children}</View>}
      <Animated.ScrollView
        style={two && { marginLeft: p.left + beside.width + gap.apart }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets // iPhone: a field is never under the keyboard
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: over ? 0 : topRow ? p.under + gap.block : p.row,
          paddingBottom: bar ? p.foot + barRoom + gap.apart : p.bottom + gap.apart,
          paddingLeft: over || two ? 0 : side,
          paddingRight: over ? 0 : (edge ?? p.right),
        }}>
        {beside !== undefined && !two && beside.children}
        {children}
      </Animated.ScrollView>
      {topRow && (
        <>
          <Animated.View style={[styles.cover, { height: p.under + 24, opacity: shown }]} />
          <View style={[styles.top, { top: p.row, left: tab ? p.left : Math.min(p.left, edges.tablet), right: p.right }]}>
            {back && !stay && <Round icon="back" label="Back" onPress={onBack} />}
            <Animated.View style={[styles.title, { opacity: shown }]} importantForAccessibility={passed ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!passed}>
              {title !== undefined && (
                <T size="name" line={1.12} numberOfLines={1} accessibilityRole="header">
                  {title}
                </T>
              )}
            </Animated.View>
            {right !== undefined && <View style={styles.right}>{right}</View>}
          </View>
        </>
      )}
      {bar}
    </View>
  );
}

// Android's back button does what Back does, and nothing at all while the page has to stay; then the iPhone's swipe is off too.
function useStay(stay: boolean, onBack: () => void) {
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !stay });
  }, [navigation, stay]);
  // Listened for once, and what it does kept fresh: the last to listen is asked first, and that has to be the bar's question.
  const now = useRef({ stay, onBack });
  useEffect(() => {
    now.current = { stay, onBack };
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const { stay: held, onBack: go } = now.current;
      if (!navigation.isFocused() || (!held && go === goBack)) return false; // the phone's own way back is right
      if (!held) go();
      return true;
    });
    return () => sub.remove();
  }, [navigation]);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  beside: { position: 'absolute', bottom: 0 },
  cover: { position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${palette.charcoal} 78%, ${fade(palette.charcoal, 1, 0, (t) => `${78 + t * 22}%`, 4)})` },
  top: { position: 'absolute', flexDirection: 'row', alignItems: 'center', minHeight: TAP, pointerEvents: 'box-none' },
  title: { flex: 1, paddingHorizontal: gap.row, pointerEvents: 'none' },
  right: { flexDirection: 'row', gap: gap.small },
});
