// An Event lead's Money (EVENT13, plan NB31; board LeadMoney, approved 8 Dec), from Money on their event's page: the
// event's Earned, How it adds up (launch/lead.ts, the server's amounts only) and when its payout opens, which an Admin
// requests. Never Request, the bank or the fee plan. Hide amounts is here too: a lead has no Money tab, so without it
// they couldn't bring back amounts an Admin hid on this phone. From GET /events/:id/money (API1); until that's deployed
// it answers 404, and the page shows its plain failed state.
import type { EventMoney } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { useLoad } from '@orbit/mobile/load';
import { Amount, Figures, Header, layout, styles as ui } from '@orbit/mobile/parts';
import { Failed, Loading, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, stoneAt } from '@orbit/mobile/theme';
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addsUp, leadSums, payoutLine } from '../launch/lead';
import { api } from '../session';
import { HideAmounts, Section } from '../station/ui';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function LeadMoney() {
  const insets = useSafeAreaInsets();
  const { said } = useAmounts();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useLoad<EventMoney>(id ? `eventMoney|${id}` : null, () => api.authed<EventMoney>('GET', `/events/${id}/money`));
  const m = load.data;
  // Numbers that don't add up never show: the failed state, as with no answer.
  const ok = m && addsUp(m);
  const sums = ok ? leadSums(m) : null;
  const opens = ok ? payoutLine(m, Date.now()) : null;

  return (
    <View style={ui.page}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 34,
        }}
      >
        <Header title="Money" onBack={back} />
        <HideAmounts />
        {!m && !load.error ? (
          <Loading label="Loading the money" style={s.body}>
            <Skeleton width={160} height={52} />
            <Skeleton width="100%" height={200} />
          </Loading>
        ) : !m || !sums ? (
          <Failed title="Couldn’t load this event’s money" onRetry={load.reload} />
        ) : (
          <>
            <View style={s.hero} accessible accessibilityLabel={said(`${sums.earned} earned, ${m.eventTitle}`)}>
              <Amount big style={s.big}>
                {sums.earned}
              </Amount>
              <Text style={s.heroSub}>{`Earned · ${m.eventTitle}`}</Text>
            </View>

            <Section title="How it adds up" />
            <View style={s.lines}>
              {sums.rows.map((r) => (
                <View key={r.label} style={s.line} accessible accessibilityLabel={said(`${r.label}${r.note ? `, ${r.note}` : ''}, ${r.amount}`)}>
                  <View style={s.text}>
                    <Text style={s.label}>{r.label}</Text>
                    {!!r.note && <Amount style={s.note}>{r.note}</Amount>}
                  </View>
                  <Amount style={[s.amount, r.off && s.muted]}>{r.amount}</Amount>
                </View>
              ))}
              <View style={s.total}>
                <Text style={s.totalLabel}>Earned</Text>
                <Amount style={s.totalValue}>{sums.earned}</Amount>
              </View>
            </View>

            {opens && (
              <>
                <Section title="Payout" />
                <View style={[s.line, s.side]} accessible accessibilityLabel={said(`Payout, ${opens}, an Admin requests it, ${sums.earned}`)}>
                  <View style={s.text}>
                    <View style={s.when}>
                      <View style={s.dot} />
                      <Text style={s.label}>
                        <Figures>{opens}</Figures>
                      </Text>
                    </View>
                    <Text style={[s.note, s.indent]}>An Admin requests it</Text>
                  </View>
                  <Amount style={s.amount}>{sums.earned}</Amount>
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  body: {
    marginTop: layout.block,
    marginHorizontal: layout.side,
    gap: layout.block,
  },
  hero: { marginTop: 32, marginHorizontal: layout.side, gap: 8 },
  big: {
    ...figures,
    fontSize: 52,
    lineHeight: 56,
    letterSpacing: -1.5,
    color: color.text,
  },
  heroSub: {
    fontFamily: font.text,
    fontSize: 15,
    lineHeight: 20,
    color: color.secondary,
  },
  lines: { marginHorizontal: layout.side, gap: 20 },
  side: { marginHorizontal: layout.side },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  text: { flexShrink: 1, minWidth: 0, gap: 2 },
  label: {
    fontFamily: font.text,
    fontSize: 16,
    lineHeight: 22,
    color: color.text,
  },
  note: {
    fontFamily: font.text,
    fontSize: 13,
    lineHeight: 18,
    color: color.secondary,
  },
  amount: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  muted: { color: color.secondary },
  total: {
    paddingTop: 20,
    borderTopWidth: 1,
    borderTopColor: stoneAt(0.24),
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 16,
  },
  totalLabel: {
    fontFamily: font.title,
    fontSize: 18,
    lineHeight: 24,
    color: color.text,
  },
  totalValue: { ...figures, fontSize: 20, lineHeight: 24, color: color.text },
  when: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: stoneAt(0.5) },
  indent: { paddingLeft: 16 },
});
