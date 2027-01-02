// A booking bar pinned to the bottom of a page: the price and a line on the left, one pill on the right. The event
// page's ticket bar (Book ticket, Register, View ticket) and a venue's Book a slot (Play doc: "Book a slot" over
// "Starting from ₹162/hr"). It floats, never attached to the screen's edges (owner, 15 Nov 2026: "bottom cta should not
// be attached"): 12 in from the sides and as low as the tab bar (owner, 24 Dec 2026), on the tab bar's dark glass, its
// button the lighter pill. Its corners nest round the button's (22 + the small gap = 30, half its height). With nothing
// to do (no `onAction`) the pill goes dark and grey and only says why. `onHeight` gets the room it takes, gap below
// included. `place` is a tablet page's: where the bar sits (its left and width).
// `pay`: at checkout the way you pay takes the left, as Unifesto's pay bar has it (owner, 19 Nov 2026: "move paywith to
// cta, check unifesto app for ref"): its mark, the total and "Pay with … ⌄" under it (owner, 24 Dec 2026), a tap changing it; the button says Pay.
import { type ReactNode, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DARK_TINT, Glass } from './glass';
import { Icon } from './icons';
import { useNoteOver } from './notes';
import { barBottom } from './tabBar';
import { color, figures, font, space } from './theme';
import { useLayout } from './useLayout';

const BAR_PAD = space.small;
const BUTTON = 44;
// `from` leads the price with "Starting from" (the cheapest of several ticket types, or of a venue's stations).
export function BookBar({
  price,
  from,
  note,
  action,
  onAction,
  onHeight,
  place,
  pay,
}: {
  price: string;
  from: boolean;
  note?: ReactNode; // its counts in a nested figures Text
  action: string;
  onAction?: () => void;
  onHeight: (h: number) => void;
  place?: { left: number; width: number };
  pay?: { mark: ReactNode; label: string; onPress: () => void };
}) {
  const insets = useSafeAreaInsets();
  const { layout } = useLayout();
  const low = barBottom(insets.bottom, Platform.OS === 'ios');
  const [tall, setTall] = useState(0);
  useNoteOver(tall && tall + space.small); // a note stands over it
  const bottom = place && layout !== 'phone' ? Math.max(low, layout === 'portrait' ? 28 : 32) : low; // in a sheet, the phone's
  return (
    <View style={[styles.ticketBar, { bottom }, place && { ...place, right: undefined }]} onLayout={(ev) => {
        setTall(ev.nativeEvent.layout.height + bottom);
        onHeight(ev.nativeEvent.layout.height + bottom + space.big);
      }}>
      <Glass style={styles.ticketGlass} tint={DARK_TINT} />
      {pay ? (
        <Pressable
          onPress={pay.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${price}, ${pay.label}`}
          accessibilityHint="Changes how you pay"
          style={({ pressed }) => [styles.grow, styles.payPick, pressed && styles.pressed]}>
          {pay.mark}
          <View style={styles.grow}>
            <Text style={styles.price}>{price}</Text>
            <View style={styles.payRow}>
              <Text style={styles.payLabel} numberOfLines={1}>
                {pay.label}
              </Text>
              <Icon name="chevronDown" size={12} color={color.secondary} />
            </View>
          </View>
        </Pressable>
      ) : (
        <View style={[styles.grow, styles.ticketText]}>
          <Text style={styles.price}>
            {from && <Text style={styles.from}>Starting from </Text>}
            {price}
          </Text>
          {!!note && <Text style={styles.small}>{note}</Text>}
        </View>
      )}
      <Pressable onPress={onAction} disabled={!onAction} accessibilityRole="button" accessibilityState={{ disabled: !onAction }}>
        <Glass style={styles.button} tint={onAction ? undefined : DARK_TINT}>
          <Text style={[styles.buttonText, !onAction && styles.off]}>{action}</Text>
        </Glass>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  ticketBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    padding: BAR_PAD,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.small,
  },
  ticketGlass: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderCurve: 'continuous', borderRadius: BUTTON / 2 + BAR_PAD },
  // In from the pill's round end, so the price sits clear of the curve.
  ticketText: { paddingLeft: 12 },
  payPick: { paddingLeft: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  payRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  payLabel: { flexShrink: 1, fontFamily: font.medium, fontSize: 12, color: color.secondary },
  pressed: { opacity: 0.7 },
  price: { ...figures, fontSize: 18, lineHeight: 24, color: color.text },
  from: { fontFamily: font.text, fontSize: 13, color: color.secondary },
  small: { fontFamily: font.text, fontSize: 12, color: color.secondary },
  // View ticket's size (owner: "rounded view ticket and view events and book ticket").
  button: { minHeight: BUTTON, paddingHorizontal: 18, borderCurve: 'continuous', borderRadius: BUTTON / 2, justifyContent: 'center' },
  buttonText: { fontFamily: font.title, fontSize: 15, color: color.text },
  off: { color: color.secondary },
});
