// Every sheet on a tablet (owner, 24 Dec 2026): a card in the middle, 520 wide and as tall as it needs up to the window,
// over the dimmed page. One place for all of them: src/app/_layout.tsx registers each sheet with `sheet` and wraps it in
// SheetCard, so a sheet's own screen never knows. The width rule is the window's (src/window.ts), so split view works.
import { alpha, role } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { Dimensions, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { goBack } from './rows';
import { color, space } from './theme';
import { layoutOf } from './window';

const WIDTH = 520;
const CORNER = 28;
const LEAST = 200; // while what's in it is on its way

// A see-through screen that fades, never slides: on Android a see-through slide shows both pages at once.
const CARD = { presentation: 'transparentModal', animation: 'fade', contentStyle: { backgroundColor: 'transparent' } } as const;

const isWide = (width: number) => layoutOf(width).layout !== 'phone';

// How each sheet opened, by its route's key: a card, or the phone's own sheet. It keeps that until it closes, as iOS can't
// change how a screen is presented once it's up; a rotate or a resize only changes how SheetCard lays it out.
// ponytail: a few bytes per sheet opened, kept until the app closes.
const asCard = new Map<string, boolean>();

/** A sheet's options: `phone`'s, or in a window 600 or wider the card's. */
export const sheet =
  <T extends object>(phone: T) =>
  ({ route: { key = '' } }: { route: { key?: string } }) => {
    if (!asCard.has(key)) asCard.set(key, isWide(Dimensions.get('window').width));
    return asCard.get(key) ? CARD : phone;
  };

/** Round every screen of the stack; only a sheet gets a card. `tall`: a list too long to measure, so its card fills the
 * window's height. `loose`: a tap on the dimmed page closes it. The views round `children` are the same at every size, so nothing typed is lost. */
export function SheetCard({ routeKey, short, tall, loose, children }: { routeKey: string; short: boolean; tall: boolean; loose: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const card = asCard.get(routeKey);
  // Not a sheet, or the phone's short one, which is as tall as what's in it and can't be wrapped in something that fills.
  if (card === undefined || (short && !card)) return children;
  // Opened on a phone's width and unfolded since: Android's opaque sheet draws the card over the plain ground; on iOS the
  // system's own page sheet is a card already.
  const framed = isWide(width) && (card || Platform.OS === 'android');
  const ios = Platform.OS === 'ios';
  return (
    <View
      onAccessibilityEscape={goBack}
      style={[
        styles.fill,
        framed && [styles.stage, { paddingTop: insets.top + space.big, paddingBottom: insets.bottom + space.big }],
        // A card made narrow: the phone's full page, on the ground, as its screen is see-through.
        card && !framed && { backgroundColor: color.ground, paddingTop: ios ? insets.top : 0 },
      ]}>
      {framed && <Pressable style={styles.scrim} onPress={loose ? goBack : undefined} accessible={false} importantForAccessibility="no" />}
      {/* Clear of the window's edges, so what's in a card has no safe area; Android's sheets add 8 to theirs, for the 24
          that iOS's keep at their top. */}
      <SafeAreaInsetsContext.Provider value={framed ? { top: ios ? 0 : space.big - space.small, bottom: 0, left: 0, right: 0 } : insets}>
        <View accessibilityViewIsModal={framed} style={framed ? [styles.card, tall && styles.tall] : styles.fill}>
          {children}
        </View>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  stage: { alignItems: 'center', justifyContent: 'center' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: alpha(role.shadow, 0.62) },
  card: {
    width: WIDTH,
    maxWidth: '100%',
    minHeight: LEAST,
    flexShrink: 1,
    overflow: 'hidden',
    borderCurve: 'continuous',
    borderRadius: CORNER,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.ground,
  },
  tall: { flexGrow: 1 },
});
