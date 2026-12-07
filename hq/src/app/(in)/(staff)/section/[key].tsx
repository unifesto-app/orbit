import type { DashboardStats } from '@orbit/contract';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { color, font, space } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Bars, Gauge } from '../../../../charts';
import { type Block, BUILT, type Fact, type Graph, type Hero, keyOf, type Page, pagesFor, TITLES } from '../../../../sections/model';
import { api, useSession } from '../../../../session';
import { ChangePill, GraphCard, Header, MEDIUM, Pill, Section, layout, styles as ui } from '../../../../ui';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, where each page still lives
const open = (path: string) => () => Linking.openURL(`${WEB}${path}`).catch(() => {});

// A section screen (hq-canvas/Community, Hosts, Money .dc.html), from a Sections row on Home: the section's big number, a
// graph of the last 14 days, its blocks and its web pages. Its content comes from sections/<key>.ts. GET /galaxy/dashboard
// is read on open and on pull to refresh only, as on Home: each read writes an audit row, so no polling and no reading on
// focus. A key that isn't built, or a section this person can't open, says so.
export default function SectionScreen() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const { key = '' } = useLocalSearchParams<{ key: string }>();
  const [pulled, setPulled] = useState(false);
  const k = keyOf(key);
  const build = k && BUILT[k];
  const title = k ? TITLES[k] : 'Orbit HQ';
  const shown = !!build && !!pagesFor(key, me?.staff ?? null);
  const { data, error, reload } = useLoad<DashboardStats>(shown && me ? `dashboard|${me.id}` : null, () =>
    api.authed<DashboardStats>('GET', '/galaxy/dashboard').then((r) => (setPulled(false), r)),
  );
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!build || !shown || !me) {
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        <Header title={title} onBack={back} />
        <Text style={[ui.note, s.closed]}>This section isn’t open to you.</Text>
      </View>
    );
  }
  const model = data && build(data);
  const refresh = () => {
    setPulled(true);
    reload();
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
          {model.blocks.map((b) => (
            <BlockView key={b.heading} block={b} />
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
      <Text style={s.sub}>{hero.sub}</Text>
    </View>
  );
}

function GraphBlock({ graph }: { graph: Graph }) {
  const { right } = graph;
  return (
    <View style={s.card}>
      <GraphCard>
        <View style={s.graphHead}>
          <Text style={s.graphTitle}>{graph.title}</Text>
          {!right ? null : 'text' in right ? (
            <Text style={s.sub}>{right.text}</Text>
          ) : (
            <View style={s.graphRight}>
              <Text style={s.graphValue}>{right.value}</Text>
              <ChangePill now={right.change.now} last={right.change.last} />
            </View>
          )}
        </View>
        <Bars days={graph.days} label={graph.label} />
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
          <Text style={[s.sub, s.gaugeNote]}>{block.note}</Text>
        </>
      );
  }
}

// Two to a row, so an odd one out keeps its column.
const pairs = (facts: Fact[]) => facts.flatMap((f, i) => (i % 2 ? [] : [[f, facts[i + 1]] as const]));

function FactView({ fact }: { fact: Fact }) {
  return (
    <View style={s.fact} accessible>
      <Text style={s.factValue}>{fact.value}</Text>
      <Text style={s.factWords}>
        <Text style={s.factKey}>{fact.key}</Text> · {fact.words}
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
        {page.value !== undefined && <Text style={s.pillValue}>{page.value}</Text>}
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
  heroValue: { flexShrink: 1, fontFamily: MEDIUM, fontSize: 52, lineHeight: 52, letterSpacing: -1.56, color: color.text },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  card: { marginTop: layout.block, marginHorizontal: layout.side },
  card0: { marginHorizontal: layout.side },
  graphHead: { marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  graphTitle: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  graphRight: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  graphValue: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  facts: { marginHorizontal: layout.side, gap: layout.block },
  factRow: { flexDirection: 'row', gap: 16 },
  fact: { flex: 1, minWidth: 0 },
  factValue: { fontFamily: MEDIUM, fontSize: 22, lineHeight: 28, color: color.text },
  factWords: { marginTop: 4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  factKey: { fontFamily: MEDIUM, color: color.text },
  gaugeNote: { marginTop: 16, marginHorizontal: layout.side },
  pages: { marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', gap: space.small },
  pill: { height: 40, paddingLeft: 16, paddingRight: 12, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
  pillLabel: { fontFamily: MEDIUM, fontSize: 15, color: color.text },
  pillValue: { fontFamily: font.text, fontSize: 13, color: color.secondary },
});
