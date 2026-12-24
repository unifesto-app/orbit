// Careers (Careers3; Galaxy's /careers): four numbers, applications a day, then the openings. GET /galaxy/careers/stats
// (audited) and GET /galaxy/openings on opening and on a pull only. New opens the opening form. Rows and words are
// careers.ts's.
import type { ApiError, CareersStats, OpeningList } from '@orbit/contract';
import { Bars } from '@orbit/mobile/charts';
import { GraphCard, Header, layout, MEDIUM, Pill, Section, styles as ui } from '@orbit/mobile/parts';
import { color, figures, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { careers, careersFacts, dayBars, openingRow } from '../../../../careers';
import { ListRow } from '../../../../lines';
import { Page } from '../../../../page';
import { api } from '../../../../session';
import { Empty, Failed, Loading } from '../../../../states';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Careers() {
  return (
    <Page web="/careers" title="Careers">
      <Body />
    </Page>
  );
}

function Body() {
  const insets = useSafeAreaInsets();
  const { list } = useSyncExternalStore(careers.listen, careers.get);
  const [stats, setStats] = useState<CareersStats | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pulled, setPulled] = useState(false);
  const turn = useRef(0);

  const read = useCallback(async () => {
    const at = ++turn.current;
    const [t, o] = await Promise.all([api.authed<CareersStats>('GET', '/galaxy/careers/stats'), api.authed<OpeningList>('GET', '/galaxy/openings')]);
    if (at !== turn.current) return;
    if (t.ok) setStats(t.data);
    if (o.ok) careers.set({ list: o.data.openings });
    setError((!t.ok && t.error) || (!o.ok && o.error) || null);
  }, []);
  useEffect(() => void read(), [read]);
  const pull = () => {
    setPulled(true);
    void read().finally(() => setPulled(false));
  };

  const head = <Header title="Careers" onBack={back} right={<Pill label="New" onPress={() => router.push('/careers/new')} />} />;
  if (!stats || !list)
    return (
      <View style={[ui.page, { paddingTop: insets.top + space.big }]}>
        {head}
        {error ? <Failed text="Couldn’t load careers." error={error} onRetry={pull} /> : <Loading />}
      </View>
    );

  const bars = dayBars(stats);
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={color.secondary} />}
    >
      {head}
      {error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}
      <View style={s.facts}>
        {careersFacts(stats).map((f) => (
          <View key={f.key} style={s.fact} accessible>
            <Text style={s.value}>{f.value}</Text>
            <Text style={s.key}>{f.key}</Text>
          </View>
        ))}
      </View>
      <View style={s.card}>
        <GraphCard>
          <View style={s.graphHead}>
            <Text style={s.graphTitle}>Applications a day</Text>
            <Text style={s.graphValue}>{bars.sum}</Text>
          </View>
          <Bars days={bars.days} label="Applications a day" />
        </GraphCard>
      </View>
      <Section title="Openings" />
      {list.length === 0 ? (
        <Empty text="None yet." />
      ) : (
        <View style={s.list}>
          {list.map((o) => {
            const r = openingRow(o);
            return <ListRow key={o.id} title={r.title} sub={r.sub} tag={r.tag} onPress={() => router.push({ pathname: '/careers/[id]', params: { id: o.id } })} />;
          })}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  facts: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.block, columnGap: 16 },
  fact: { width: '47%' },
  value: { ...figures, fontSize: 22, lineHeight: 28, color: color.text },
  key: { marginTop: 4, fontFamily: MEDIUM, fontSize: 13, lineHeight: 18, color: color.text },
  card: { marginTop: 32, marginHorizontal: layout.side },
  graphHead: { marginBottom: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  graphTitle: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  graphValue: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  list: { marginHorizontal: layout.side, gap: 20 },
});
