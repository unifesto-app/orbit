import { type AnalyticsStats, type DashboardStats, hasPage } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BANDS, Bars, Gauge, HeatGrid, LineChart } from '../../../../charts';
import { type Block, BUILT, type Fact, type Graph, type Hero, keyOf, type Page, pagesFor, TITLES } from '../../../../sections/model';
import { api, useSession } from '../../../../session';
import { ChangePill, Figures, GraphCard, Header, MEDIUM, Pill, Section, layout, styles as ui } from '../../../../ui';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, where each page still lives
const open = (path: string) => () => Linking.openURL(`${WEB}${path}`).catch(() => {});

// A section screen (hq-canvas/Community, Hosts, Money, Content, Company .dc.html), from a Sections row on Home: the section's big number, a
// graph of the last 14 days, its blocks and its web pages. Its content comes from sections/<key>.ts. GET /galaxy/dashboard
// (and for Insights GET /galaxy/analytics too) is read on open and on pull to refresh only, as on Home: each read writes
// an audit row, so no polling and no reading on focus. A key that isn't built, or a section this person can't open,
// says so.
export default function SectionScreen() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const { key = '' } = useLocalSearchParams<{ key: string }>();
  const [pulled, setPulled] = useState(false);
  const k = keyOf(key);
  const build = k && BUILT[k];
  const title = k ? TITLES[k] : 'Orbit HQ';
  const shown = !!build && !!pagesFor(key, me?.staff ?? null);
  // The pull spinner stops once every read under way has answered.
  const reading = useRef(0);
  const read = <T,>(path: string) => () => {
    reading.current++;
    return api.authed<T>('GET', path).then((r) => {
      if (--reading.current === 0) setPulled(false);
      return r;
    });
  };
  const { data, error, reload } = useLoad<DashboardStats>(shown && me ? `dashboard|${me.id}` : null, read('/galaxy/dashboard'));
  // The by-day numbers are Analytics': someone with Website alone reads only the Dashboard.
  const byDay = k === 'insights' && hasPage(me?.staff, 'analytics');
  const more = useLoad<AnalyticsStats>(shown && me && byDay ? `analytics|${me.id}` : null, read('/galaxy/analytics'));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!build || !shown || !me) {
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={title} onBack={back} />
        <Text style={[ui.note, s.closed]}>This section isn’t open to you.</Text>
      </View>
    );
  }
  // Insights fills in once: the spinner stays until the analytics read has answered too, whichever way it went.
  const ready = data && !(byDay && more.loading);
  const model = ready ? build(data, more.data) : null;
  const refresh = () => {
    setPulled(true);
    reload();
    if (byDay) more.reload();
  };
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={color.secondary} />}
    >
      <Header title={title} onBack={back} />

      {model ? (
        <>
          {model.hero && <HeroNumber hero={model.hero} />}
          {model.graph && <GraphBlock graph={model.graph} />}
          {more.error && !pulled && (
            <Text style={ui.note}>{more.data ? 'Couldn’t refresh the by-day numbers. Pull down to try again.' : 'Couldn’t load the by-day numbers.'}</Text>
          )}
          {model.blocks.map((b, i) => (
            <BlockView key={`${b.kind}-${i}`} block={b} />
          ))}
        </>
      ) : error && !pulled ? (
        <View style={s.state}>
          <Text style={s.stateText}>Couldn’t load the numbers.</Text>
          <Pill label="Try again" onPress={refresh} />
        </View>
      ) : (
        <View style={s.state}>
          <ActivityIndicator color={color.secondary} />
        </View>
      )}
      {model && error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}

      <Section title="Pages" />
      <View style={s.pages}>
        {pagesFor(key, me.staff, model)!.map((p) => (
          <WebPill key={p.href} page={p} />
        ))}
      </View>
    </ScrollView>
  );
}

function HeroNumber({ hero }: { hero: Hero }) {
  return (
    <View style={s.hero} accessible>
      <View style={s.heroTop}>
        <Text style={s.heroValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {hero.value}
        </Text>
        {hero.change && <ChangePill now={hero.change.now} last={hero.change.last} />}
      </View>
      <Text style={s.sub}>
        <Figures>{hero.sub}</Figures>
      </Text>
    </View>
  );
}

function GraphBlock({ graph }: { graph: Graph }) {
  const { right, week } = graph;
  const [weekOn, setWeekOn] = useState(false); // Month first
  return (
    <View style={s.card}>
      <GraphCard>
        <View style={s.graphHead}>
          <Text style={s.graphTitle}>{graph.title}</Text>
          {week ? (
            <View style={s.toggle} accessibilityRole="radiogroup" accessibilityLabel="Range">
              {(['Week', 'Month'] as const).map((r) => {
                const on = (r === 'Week') === weekOn;
                return (
                  <Pressable
                    key={r}
                    onPress={() => setWeekOn(r === 'Week')}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    hitSlop={{ top: 8, bottom: 8 }}
                    style={[s.range, on && s.rangeOn]}
                  >
                    <Text style={[s.rangeText, on && s.rangeTextOn]}>{r}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : !right ? null : 'text' in right ? (
            <Text style={s.sub}>
              <Figures>{right.text}</Figures>
            </Text>
          ) : (
            <View style={s.graphRight}>
              <Text style={s.graphValue}>{right.value}</Text>
              <ChangePill now={right.change.now} last={right.change.last} />
            </View>
          )}
        </View>
        {week ? (
          <LineChart id="section" days={weekOn ? week.days : graph.days} label={weekOn ? week.label : graph.label} />
        ) : (
          <Bars days={graph.days} pair={graph.pair} label={graph.label} />
        )}
      </GraphCard>
    </View>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.kind) {
    case 'facts':
      return (
        <>
          <Section title={block.heading} />
          <View style={s.facts}>
            {pairs(block.facts).map(([a, b]) => (
              <View key={a.key} style={s.factRow}>
                <FactView fact={a} />
                {b ? <FactView fact={b} /> : <View style={s.fact} />}
              </View>
            ))}
          </View>
        </>
      );
    case 'gauge':
      return (
        <>
          <Section title={block.heading} />
          <View style={s.card0}>
            <GraphCard>
              <Gauge share={block.share} value={block.value} words={block.words} label={block.label} />
            </GraphCard>
          </View>
          <Text style={[s.sub, s.gaugeNote]}>
            <Figures>{block.note}</Figures>
          </Text>
        </>
      );
    case 'heat':
      return (
        <>
          <Section title={block.heading} />
          <View style={s.card0}>
            <GraphCard>
              <HeatGrid rows={block.rows} label={block.label} />
            </GraphCard>
          </View>
        </>
      );
    case 'platforms':
      return (
        <View style={s.platforms}>
          {block.shares.length > 0 && (
            <>
              <View style={s.split} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                {block.shares.map((p, i) => (
                  <View key={p.name} style={[s.splitPart, { flexGrow: p.count, backgroundColor: SPLIT[i % SPLIT.length] }]} />
                ))}
              </View>
              <View style={s.shares}>
                {block.shares.map((p) => (
                  <View key={p.name} style={s.share} accessible>
                    <Text style={s.sharePct}>{p.pct}</Text>
                    <Text style={s.sub}>{p.name}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
          {block.busiest && (
            <Text style={s.busiest}>
              <Text style={s.busiestKey}>Busiest day:</Text> <Figures>{block.busiest}</Figures>
            </Text>
          )}
        </View>
      );
    case 'stat':
      return (
        <>
          <Section title={block.heading} />
          <View style={s.stat} accessible>
            <Text style={s.statValue}>{block.value}</Text>
            <Text style={s.sub}>
              <Figures>{block.sub}</Figures>
            </Text>
          </View>
        </>
      );
  }
}

// The platform split's colours, in the tally's order: Lilac (the accent), Iris, Indigo, then Stone.
const SPLIT = [BANDS[2], BANDS[1], BANDS[0], stoneAt(0.24)];

// Two to a row, so an odd one out keeps its column.
const pairs = (facts: Fact[]) => facts.flatMap((f, i) => (i % 2 ? [] : [[f, facts[i + 1]] as const]));

function FactView({ fact }: { fact: Fact }) {
  return (
    <View style={s.fact} accessible>
      <Text style={s.factValue}>{fact.value}</Text>
      <Text style={s.factWords}>
        <Text style={s.factKey}>{fact.key}</Text> · <Figures>{fact.words}</Figures>
      </Text>
    </View>
  );
}

/** A page on the web: its name, its number when there is one, and the ↗ that says it opens the web. */
function WebPill({ page }: { page: Page }) {
  return (
    <Pressable
      onPress={open(page.href)}
      accessibilityRole="link"
      accessibilityLabel={`${page.label}${page.value ? `, ${page.value}` : ''}`}
      accessibilityHint="Opens Orbit HQ on the web"
      style={({ pressed }) => pressed && ui.pressed}
    >
      <Glass style={s.pill}>
        <Text style={s.pillLabel}>{page.label}</Text>
        {page.value !== undefined && (
          <Text style={s.pillValue}>
            <Figures>{page.value}</Figures>
          </Text>
        )}
        <Svg width={14} height={14} viewBox="0 0 16 16">
          <Path d="M5 11 11 5M6 5h5v5" fill="none" stroke={color.text} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Glass>
    </Pressable>
  );
}

const s = StyleSheet.create({
  closed: { marginTop: layout.block },
  state: { marginTop: layout.block, marginHorizontal: layout.side, minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: layout.heading },
  stateText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  hero: { marginTop: layout.block, marginHorizontal: layout.side, gap: space.small },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroValue: { flexShrink: 1, ...figures, fontSize: 52, lineHeight: 52, color: color.text },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  card: { marginTop: layout.block, marginHorizontal: layout.side },
  card0: { marginHorizontal: layout.side },
  graphHead: { marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  graphTitle: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  graphRight: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  graphValue: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  facts: { marginHorizontal: layout.side, gap: layout.block },
  factRow: { flexDirection: 'row', gap: 16 },
  fact: { flex: 1, minWidth: 0 },
  factValue: { ...figures, fontSize: 22, lineHeight: 28, color: color.text },
  factWords: { marginTop: 4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  factKey: { fontFamily: MEDIUM, color: color.text },
  gaugeNote: { marginTop: 16, marginHorizontal: layout.side },
  toggle: { padding: 3, borderWidth: 1, borderColor: color.border, borderRadius: 999, flexDirection: 'row' },
  range: { paddingVertical: 4, paddingHorizontal: 14, borderRadius: 999 },
  rangeOn: { backgroundColor: stoneAt(0.12) },
  rangeText: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  rangeTextOn: { fontFamily: font.label, color: color.text },
  platforms: { marginTop: layout.block, marginHorizontal: layout.side, gap: 16 },
  split: { height: 6, flexDirection: 'row', gap: 4 },
  splitPart: { flexBasis: 0, borderRadius: 3 },
  shares: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  share: { gap: 4 },
  sharePct: { ...figures, fontSize: 20, lineHeight: 26, color: color.text },
  busiest: { fontFamily: font.text, fontSize: 13, lineHeight: 19, color: color.secondary },
  busiestKey: { fontFamily: font.label, color: color.text },
  stat: { marginHorizontal: layout.side, gap: space.small },
  statValue: { ...figures, fontSize: 30, lineHeight: 30, color: color.text },
  pages: { marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  pill: { height: 40, paddingLeft: 16, paddingRight: 12, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  pillLabel: { fontFamily: MEDIUM, fontSize: 15, color: color.text },
  pillValue: { fontFamily: font.text, fontSize: 13, color: color.secondary },
});
