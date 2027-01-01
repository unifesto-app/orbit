// The one button (APP53 S03): a full pill, 44 tall, on glass, its label Inverter at 17. One bright button a screen, and it's
// `main`. Round is the same for an icon. Both are at least 44 either way.
import { alpha, palette } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { Pressable, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { Glass } from '../glass';
import { useSeeThrough } from './Panel';
import { Line, type LineName } from './icons';
import { gap, TAP, type Tone, text, tone } from './sizes';
import { T } from './T';

const GREY = '#1e1e22'; // the drawings' frost


type Press = { onPress: () => void; disabled?: boolean; label: string; hint?: string; style?: StyleProp<ViewStyle> };

/** `on`: the ticket or pass it stands on, whose colours it takes. `steady`: its label never grows, as in the bar. `says`: what
 * a screen reader hears when the label alone isn't enough ("Book, Friday Night Stand-up"). */
export function Button({ label, says, hint, onPress, main = false, on, steady = false, disabled = false, after, style }: Press & {
  says?: string;
  main?: boolean;
  on?: Tone;
  steady?: boolean;
  after?: ReactNode; // an icon after the label, as a menu's chevron
}) {
  const clear = useSeeThrough();
  const { fontScale } = useWindowDimensions();
  const c = tone[on ?? 'indigo'];
  // Over a photo with no blur behind it the quiet button is nearly solid, so its label still reads.
  const face = main ? c.main : on ? c.other : alpha(GREY, clear ? 0.55 : 0.92);
  const grown = steady ? 1 : Math.min(fontScale, text.body.large / text.body.size);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={says ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.press, style, disabled ? styles.off : pressed && styles.pressed]}>
      <Glass tint={face} style={[styles.pill, { minHeight: Math.min(60, TAP * Math.max(1, grown)) }, after !== undefined && styles.more]}>
        <T strong line={1.25} still={steady} ink={main ? c.onMain : c.onOther} numberOfLines={1} style={styles.label}>
          {label}
        </T>
        {after}
      </Glass>
    </Pressable>
  );
}

/** A round button with an icon, 44 across. `label` is what a screen reader says. */
export function Round({ icon, label, hint, onPress, disabled = false, size = TAP, color = palette.stone, full, children, style }: Press & {
  icon?: LineName;
  size?: number;
  color?: string;
  full?: boolean; // a filled icon: Saved
  children?: ReactNode; // something else than an icon: an initial
}) {
  const clear = useSeeThrough();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [style, disabled ? styles.off : pressed && styles.pressed]}>
      <Glass tint={alpha(palette.charcoal, clear ? 0.66 : 0.92)} style={[styles.round, { width: size, height: size, borderRadius: size / 2 }]}>
        {icon ? <Line name={icon} color={color} full={full} size={size > TAP ? 24 : 21} /> : <View>{children}</View>}
      </Glass>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  press: { flexShrink: 1, maxWidth: '100%' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: gap.small, paddingHorizontal: 21, borderRadius: 999 },
  more: { paddingRight: 15, gap: 6 },
  label: { flexShrink: 1 },
  round: { alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.7 },
});
