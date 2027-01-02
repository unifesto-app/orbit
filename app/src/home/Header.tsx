// Home's header (APP54 S14): where it's showing, the bell or Sign in, and Account, which opens signed
// out too (not-as-drawn.md). It stays over the page as that goes under it.
// The city folds away with the tab bar. With no place set, the place is the one bright thing there is to tap.
import { alpha, palette } from '@orbit/tokens';
import { router } from 'expo-router';
import { Animated, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Glass } from '../glass';
import { Icon } from '../icons';
import { useUnread } from '../inboxStore';
import { useOpenLocation } from '../location/open';
import { Button, Round } from '../look/Button';
import { SOLID, useSeeThrough } from '../look/Panel';
import { fade, gap, grownBy, TAP } from '../look/sizes';
import { T } from '../look/T';
import { usePlace } from '../place';
import { needsAccount } from '../session';
import { useTabBarSmall } from '../tabBar';
import { color } from '../theme';
import { useLayout } from '../useLayout';
import type { Place } from './layout';
import { placeRoom } from './words';

const LARGE = 56; // what's tapped here, with large text

/** How tall it is for how large the words are. */
export const headerHeight = (fontScale: number) => TAP + Math.round((LARGE - TAP) * grownBy(fontScale));

/** `top`, `left` and `right` are where it stands. `under`: what the page has scrolled by, 0 to 1, for the dark behind it.
 * `covered`: something's open over it. */
export function Header({ signedIn, initial, top, left, right, under, covered }: { signedIn: boolean; initial?: string; top: number; left: number; right: number; under: Animated.AnimatedInterpolation<number>; covered: boolean }) {
  const { fontScale } = useWindowDimensions();
  const size = headerHeight(fontScale);
  return (
    <>
      <Animated.View style={[styles.cover, { height: top + size + 16, opacity: under }]} />
      <View style={[styles.header, { top, left, right, minHeight: size }]} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}>
        <Where signedIn={signedIn} />
        <View style={styles.right}>
          {signedIn ? <Bell size={size} /> : <Button label="Sign in" onPress={() => needsAccount()} />}
          <Round label="Account" size={size} onPress={() => router.push('/account')} icon={initial ? undefined : 'person'}>
            <T strong line={1.2} ink={palette.stone}>
              {initial}
            </T>
          </Round>
        </View>
      </View>
    </>
  );
}

function Where({ signedIn }: { signedIn: boolean }) {
  const place = usePlace(); // at once, ahead of the page: the panel goes back into it, saying the new one
  const { width, fontScale } = useWindowDimensions();
  const { rail } = useLayout();
  const small = useTabBarSmall();
  const clear = useSeeThrough();
  const room = signedIn ? 'all' : placeRoom(width, grownBy(fontScale));
  const fill = (p: Place | null) => (p ? (clear ? alpha(palette.charcoal, 0.8) : SOLID) : alpha(palette.pearl, 0.94));
  // How far over it the panel stands, as each of its boards has it.
  const lift = rail ? 12 : Platform.OS === 'android' ? 0 : width > 440 ? 4 : 8;
  const { at, open } = useOpenLocation(lift, (p) => ({ fill: fill(p), body: <Face place={p} room={room} small={small} /> }));
  return (
    <Pressable
      ref={at}
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={place ? `Location: ${[place.area, place.city].filter(Boolean).join(', ')}. Change location` : 'Set location. Showing everywhere'}
      style={({ pressed }) => [styles.shrink, pressed && styles.pressed]}>
      <Glass tint={fill(place)} style={styles.button}>
        <Face place={place} room={room} small={small} />
      </Glass>
    </Pressable>
  );
}

// What's in the place button, which the panel that grows from it starts and ends as.
function Face({ place, room, small }: { place: Place | null; room: ReturnType<typeof placeRoom>; small: boolean }) {
  const ink = place ? palette.pearl : palette.ink;
  const city = place ? place.city : room === 'all' ? 'Showing everywhere' : 'Everywhere';
  return (
    <View style={[styles.place, room === 'words' && styles.words]}>
      {room !== 'words' && <Icon name="pin" size={20} color={place ? palette.lilac : palette.ink} />}
      <View style={styles.shrink}>
        <View style={styles.area}>
          <T strong line={1.1} ink={ink} numberOfLines={1} style={styles.shrink}>
            {place ? place.area : 'Set location'}
          </T>
          {(!!place || room !== 'words') && <Icon name="caretDown" size={12} color={place ? color.secondary : palette.ink} />}
        </View>
        {!small && !!city && (
          <T size="small" line={1.15} ink={place ? color.secondary : alpha(palette.ink, 0.78)} numberOfLines={1}>
            {city}
          </T>
        )}
      </View>
    </View>
  );
}

function Bell({ size }: { size: number }) {
  const unread = useUnread();
  return (
    <View>
      <Round icon="bell" size={size} label={unread ? 'Notifications, new' : 'Notifications'} onPress={() => router.push('/inbox')} />
      {unread && <View style={styles.unread} />}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute', left: 0, right: 0, top: 0, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${palette.charcoal} 86%, ${fade(palette.charcoal, 1, 0, (t) => `${86 + t * 14}%`, 4)})` },
  header: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.row, pointerEvents: 'box-none' },
  right: { flexDirection: 'row', alignItems: 'center', gap: gap.small, flexShrink: 0 },
  button: { minHeight: TAP, borderRadius: TAP / 2, justifyContent: 'center' },
  place: { paddingVertical: 4, paddingLeft: 10, paddingRight: gap.part, flexDirection: 'row', alignItems: 'center', gap: gap.small },
  words: { paddingLeft: gap.row, paddingRight: gap.row },
  shrink: { flexShrink: 1 },
  area: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unread: { position: 'absolute', right: 9, top: 9, width: 9, height: 9, borderRadius: 4.5, backgroundColor: palette.lilac, pointerEvents: 'none' },
  pressed: { opacity: 0.7 },
});
