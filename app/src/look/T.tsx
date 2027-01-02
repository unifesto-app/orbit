// Words (APP53 S03). One name a size, its font and how its lines sit, and how far it grows with the phone's text, which is
// written in sizes.ts and nowhere else. Big words and numbers are Inverter and Pearl, the rest DM Sans and Stone.
import { palette } from '@orbit/tokens';
import { StyleSheet, Text, type TextProps } from 'react-native';

import { color, figures, font } from '../theme';
import { text, type TextSize } from './sizes';

// A line's height against its size, as most of the drawings have it. `line` sets another.
const LINE: Record<TextSize, number> = { small: 1.25, body: 1.35, name: 1.15, big: 1.12, title: 1.05, display: 1, page: 1 };

// A word with a hyphen stays whole ("Stand-up"), as the drawings keep it: a word joiner after the hyphen, which shows as nothing.
const whole = (s: TextProps['children']) => (typeof s === 'string' ? s.replace(/(\p{L})-(?=\p{L})/gu, '$1-\u2060') : s);

/** `strong`: Inverter at 14 or 17 (a price, a label). `quiet`: the second thing said. `ink`: a colour, on a ticket or a
 * pass. `still`: these words never grow, which is for a button's label in a bar and nothing that's read. */
export function T({ size = 'body', strong = false, quiet = false, still = false, ink, line = LINE[size], style, children, ...rest }: TextProps & {
  size?: TextSize;
  strong?: boolean;
  quiet?: boolean;
  still?: boolean;
  ink?: string;
  line?: number;
}) {
  const { size: at, large } = text[size];
  const big = strong || (size !== 'small' && size !== 'body');
  return (
    <Text
      maxFontSizeMultiplier={still ? 1 : large / at}
      textBreakStrategy={big ? 'balanced' : undefined}
      lineBreakStrategyIOS={big ? 'push-out' : undefined}
      {...rest}
      style={[big ? styles.big : styles.text, quiet && styles.quiet, { fontSize: at, lineHeight: at * line }, ink !== undefined && { color: ink }, style]}>
      {big ? whole(children) : children}
    </Text>
  );
}

const styles = StyleSheet.create({
  big: { ...figures, color: palette.pearl },
  text: { fontFamily: font.text, color: color.text },
  quiet: { color: color.secondary },
});
