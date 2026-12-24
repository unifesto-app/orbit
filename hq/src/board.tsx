// The read-only pages' parts (HQ44: Webhooks3, Venues3, Analytics3, Website3): one read on open and on a pull to refresh
// only (never on focus, never polled: Analytics and Website write an audit row each), and the Analytics and Website
// boards' blocks: numbers two to a row, a card only round a graph, bars under a label, and lines in a group. Rows and
// numbers come from readonly.ts.
import { Bars } from '@orbit/mobile/charts';
import { useLoad } from '@orbit/mobile/load';
import { ChangePill, Figures, GraphCard, Header, layout, MEDIUM, Section, styles as ui } from '@orbit/mobile/parts';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Group, Line } from './lines';
import type { Block, Graph, Meter } from './readonly';
import type { Fact } from './sections/model';
import { api, useSession } from './session';
import { Failed, Loading } from './states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** A page from one GET: the title, then `children` with the answer; Loading, Failed and Couldn’t refresh as every page. */
export function ReadPage<T>({ title, path, failed, children }: { title: string; path: string; failed: string; children: (data: T) => ReactNode }) {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [pulled, setPulled] = useState(false);
  const read = useLoad<T>(me ? `${path}|${me.id}` : null, () =>
    api.authed<T>('GET', path).then((r) => {
      setPulled(false);
      return r;
    }),
  );
  const pull = () => {
    setPulled(true);
    read.reload();
  };
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    >
      <Header title={title} onBack={back} />
      {!read.data ? (
        read.error && !pulled ? <Failed text={failed} error={read.error} onRetry={pull} /> : <Loading />
      ) : (
        <>
          {read.error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
          {children(read.data)}
        </>
      )}
    </ScrollView>
  );
}

/** Numbers two to a row, each with its label after it ("Today · active"). */
export function Facts({ facts, top = false }: { facts: Fact[]; top?: boolean }) {
  const rows = facts.flatMap((f, i) => (i % 2 ? [] : [[f, facts[i + 1]] as const]));
  return (
    <View style={[s.facts, top && s.top]}>
      {rows.map(([a, b]) => (
        <View key={a.key} style={s.factRow}>
          <FactView fact={a} />
          {b ? <FactView fact={b} /> : <View style={s.fact} />}
        </View>
      ))}
    </View>
  );
}

function FactView({ fact }: { fact: Fact }) {
  return (
    <View style={s.fact} accessible>
      <Text style={s.factValue}>{fact.value}</Text>
      <Text style={s.factWords}>
        <Text style={s.factKey}>{fact.key}</Text>
        {!!fact.words && (
          <>
            {' · '}
            <Figures>{fact.words}</Figures>
          </>
        )}
      </Text>
    </View>
  );
}

/** A graph in its card: title, today's number and the week's change, then the bars. The first sits 32 under the numbers. */
export function GraphBlock({ graph, first }: { graph: Graph; first: boolean }) {
  return (
    <View style={[s.card, first ? s.cardFirst : s.cardNext]}>
      <GraphCard>
        <View style={s.graphHead}>
          <Text style={s.graphTitle}>{graph.title}</Text>
          <View style={s.graphRight}>
            <Text style={s.graphValue}>{graph.value}</Text>
            {graph.change && <ChangePill now={graph.change.now} last={graph.change.last} />}
          </View>
        </View>
        <Bars days={graph.days} label={graph.label} />
      </GraphCard>
    </View>
  );
}

function Meters({ meters }: { meters: Meter[] }) {
  return (
    <View style={s.meters}>
      {meters.map((m) => (
        <View key={m.name} style={s.meter} accessible accessibilityLabel={`${m.name}, ${m.value}`}>
          <View style={s.meterHead}>
            <Text style={s.meterName} numberOfLines={1}>
              <Figures>{m.name}</Figures>
            </Text>
            <Text style={s.meterValue}>{m.value}</Text>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.round(m.fill * 100)}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** A block under its heading: bars, numbers, or lines in a group. */
export function BlockView({ block }: { block: Block }) {
  if ('lines' in block)
    return (
      <Group title={block.heading}>
        {block.lines.map((l) => (
          <Line key={l.name} label={l.name} value={l.value} figure />
        ))}
      </Group>
    );
  return (
    <>
      <Section title={block.heading} />
      {'meters' in block ? <Meters meters={block.meters} /> : <Facts facts={block.facts} />}
    </>
  );
}

/** A board: the numbers, the graphs, then each block. */
export function Board({ page }: { page: { top: Fact[]; graphs: Graph[]; blocks: Block[] } }) {
  return (
    <>
      <Facts facts={page.top} top />
      {page.graphs.map((g, i) => (
        <GraphBlock key={g.title} graph={g} first={i === 0} />
      ))}
      {page.blocks.map((b) => (
        <BlockView key={b.heading} block={b} />
      ))}
    </>
  );
}

const s = StyleSheet.create({
  top: { marginTop: layout.block },
  facts: { marginHorizontal: layout.side, gap: layout.block },
  factRow: { flexDirection: 'row', gap: 16 },
  fact: { flex: 1, minWidth: 0 },
  factValue: { ...figures, fontSize: 22, lineHeight: 28, color: color.text },
  factWords: { marginTop: 4, fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  factKey: { fontFamily: MEDIUM, color: color.text },
  card: { marginHorizontal: layout.side },
  cardFirst: { marginTop: 32 },
  cardNext: { marginTop: 16 },
  graphHead: { marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  graphTitle: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  graphRight: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  graphValue: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  meters: { marginHorizontal: layout.side, gap: 16 },
  meter: { gap: 6 },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  meterName: { flexShrink: 1, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
  meterValue: { ...figures, fontSize: 14, lineHeight: 20, color: color.secondary },
  track: { height: 8, borderRadius: 4, backgroundColor: stoneAt(0.12), overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: color.accent },
});
