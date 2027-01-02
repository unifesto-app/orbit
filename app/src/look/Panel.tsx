// The glass things stand on (APP53 S03): real glass on iOS 26, and one solid colour everywhere else and with Reduce
// transparency on, as Android has no blur and words must read over any photo. It stands on mobile's Glass as it is.
import { alpha } from '@orbit/tokens';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, type ViewProps, type ViewStyle } from 'react-native';

import { Glass, useAccessibility, useNoGlass } from '../glass';
import { corner } from './sizes';

const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
/** What stands in for glass where there's none. */
export const SOLID = '#1d1c25';
const TINT = alpha('#1c1b22', 0.9);

/** Whether glass is really see-through here, so what stands on it can be lighter. */
export function useSeeThrough() {
  const reduced = useAccessibility('reduceTransparencyChanged');
  const plain = useNoGlass();
  return GLASS && !reduced && !plain;
}

/** `round`: a corner from sizes.ts, or half its height for a bar. */
export function Panel({ round = corner.panel, style, children, ...rest }: ViewProps & { round?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const clear = useSeeThrough();
  return (
    <Glass tint={clear ? TINT : SOLID} style={[styles.panel, { borderRadius: round }, style]} {...rest}>
      {children}
    </Glass>
  );
}

const styles = StyleSheet.create({ panel: { borderCurve: 'continuous' } });
