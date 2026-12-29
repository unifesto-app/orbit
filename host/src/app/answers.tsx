// What buyers answered when they booked (EVENT18; board Answers, approved 29 Dec), from Answers on the event's page: each
// question with how many bookings answered it, Pick one and Yes or no as counts, Short answers with the booker's name. For
// the host's Admins and the event's lead (the API answers anyone else 404). From GET /events/:id/answers, held only while
// this page is open: never kept on the phone or logged.
import type { EventAnswers } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { useLoad } from '@orbit/mobile/load';
import { Figures, Header, layout, PagePill, styles as ui } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type AnswerRow, answerRows, hasAnswers, SAID } from '../launch/questions';
import { api } from '../session';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function Answers() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useLoad<EventAnswers>(id ? `answers|${id}` : null, () => api.authed<EventAnswers>('GET', `/events/${id}/answers`));
  const a = load.data;
  return (
    <View style={ui.page}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 34 }}>
        <Header title="Answers" onBack={back} />
        {!a && !load.error ? (
          <Loading label="Loading the answers" style={s.loading}>
            <Skeleton width={200} height={24} />
            <Skeleton width="100%" height={144} />
            <Skeleton width={240} height={24} />
            <Skeleton width="100%" height={144} />
          </Loading>
        ) : !a ? (
          <Failed title="Couldn’t load the answers" onRetry={load.reload} />
        ) : !hasAnswers(a) ? (
          <Text style={[s.small, s.foot]}>No answers yet</Text>
        ) : (
          <>
            {answerRows(a).map((r, i) => (
              <Question key={r.id} r={r} first={i === 0} />
            ))}
            <Text style={[s.small, s.foot]}>
              <Figures>Deleted 30 days after the event</Figures>
            </Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Question({ r, first }: { r: AnswerRow; first: boolean }) {
  const { seen, said, voice } = useAmounts();
  const [all, setAll] = useState(false);
  const more = !all && !!r.said && r.said.length > SAID;
  return (
    <View style={first ? s.first : s.next}>
      <Text style={s.ask} accessibilityRole="header" accessibilityLabel={voice(r.ask)}>
        {seen(r.ask)}
      </Text>
      <Text style={[s.small, s.line]}>
        <Figures>{r.line}</Figures>
      </Text>
      {r.counts && (
        <View style={s.counts}>
          {r.counts.map((c) => (
            <View key={c.label} style={s.count} accessible accessibilityLabel={said(`${c.label}, ${c.n}`)}>
              <Text style={[s.text, s.grow]}>{seen(c.label)}</Text>
              <View style={s.track}>
                <View style={[s.fill, { width: `${c.pct}%` }]} />
              </View>
              <Text style={s.n}>{c.n}</Text>
            </View>
          ))}
        </View>
      )}
      {r.said && (
        <View style={s.said}>
          {r.said.slice(0, more ? SAID : undefined).map((x) => (
            <View key={x.id} style={s.one} accessible accessibilityLabel={said(`${x.text}, ${x.name}`)}>
              <Text style={s.text}>{seen(x.text)}</Text>
              <Text style={s.small}>{x.name}</Text>
            </View>
          ))}
        </View>
      )}
      {more && (
        <View style={s.more}>
          <PagePill label={`Show all ${r.said!.length}`} onPress={() => setAll(true)} />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  loading: { marginTop: 32, marginHorizontal: layout.side, gap: 16 },
  first: { marginTop: 32, marginHorizontal: layout.side },
  next: { marginTop: layout.section, marginHorizontal: layout.side },
  ask: { fontFamily: font.title, fontSize: 18, lineHeight: 24, color: color.text },
  line: { marginTop: 4 },
  small: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  text: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  counts: { marginTop: 12 },
  count: { minHeight: 48, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1, minWidth: 0 },
  track: { width: 132, height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: color.accent },
  n: { ...figures, minWidth: 32, textAlign: 'right', fontSize: 16, lineHeight: 22, color: color.text },
  said: { marginTop: 16, gap: 20 },
  one: { gap: 2 },
  more: { marginTop: 20, flexDirection: 'row' },
  foot: { marginTop: 32, marginHorizontal: layout.side },
});
