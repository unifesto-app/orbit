// Home's graphs (hq-canvas/Home.dc.html): 30-day charts in a carousel with page dots, and the sections' sparklines; and
// the section screens' bars, dials and heat grid (Community, Hosts, Money, Insights .dc.html). The maths is in
// chartPath.ts and hq's sections/insights.ts.
import type { DayCount, SoldTotal } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import { useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';

import { useAmounts } from './amounts';
import { barHeights, gaugeTicks, isToday, pairHeights, plot, tagAt } from './chartPath';
import { dayLabel, whole } from './format';
import { Glass } from './glass';
import { Figures, GraphCard, MEDIUM, layout } from './parts';
import { color, figures, font, stoneAt } from './theme';

/** A heat-grid row: its Monday's label and its 7 days, each a band 0 (low) to 2 (high), or null for no day. */
export type HeatRow = { label: string; cells: (0 | 1 | 2 | null)[] };

export type Series = { id: string; title: string; days: DayCount[]; show: (n: number) => string };

const W = 300; // the chart's drawing box; it stretches to the card's width
const H = 120;
const PEEK = 32; // how much of the next chart shows
const GAP = 12;
const DOT = 10;

/** One 30-day chart in its card: title, then the line (LineChart). */
function Chart({ series, width }: { series: Series; width: number }) {
  const { days, title, show } = series;
  const { said } = useAmounts();
  const last = days[days.length - 1];
  return (
    <View style={{ width }}>
      <GraphCard>
        <View style={s.head}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.small}>Last 30 days</Text>
        </View>
        <LineChart id={series.id} days={days} label={said(`${title} a day for the last 30 days${last ? `, ${show(last.count)} today` : ''}`)} />
      </GraphCard>
    </View>
  );
}

/** A series as a line with a wash under it, scaled lowest to highest, and three dates under it, read as one image. Today's
 * dot sits over the Svg, not in it, so it overhangs the right edge into the card's padding and never clips. `id` keeps
 * each chart's gradient its own. */
export function LineChart({ id, days, label }: { id: string; days: DayCount[]; label: string }) {
  const p = plot(
    days.map((d) => d.count),
    W,
    H,
    10,
  );
  const last = days[days.length - 1];
  const mid = days[Math.floor((days.length - 1) / 2)];
  return (
    <>
      <View accessible accessibilityRole="image" accessibilityLabel={label}>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`wash-${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.accent} stopOpacity={0.4} />
              <Stop offset="1" stopColor={color.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {p && <Path d={p.area} fill={`url(#wash-${id})`} />}
          {p && <Path d={p.line} fill="none" stroke={color.accent} strokeWidth={2} vectorEffect="non-scaling-stroke" />}
        </Svg>
        {p && <View style={[s.dot, { top: p.end.y - DOT / 2 }]} />}
      </View>
      {last && (
        <View style={s.axis}>
          <Text style={[s.small, s.figures]}>{dayLabel(days[0]!.day)}</Text>
          {days.length > 2 && mid && <Text style={[s.small, s.figures]}>{dayLabel(mid.day)}</Text>}
          <Text style={s.small}>Today</Text>
        </View>
      )}
    </>
  );
}

const TOTAL_H = 160; // the running total's height, 1 to 1 with its maths' box
const WORDS = 28; // room over it for its moments' words
const RING = 12;

/** An event's running ticket total as a plain line, as the Console's (contract's soldTotal): each moment a ring on it and
 * a dashed stem up to its words, which are left off where the chart is too narrow for them. Its first and last dates
 * under it, read as one image that names every moment. */
export function TotalChart({ total }: { total: SoldTotal }) {
  const { marks } = total;
  const { said } = useAmounts();
  const [width, setWidth] = useState(0);
  const x = (m: (typeof marks)[number], inset: number) => Math.min(width - inset, Math.max(inset, (m.x / 100) * width));
  return (
    <>
      <View
        style={marks.length > 0 && s.moments}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="image"
        accessibilityLabel={said(total.label)}
      >
        <Svg width="100%" height={TOTAL_H} viewBox={`0 0 600 ${TOTAL_H}`} preserveAspectRatio="none">
          <Path d={total.path} fill="none" stroke={color.text} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </Svg>
        {width > 0 && marks.length > 0 && (
          <>
            {/* Lines in an Svg, not borders: Android draws a dashed border on one side badly. */}
            <Svg style={s.stems} width={width} height={WORDS + TOTAL_H}>
              {marks.map((m) => (
                <Line key={m.x} x1={x(m, 0.5)} x2={x(m, 0.5)} y1={WORDS - 6} y2={WORDS + m.y - RING / 2} stroke={stoneAt(0.35)} strokeWidth={1} strokeDasharray="3 3" />
              ))}
            </Svg>
            {marks.map((m) => (
              <View key={m.x} style={[s.ring, { left: (m.x / 100) * width - RING / 2, top: WORDS + m.y - RING / 2 }]} />
            ))}
            {marks.map(
              (m) =>
                m.from !== null &&
                m.from <= width && (
                  // The maths guesses each label's width at 12, so it doesn't grow with the phone's text size; the
                  // chart's own label says it in full.
                  <Text key={m.x} style={[s.moment, { left: x(m, m.half) }]} numberOfLines={1} maxFontSizeMultiplier={1}>
                    <Figures>{m.label}</Figures>
                  </Text>
                ),
            )}
          </>
        )}
      </View>
      <View style={s.axis}>
        <Text style={[s.small, s.figures]}>{total.first}</Text>
        <Text style={[s.small, total.last !== 'Today' && s.figures]}>{total.last}</Text>
      </View>
    </>
  );
}

/** The charts side by side, swiped one at a time, with a dot for each under them. Swiping only moves the dots. */
export function Charts({ series }: { series: Series[] }) {
  const { width } = useWindowDimensions();
  const [at, setAt] = useState(0);
  if (!series.length) return null;
  const one = series.length === 1;
  const page = Math.min(at, series.length - 1); // a refresh can bring fewer charts
  const slide = one ? width - 2 * layout.side : width - 2 * layout.side - PEEK;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = Math.min(Math.max(Math.round(e.nativeEvent.contentOffset.x / (slide + GAP)), 0), series.length - 1);
    if (n !== at) setAt(n);
  };
  return (
    <View style={s.carousel}>
      <ScrollView
        horizontal
        scrollEnabled={!one}
        showsHorizontalScrollIndicator={false}
        snapToInterval={slide + GAP}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={s.rail}
      >
        {series.map((x) => (
          <Chart key={x.id} series={x} width={slide} />
        ))}
      </ScrollView>
      {!one && (
        <View style={s.dots} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {series.map((x, n) => (
            <View key={x.id} style={[s.pageDot, n === page && s.pageDotOn]} />
          ))}
        </View>
      )}
    </View>
  );
}

const SW = 72; // a sparkline's box
const SH = 28;

/** A section row's small line, in the colour of its change. */
export function Sparkline({ days, down = false }: { days: DayCount[]; down?: boolean }) {
  const p = plot(
    days.map((d) => d.count),
    SW - 2,
    SH,
    3,
  );
  return (
    <Svg width={SW} height={SH} viewBox={`-1 0 ${SW} ${SH}`}>
      {p && <Path d={p.line} fill="none" stroke={down ? color.love : color.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
    </Svg>
  );
}

const BAR_H = 120;

/** Room over a chart's highest bar for its tag: 8 clear of the bar, then the tag. */
export const TAG_ROOM = 32;

/** The lit bar's figure on a small glass tag over bar `i`, as the Console's (owner, 29 Dec 2026: "Match the Console"). It
 * goes last inside the bars' row, which leaves TAG_ROOM over them. Its width is guessed from its letters on a 300-wide
 * chart, only to know the edge it would cross and the bars it must clear. Touches pass through it, and screen readers
 * skip it: the chart's own label says the figure. An amount hides with Hide amounts, the bars keeping their heights. */
export function BarTag({ heights, i, text }: { heights: readonly number[]; i: number; text: string }) {
  const { seen } = useAmounts();
  const figure = seen(text);
  const { mid, edge, up } = tagAt(heights, i, Math.max(0.25, (figure.length * 8 + 18) / 300));
  return (
    <View
      style={[s.tagAt, { bottom: up }, edge ? { [edge]: 0 } : { left: `${mid * 100}%`, transform: [{ translateX: '-50%' }] }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Glass style={s.tag}>
        <Text style={s.tagText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {figure}
        </Text>
      </Glass>
    </View>
  );
}

/** A section's bars, a day each (the last 14), scaled to the highest: grey, with today's in the accent and its figure
 * (`show`) on a tag over it. When the last day isn't today in India (an ended event, old numbers), none is lit and the
 * axis ends on that day's date. Read as one image: `label`, then the lit figure as today's, so a caller's label leaves it
 * out. Few bars stay bars, 40 wide at most, in the middle of their slots. With `pair` (Company.dc.html), each day is two bars, `days` in the
 * accent and `pair` in faint Stone, scaled to one shared highest, with no tag and a legend naming them under the axis. */
export function Bars({ days, pair, label, show = whole }: { days: DayCount[]; pair?: DayCount[]; label: string; show?: (n: number) => string }) {
  const { said } = useAmounts();
  const last = days[days.length - 1];
  const today = isToday(last?.day, Date.now());
  const lit = today && !pair;
  const counts = days.map((d) => d.count);
  const [hs, ps] = pair
    ? pairHeights(
        counts,
        pair.map((d) => d.count),
        BAR_H,
      )
    : [barHeights(counts, BAR_H), null];
  const mid = days[Math.floor(days.length / 2)]; // 14 days: the 8th, as the mockups label it
  return (
    <>
      <View style={[s.bars, lit && s.tagged]} accessible accessibilityRole="image" accessibilityLabel={said(lit ? `${label}, ${show(last!.count)} today` : label)}>
        {hs.map((h, i) =>
          ps ? (
            <View key={days[i]!.day} style={s.pairDay}>
              <View style={[s.bar, { height: h }]} />
              <View style={[s.bar, s.shut, { height: ps[i] ?? 2 }]} />
            </View>
          ) : (
            <View key={days[i]!.day} style={[s.bar, s.grey, { height: h }, lit && i === hs.length - 1 && s.lit]} />
          ),
        )}
        {lit && <BarTag heights={hs} i={hs.length - 1} text={show(last!.count)} />}
      </View>
      {days.length > 0 && (
        <View style={s.axis}>
          <Text style={[s.small, s.figures]}>{dayLabel(days[0]!.day)}</Text>
          {days.length > 2 && mid && <Text style={[s.small, s.figures]}>{dayLabel(mid.day)}</Text>}
          {/* A first day alone is its date, once. */}
          {days.length > 1 && <Text style={[s.small, !today && s.figures]}>{today ? 'Today' : dayLabel(last!.day)}</Text>}
        </View>
      )}
      {ps && (
        <View style={s.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View style={s.key}>
            <View style={s.swatch} />
            <Text style={s.legendText}>Opened</Text>
          </View>
          <View style={s.key}>
            <View style={[s.swatch, s.shut]} />
            <Text style={s.legendText}>Closed</Text>
          </View>
        </View>
      )}
    </>
  );
}

/** The Check-in dial (Hosts.dc.html): 19 ticks on a half circle, the share of them lit, the % and its words inside. */
export function Gauge({ share, value, words, label }: { share: number; value: string; words: string; label: string }) {
  return (
    <View style={s.gauge} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height="100%" viewBox="0 0 240 142">
        {gaugeTicks(share).map((t, i) => (
          <Line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.lit ? color.accent : stoneAt(0.12)} strokeWidth={11} strokeLinecap="round" />
        ))}
        <SvgText x={120} y={110} textAnchor="middle" fontFamily={font.num} fontFeatureSettings="'tnum'" fontSize={32} fill={color.text}>
          {value}
        </SvgText>
        <SvgText x={120} y={138} textAnchor="middle" fontFamily={font.text} fontSize={13} fill={color.secondary}>
          {words}
        </SvgText>
      </Svg>
    </View>
  );
}

// The heat grid's bands, low to high: Indigo, Iris, Lilac.
export const BANDS = [palette.indigo, palette.iris, palette.lilac] as const;
const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The By day grid (Insights.dc.html): a row a week under M T W T F S S, its Monday at the left, each day in its band. */
export function HeatGrid({ rows, label }: { rows: HeatRow[]; label: string }) {
  return (
    <View style={s.heat} accessible accessibilityRole="image" accessibilityLabel={label}>
      <View style={s.heatRow}>
        <View style={s.heatLabel} />
        {WEEK.map((d, i) => (
          <Text key={i} style={[s.small, s.heatCell, s.heatHead]}>
            {d}
          </Text>
        ))}
      </View>
      {rows.map((r) => (
        <View key={r.label} style={s.heatRow}>
          <Text style={[s.small, s.figures, s.heatLabel]} numberOfLines={1}>
            {r.label}
          </Text>
          {r.cells.map((c, i) => (
            <View key={i} style={[s.heatCell, s.heatDay, c !== null && { backgroundColor: BANDS[c] }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  carousel: { marginTop: layout.block },
  rail: { paddingHorizontal: layout.side, gap: GAP },
  head: { marginBottom: 16, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  title: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  small: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  figures, // the axis's and the heat grid's dates, over small's DM Sans
  dot: { position: 'absolute', right: -DOT / 2, width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2, borderColor: color.ground, backgroundColor: color.text },
  axis: { marginTop: 8, flexDirection: 'row', justifyContent: 'space-between' },
  moments: { paddingTop: WORDS },
  stems: { position: 'absolute', top: 0, left: 0 },
  ring: { position: 'absolute', width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2.5, borderColor: color.accent, backgroundColor: color.ground },
  moment: { position: 'absolute', top: 0, transform: [{ translateX: '-50%' }], fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.text },
  dots: { marginTop: 8, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  pageDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: stoneAt(0.24) },
  pageDotOn: { width: 18, backgroundColor: color.text },
  bars: { height: BAR_H, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', gap: 6 },
  tagged: { height: BAR_H + TAG_ROOM },
  bar: { flex: 1, maxWidth: 40, borderRadius: 3, backgroundColor: color.accent },
  grey: { backgroundColor: stoneAt(0.24) },
  lit: { backgroundColor: color.accent },
  tagAt: { position: 'absolute', pointerEvents: 'none' },
  tag: { height: 24, paddingHorizontal: 9, borderRadius: 12, justifyContent: 'center' },
  tagText: { ...figures, fontSize: 12, lineHeight: 16, color: color.text },
  heat: { gap: 4 },
  heatRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heatLabel: { width: 44 },
  heatCell: { flex: 1 },
  heatHead: { textAlign: 'center' },
  heatDay: { height: 30, borderRadius: 6 },
  pairDay: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  shut: { backgroundColor: stoneAt(0.4) },
  legend: { marginTop: 8, flexDirection: 'row', gap: 16 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.accent },
  legendText: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  gauge: { width: '100%', maxWidth: 240, aspectRatio: 240 / 142, alignSelf: 'center' },
});
