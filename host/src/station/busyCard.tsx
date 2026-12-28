// Busy hours on the Venue tab (Take 22): the busiest and quietest hour, then the week in Lilac strength, the peak ringed.
import { GraphCard, Figures, layout } from '@orbit/mobile/parts';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { alpha, palette } from '@orbit/tokens';
import { StyleSheet, Text, View } from 'react-native';

import type { busyHours } from './busyHours';
import { Section } from './ui';

const FIT = { numberOfLines: 1, maxFontSizeMultiplier: 1.2 } as const; // the grid's own words: large text would push the cells out

export function BusyHours({ v }: { v: NonNullable<ReturnType<typeof busyHours>> }) {
  return (
    <>
      <Section title="Busy hours" aside="Last 4 weeks" />
      <View style={st.card}>
        <GraphCard>
          <View style={st.all} accessible accessibilityRole="image" accessibilityLabel={v.label}>
            <View style={st.facts}>
              {v.facts.map((f) => (
                <View key={f.line} style={st.fact}>
                  <Text style={st.when}>{f.when}</Text>
                  <Text style={st.line}>
                    <Figures>{f.line}</Figures>
                  </Text>
                </View>
              ))}
            </View>
            <View style={st.grid}>
              {v.rows.map((r) => (
                <View key={r.day} style={st.row}>
                  <Text style={[st.small, st.day]} {...FIT}>
                    {r.day}
                  </Text>
                  {r.cells.map((c, i) => (
                    <View key={i} style={[st.cell, c.on === null ? st.shut : { backgroundColor: alpha(palette.lilac, 0.08 + 0.92 * c.on) }, c.peak && st.peak]} />
                  ))}
                </View>
              ))}
              <View style={st.axis}>
                {v.axis.map((h, i) => (
                  <Text key={i} style={[st.small, figures]} {...FIT}>
                    {h}
                  </Text>
                ))}
              </View>
            </View>
          </View>
        </GraphCard>
      </View>
    </>
  );
}

const DAY = 31; // the days' column
const GAP = 3;

const st = StyleSheet.create({
  card: { marginTop: 4, marginHorizontal: layout.side }, // Section leaves 12; this tab's headings have 16
  all: { gap: 16 },
  facts: { flexDirection: 'row', gap: 12 },
  fact: { flex: 1, gap: 2 },
  when: { ...figures, fontSize: 20, lineHeight: 26, color: color.text },
  line: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  grid: { gap: GAP },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  small: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  day: { width: DAY },
  cell: { flex: 1, height: 22, borderRadius: 4 },
  shut: { borderWidth: 1, borderColor: stoneAt(0.08) },
  peak: { borderWidth: 2, borderColor: '#ffffff' },
  axis: { marginTop: 5, marginLeft: DAY + GAP, flexDirection: 'row', justifyContent: 'space-between' },
});
