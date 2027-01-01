// Words (APP53 S03). One name a size, its font and how its lines sit, and how far it grows with the phone's text, which is
// written in sizes.ts and nowhere else. Big words and numbers are Inverter and Pearl, the rest DM Sans and Stone.
import { palette } from '@orbit/tokens';
import { StyleSheet, Text, type TextProps } from 'react-native';

import { color, figures, font } from '../theme';
import { text, type TextSize } from './sizes';

// A line's height against its size, as most of the drawings have it. `line` sets another.
const LINE: Record<TextSize, number> = { small: 1.25, body: 1.35, name: 1.15, big: 1.12, title: 1.05, display: 1, page: 1 };

/** `strong`: Inverter at 14 or 17 (a price, a label). `quiet`: the second thing said. `ink`: a colour, on a ticket or a
 * pass. `still`: these words never grow, which is for a button's label in a bar and nothing that's read. */
export function T({ size = 'body', strong = false, quiet = false, still = false, ink, line = LINE[size], style, ...rest }: TextProps & {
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
      {...rest}
      style={[big ? styles.big : styles.text, quiet && styles.quiet, { fontSize: at, lineHeight: at * line }, ink !== undefined && { color: ink }, style]}
    />
  );
}

const styles = StyleSheet.create({
  big: { ...figures, color: palette.pearl },
  text: { fontFamily: font.text, color: color.text },
  quiet: { color: color.secondary },
});
