// Nothing here yet (owner, 24 Dec 2026): the outline of what will be there, a title, an aside or a line, and Find
// something on, in the middle of the page. Tickets and Saved.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { color, font, stoneAt } from '../theme';
import { Pill } from './kit';

export function Empty({ art, title, aside, line }: { art: ReactNode; title: string; aside?: string; line?: string }) {
  return (
    <View style={styles.empty}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {art}
      </View>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {aside && <Text style={styles.aside}>{aside}</Text>}
      {line && <Text style={styles.line}>{line}</Text>}
      <View style={styles.action}>
        <Pill label="Find something on" onPress={() => router.dismissTo('/search')} />
      </View>
    </View>
  );
}

const Bar = ({ width, faint = 0.14 }: { width: number; faint?: number }) => <View style={[styles.bar, { width, backgroundColor: stoneAt(faint) }]} />;

export const GhostTicket = () => (
  <View style={styles.tickets}>
    <View style={[styles.dash, styles.behind]} />
    <View style={[styles.dash, styles.ticket]}>
      <View style={[styles.dash, styles.poster]} />
      <View style={styles.bars}>
        <Bar width={92} />
        <Bar width={64} faint={0.1} />
        <Bar width={44} faint={0.08} />
      </View>
    </View>
  </View>
);

export const GhostFolder = () => (
  <View style={styles.folder}>
    {([[24, 12, -7], [76, 4, 3], [126, 14, 8]] as const).map(([left, top, turn]) => (
      <View key={left} style={[styles.dash, styles.poster, styles.tucked, { left, top, transform: [{ rotate: `${turn}deg` }] }]} />
    ))}
    <View style={[styles.dash, styles.front]}>
      <Bar width={96} />
      <Bar width={62} faint={0.1} />
    </View>
  </View>
);

const styles = StyleSheet.create({
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 24, gap: 20 },
  title: { marginTop: 8, fontFamily: font.headline, fontSize: 24, lineHeight: 30, color: color.text, textAlign: 'center' },
  // No lineHeight: under Sacramento's own height it clips. Room at the sides too, for the last letter's tail.
  aside: { marginVertical: -12, paddingHorizontal: 8, fontFamily: font.script, fontSize: 34, color: color.secondary, textAlign: 'center' },
  line: { marginTop: -8, maxWidth: 230, fontFamily: font.text, fontSize: 15, lineHeight: 21, color: color.secondary, textAlign: 'center' },
  action: { marginTop: 8 },

  dash: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: stoneAt(0.42), backgroundColor: color.ground },
  bar: { height: 8, borderRadius: 4 },
  bars: { gap: 10 },
  tickets: { width: 250, height: 160 },
  behind: { position: 'absolute', left: 34, top: 4, width: 212, height: 122, borderRadius: 16, borderColor: stoneAt(0.18), transform: [{ rotate: '6deg' }] },
  ticket: { position: 'absolute', left: 0, top: 30, width: 228, height: 124, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  poster: { width: 60, height: 80, borderRadius: 6, borderColor: stoneAt(0.3) },
  folder: { width: 212, height: 176 },
  tucked: { position: 'absolute', borderColor: stoneAt(0.24) },
  front: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 112, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, padding: 20, gap: 10 },
});
