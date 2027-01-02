// The paper receipt (APP53 S08): Pearl, its foot cut in a zigzag. It prints the amounts it's given, as words, and never
// works one out, so what it says is always what the API said.
import { alpha, palette } from '@orbit/tokens';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useLargeText } from '../useLayout';
import { corner, gap } from './sizes';
import { T } from './T';
import { HEAD, zigzag } from './ticketSums';

const INK = palette.ink;
const SOFT = alpha(palette.ink, 0.86);
const CUT = 7;
const TUCK = 12;

/** A line on it, and what it came to. */
export type Sum = { name: string; amount: string };

/** `title` and `when` head one that's on its own. `under`: the lying ticket it hangs out from under, 16 in from each side; it's
 * drawn first, so the ticket lies over it. `note`: what happened to the money since. `foot`: under the total, such as the payment's ID and Copy. */
export function Receipt({ title, when, lines, total, note, foot, width, under }: {
  title?: string;
  when?: string;
  lines: readonly Sum[];
  total: Sum;
  note?: string;
  foot?: ReactNode;
  width: number;
  under?: ReactNode;
}) {
  const tucked = under !== undefined;
  // With large text an amount goes under its name; otherwise a long name takes two lines beside it.
  const line = [styles.line, useLargeText() && styles.wrap];
  const wide = tucked ? width - 2 * gap.part : width;
  const paper = (
    <View style={[{ width: wide }, tucked && styles.tucked]}>
      <View style={[styles.paper, tucked && styles.close]}>
        {title !== undefined && (
          <T size="title" ink={INK} accessibilityRole="header">
            {title}
          </T>
        )}
        {when !== undefined && (
          <T ink={SOFT} style={styles.when}>
            {when}
          </T>
        )}
        <View style={{ height: tucked ? gap.small : gap.part }} />
        {lines.map((l, i) => (
          <View key={i} style={line} accessible accessibilityLabel={`${l.name}, ${l.amount}`}>
            <T ink={INK} style={styles.name}>
              {l.name}
            </T>
            <T strong line={1.12} ink={INK} style={styles.amount}>
              {l.amount}
            </T>
          </View>
        ))}
        <View style={[line, styles.total]} accessible accessibilityLabel={`${total.name}, ${total.amount}`}>
          <T size="big" ink={INK} style={styles.name}>
            {total.name}
          </T>
          <T size="big" ink={INK} style={styles.amount}>
            {total.amount}
          </T>
        </View>
        {note !== undefined && (
          <T line={1.4} ink={INK} style={styles.note}>
            {note}
          </T>
        )}
        {foot !== undefined && <View style={styles.foot}>{foot}</View>}
      </View>
      {/* Half a point up into the paper, so no line shows between them. */}
      <View style={styles.cut}>
        <Svg width={wide} height={CUT}>
          <Path d={zigzag(wide)} fill={palette.pearl} />
        </Svg>
      </View>
    </View>
  );
  if (!tucked) return paper;
  return (
    <View style={{ width }}>
      {paper}
      <View style={styles.over}>{under}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { backgroundColor: palette.pearl, borderTopLeftRadius: corner.photo, borderTopRightRadius: corner.photo, padding: gap.wide, paddingBottom: 34 - CUT },
  tucked: { marginTop: HEAD.lying - TUCK, alignSelf: 'center' },
  over: { position: 'absolute', left: 0, right: 0, top: 0 },
  close: { padding: 22, paddingBottom: 32 - CUT },
  when: { marginTop: 6 },
  line: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', columnGap: gap.part, marginTop: gap.small },
  wrap: { flexWrap: 'wrap' },
  total: { marginTop: gap.part },
  name: { flexShrink: 1 },
  amount: { marginLeft: 'auto' },
  note: { marginTop: gap.row },
  foot: { marginTop: gap.wide },
  cut: { marginTop: -0.5 },
});
