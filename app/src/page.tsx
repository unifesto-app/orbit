// What the pushed pages share (owner, 24 Dec 2026): the event and host pages' poster or banner, whole and sharp, the open
// poster's colour behind the top of a tablet's page, and where a tablet's page starts; and the inbox's and inRoom's page.
import { alpha } from '@orbit/tokens';
import { type ReactNode, useState } from 'react';
import { Animated, Image, type ImageSourcePropType, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackBar, TOP } from './rows';
import { color, darkInkOn, space } from './theme';
import { useLayout } from './useLayout';

export const PAGE_TOP = TOP + space.big; // a tablet page's start, under the back bar, after the top safe area
export const GUTTER = 48; // between landscape's fixed column and what scrolls beside it
const BAND = 420;
const CORNER = 16;
const END = 400; // how near the end a list reads its next page

/** A column down the middle of a tablet's page, its own margins inside it; on the phone, the whole width. */
export const COLUMN = { width: '100%', maxWidth: 720, alignSelf: 'center' } as const;

/** A page with its title in the bar beside Back, `bar` at the bar's right, and what's in it in COLUMN, as tall as the
 * screen at least, so an empty page can centre its words. `refresh`: pull to refresh; `onEnd`: the end is near. */
export function ColumnPage({
  title,
  bar,
  refresh,
  onEnd,
  children,
}: {
  title: string;
  bar?: ReactNode;
  refresh?: { refreshing: boolean; onRefresh: () => void };
  onEnd?: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { layout } = useLayout();
  const top = insets.top + (layout === 'phone' ? TOP + space.small : PAGE_TOP);
  const [scrollY] = useState(() => new Animated.Value(0));
  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets // iOS: the keyboard never covers a field or the button under it
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: true,
          listener: onEnd
            ? ({ nativeEvent: n }: { nativeEvent: { layoutMeasurement: { height: number }; contentOffset: { y: number }; contentSize: { height: number } } }) =>
                n.layoutMeasurement.height + n.contentOffset.y >= n.contentSize.height - END && onEnd()
            : undefined,
        })}
        refreshControl={refresh && <RefreshControl {...refresh} tintColor={color.secondary} progressViewOffset={top} />}
        contentContainerStyle={{ flexGrow: 1, paddingTop: top, paddingBottom: insets.bottom + space.big }}>
        <View style={[COLUMN, styles.tall]}>{children}</View>
      </Animated.ScrollView>
      <BackBar scrollY={scrollY} dark title={title}>
        {bar}
      </BackBar>
    </View>
  );
}

/** A poster (4:3, or 3:4 with `tall`) `width` wide, never cropped: from the very top edge to edge on the phone, `rounded`
 * on a tablet. `edge`, its colour, fills in while it loads. */
export function PagePoster({ source, edge, label, width, tall = false, rounded }: { source: ImageSourcePropType; edge: string; label: string; width: number; tall?: boolean; rounded: boolean }) {
  return (
    <Image
      source={source}
      resizeMode="cover"
      style={[{ width, height: tall ? (width * 4) / 3 : (width * 3) / 4, backgroundColor: edge }, rounded && styles.rounded]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    />
  );
}

/** A tablet's: the poster's colour (#rrggbb) from the top of the page, gone by 420, as behind Home's carousel. The title
 * is over it, so a colour too bright for Stone text is only a hint. */
export function Band({ edge }: { edge: string }) {
  const full = darkInkOn(edge) ? 0.25 : 1;
  return <View style={[styles.band, { backgroundImage: `linear-gradient(180deg, ${alpha(edge, full)} 0%, ${alpha(edge, 0.7 * full)} 55%, ${alpha(edge, 0)} 100%)` }]} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  tall: { flexGrow: 1 },
  rounded: { borderCurve: 'continuous', borderRadius: CORNER },
  band: { position: 'absolute', top: 0, left: 0, right: 0, height: BAND, pointerEvents: 'none' },
});
