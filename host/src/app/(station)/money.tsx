// Money, for Admins (Play Partner canvas, page "New look", NewMoney and NewMoneySign, approved 23 Dec 2026; plan NB28
// PLAY9a), fed by GET /hosts/:id/money (X4, B3), every figure the API's or src/station/money.ts's:
// - Hide amounts, one switch for every ₹ in the app (@orbit/mobile/amounts); the Fee plan row always shows.
// - Orbit's nudge while the host agreement isn't signed: payouts wait for it.
// - Ready to ask, its paise small and grey, with Request (one ask a week, to a verified account; the payout sheet), or Add where you get paid.
// - Your earnings split: in your bank, asked for, ready, not open yet; the parts add up to the earnings.
// - How it adds up, all time: slot sales less refunds, commission and any included fee, to your earnings.
// - Cash at the counter this week: the venue's own, outside payouts, no Orbit fee.
// - Earned a day, the last 30 days as bars; Payouts with the UTR; Where you get paid (the bank sheet); the Fee plan with
//   Change (the fee plan sheet).
// While a change of owner holds payouts or the bank account (EVENT27), Orbit says so at the top and those buttons go.
// Desk never comes here: Station's tab bar sends it to Today.
// ponytail: the board's tap on a bar to read its day waits; the card says the 30 days' total and today's is in its label.
import type { HostAgreement } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { Bars } from '@orbit/mobile/charts';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Amount, Figures, GraphCard, layout, PagePill, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';

import { useFresh, useHeld, useHostMoney } from '../../hostMoney';
import { rupees } from '../../money';
import { api } from '../../session';
import { dayLabel } from '../../station/day';
import { addsUp, askOf, earnedDays, type Part, payoutRow, planLine, sampleHour, signed, slotPayouts, whereItIs } from '../../station/money';
import { useVenue } from '../../station/state';
import { HideAmounts, Section, Top } from '../../station/ui';

export default function Money() {
  const { venue: v, seat, role, now } = useVenue();
  const insets = useSafeAreaInsets();
  const { hidden, said } = useAmounts();
  const onScroll = useTabBarScroll();
  const hostId = role === 'admin' ? seat?.hostId : null;
  const money = useHostMoney(hostId);
  const { held, reload: reloadHeld } = useHeld(hostId);
  // Pull to refresh: the spinner shows till the reload's answer (good or not) comes.
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => setRefreshing(false), [money.asOf, money.error]);
  // One sheet per tap: a quick second tap doesn't push another.
  const last = useRef(0);
  const open = (href: Href) => {
    if (Date.now() - last.current < 800) return;
    last.current = Date.now();
    router.push(href);
  };
  if (!hostId) return null; // Money is an Admin's
  const m = money.data;
  const b = m?.venue ?? null;
  const a = m?.account ?? null;
  const bankSheet = (replace: boolean): Href => ({ pathname: '/bank', params: { hostId, name: v.name, ...(replace && { replace: '1' }) } });
  const ask = m && askOf(b, a);
  const waits = !!held && (ask?.go === 'bank' || (ask?.go === 'payout' && held.payouts));
  const parts = m && b ? whereItIs(b, m.payouts, now, m) : [];
  const sum = m && b && addsUp(b, m.plan, m.feeIncluded);
  const earned = b && earnedDays(b.days);
  const plan = m && planLine(m.plan, m.feeIncluded, sampleHour(v.types));
  const outs = m ? slotPayouts(m.payouts) : []; // an event's payouts are Event Partner's

  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.big }}
      onScroll={onScroll}
      scrollEventThrottle={16}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            money.reload();
            reloadHeld();
          }}
          tintColor={color.secondary}
        />
      }
    >
      <Top venue={v} caret />
      <HideAmounts />
      {held && <OrbitSays title={held.title} text={held.line} />}
      <AgreementSays hostId={hostId} open={open} />
      {!m || !ask ? (
        money.error ? (
          <Failed title="Couldn’t load money" onRetry={money.reload} />
        ) : (
          <Loading label="Loading money" style={s.loading}>
            <Skeleton width={180} height={52} />
            <Skeleton width={220} height={16} />
            <Skeleton width="100%" height={layout.button} round />
            <Skeleton width="100%" height={200} />
          </Loading>
        )
      ) : (
        <>
          {money.error && (money.status === 0 ? <NoSignal asOf={money.asOf} /> : <Failed title="Couldn’t load money" onRetry={money.reload} />)}

          <View style={s.ready}>
            <Amount big style={s.big} words="Ready to ask: ">
              {rupees(b?.availablePaise ?? 0)}
            </Amount>
            <Amount style={s.readyLine}>{ask.line}</Amount>
          </View>
          <View style={s.ask}>
            <Wide
              label={waits ? 'On hold' : hidden && ask.go === 'payout' ? 'Request' : ask.label}
              disabled={!ask.go || waits}
              onPress={() => open(ask.go === 'bank' ? bankSheet(!!a) : { pathname: '/payout', params: { hostId, name: v.name } })}
            />
          </View>

          {b && parts.length > 0 && (
            <View style={s.card}>
              <GraphCard>
                <View style={s.cardHead}>
                  <Text style={s.cardTitle}>Your earnings</Text>
                  <Amount style={s.cardTotal}>{signed(b.earningsPaise)}</Amount>
                </View>
                <View style={s.bar} accessible accessibilityRole="image" accessibilityLabel={said(parts.map((p) => `${p.label} ${signed(p.paise)}`).join(', '))}>
                  {parts.map((p) => p.paise > 0 && <Swatch key={p.part} part={p.part} id={`bar-${p.part}`} style={[s.segment, { flex: p.paise }]} />)}
                </View>
                <View style={s.parts}>
                  {parts.map((p) => (
                    <View key={p.part} style={s.part}>
                      {p.paise > 0 ? <Swatch part={p.part} id={`key-${p.part}`} style={s.key} /> : <View style={s.key} />}
                      <View style={s.grow}>
                        <Text style={s.partLabel}>
                          <Figures>{p.label}</Figures>
                        </Text>
                        {p.note && <Amount style={s.note}>{p.note}</Amount>}
                      </View>
                      <Amount style={s.partValue}>{signed(p.paise)}</Amount>
                    </View>
                  ))}
                </View>
              </GraphCard>
            </View>
          )}

          {sum && (
            <>
              <Section title="How it adds up" aside="All time" />
              <View style={s.lines}>
                {sum.rows.map((r, i) => (
                  <Line key={r.label} label={r.label} note={r.note} value={signed(r.paise)} muted={i > 0} />
                ))}
                <View style={s.total}>
                  <Text style={s.totalLabel}>Your earnings</Text>
                  <Amount style={s.totalValue}>{signed(sum.total)}</Amount>
                </View>
              </View>
            </>
          )}

          {b && (
            <>
              <Section title="Cash at the counter" aside="This week" />
              <View style={s.lines}>
                <Line
                  label="Walk-ins paid in cash"
                  note={`${b.cash.walkIns} ${b.cash.walkIns === 1 ? 'walk-in' : 'walk-ins'} · not in payouts, no Orbit fee`}
                  value={rupees(b.cash.totalPaise)}
                />
              </View>
            </>
          )}

          {earned && earned.bars.length > 0 && (
            <View style={[s.card, s.graph]}>
              <GraphCard>
                <View style={s.cardHead}>
                  <Text style={s.cardTitle}>Earned a day</Text>
                  <Amount style={s.aside}>{`${signed(earned.total)} in ${earned.bars.length} days`}</Amount>
                </View>
                <Bars days={earned.bars} show={signed} label={`Earned a day for the last ${earned.bars.length} days: ${signed(earned.total)} in all`} />
              </GraphCard>
            </View>
          )}

          <Section title="Payouts" />
          {outs.length === 0 ? (
            <Text style={s.empty}>No payouts yet.</Text>
          ) : (
            <View style={s.lines}>
              {outs.map((p) => {
                const r = payoutRow(p, a, now);
                return (
                  <View key={p.id} style={s.line}>
                    <View style={s.grow}>
                      <View style={s.titleRow}>
                        <View style={[s.dot, p.status === 'paid' ? s.dotPaid : p.status === 'requested' ? s.dotAsked : s.dotOff]} />
                        <Amount style={s.label}>{r.title}</Amount>
                      </View>
                      {!!r.line && (
                        <Amount style={[s.note, s.indent]}>{r.line}</Amount>
                      )}
                    </View>
                    <Amount style={s.value}>{rupees(p.amountPaise)}</Amount>
                  </View>
                );
              })}
            </View>
          )}

          <Section title="Where you get paid" />
          <View style={s.lines}>
            {a ? (
              <Line
                label={`${a.bankName} ••${a.last4}`}
                note={
                  <>
                    <Figures>{a.state === 'verified' ? 'Verified' : a.state === 'rejected' ? `Not verified${a.reason ? `: ${a.reason}` : ''}` : a.until ? `Checking till ${dayLabel(Date.parse(a.until))}` : 'Checking'}</Figures>
                    {` · ${a.holder}`}
                  </>
                }
                right={!held && <PagePill label="Replace" onPress={() => open(bankSheet(true))} />}
              />
            ) : (
              <Line label="No bank account yet" note="Add one to be paid." right={!held && <PagePill label="Add" onPress={() => open(bankSheet(false))} />} />
            )}
          </View>

          {plan && (
            <>
              <Section title="Fee plan" />
              <View style={s.lines}>
                <Line label={plan.label} note={plan.note} show right={<PagePill label="Change" onPress={() => open('/feeplan')} />} />
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** Orbit's nudge while the host agreement isn't signed (NewMoneySign): payouts wait for it. Read again on each view. */
function AgreementSays({ hostId, open }: { hostId: string; open: (href: Href) => void }) {
  const got = useFresh<HostAgreement>(`agreement|${hostId}`, () => api.authed<HostAgreement>('GET', `/hosts/${hostId}/agreement`));
  const d = got.data;
  if (!d || d.current) return null;
  return (
    <OrbitSays
      title={d.owner ? 'Sign Orbit’s host agreement' : 'Orbit’s host agreement'}
      text={d.owner ? 'Payouts wait till you do.' : 'Payouts wait till the owner signs it.'}
      answers={[{ label: d.owner ? 'Read and sign' : 'Read it', onPress: () => open({ pathname: '/agreement', params: { hostId } }) }]}
    />
  );
}

/** A label and its grey line, with an amount or a button at the right. `show`: the line's amounts never hide (the fee plan). */
function Line({ label, note, value, muted = false, right, show = false }: { label: string; note?: ReactNode; value?: string; muted?: boolean; right?: ReactNode; show?: boolean }) {
  return (
    <View style={[s.line, !!right && s.lineCentered]}>
      <View style={s.grow}>
        <Amount style={s.label} show={show}>{label}</Amount>
        {!!note &&
          (typeof note === 'string' ? (
            <Amount style={s.note} show={show}>
              {note}
            </Amount>
          ) : (
            <Text style={s.note}>{note}</Text>
          ))}
      </View>
      {value !== undefined && <Amount style={[s.value, muted && s.muted]}>{value}</Amount>}
      {right}
    </View>
  );
}

/** A part's colour in the split (NewMoney): in your bank Lilac, ready Stone, asked a Lilac ring, not open yet hatched. */
function Swatch({ part, id, style }: { part: Part['part']; id: string; style: StyleProp<ViewStyle> }) {
  return (
    <View style={[style, part === 'paid' ? s.paid : part === 'ready' ? s.readyFill : part === 'asked' ? s.asked : s.waiting]}>
      {part === 'waiting' && (
        <Svg style={StyleSheet.absoluteFill}>
          <Defs>
            <Pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <Rect width={1.5} height={4} fill={stoneAt(0.5)} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  loading: { marginTop: 32, marginHorizontal: layout.side, gap: 12 },
  ready: { marginTop: 32, marginHorizontal: layout.side, gap: space.small },
  big: { ...figures, fontSize: 52, lineHeight: 56, letterSpacing: -1.5, color: color.text },
  readyLine: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.secondary },
  ask: { marginTop: 20, marginHorizontal: layout.side },
  card: { marginTop: 32, marginHorizontal: layout.side },
  graph: { marginTop: layout.section },
  cardHead: { marginBottom: 20, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  cardTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  cardTotal: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  aside: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  bar: { height: 14, flexDirection: 'row', gap: 3 },
  segment: { minWidth: 6, borderRadius: 4, overflow: 'hidden' },
  parts: { marginTop: 20, gap: 16 },
  part: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  key: { width: 12, height: 12, marginTop: 5, borderRadius: 3, overflow: 'hidden' },
  paid: { backgroundColor: color.accent },
  readyFill: { backgroundColor: color.text },
  asked: { borderWidth: 1.5, borderColor: color.accent },
  waiting: { backgroundColor: stoneAt(0.1) },
  partLabel: { fontFamily: font.medium, fontSize: 15, lineHeight: 22, color: color.text },
  partValue: { ...figures, fontSize: 15, lineHeight: 22, color: color.text },
  lines: { marginHorizontal: layout.side, gap: 20 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  lineCentered: { alignItems: 'center' },
  label: { fontFamily: font.text, fontSize: 16, lineHeight: 22, color: color.text },
  note: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  value: { ...figures, fontSize: 16, lineHeight: 22, color: color.text },
  muted: { color: color.secondary },
  total: { paddingTop: 20, borderTopWidth: 1, borderTopColor: stoneAt(0.24), flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 16 },
  totalLabel: { fontFamily: font.title, fontSize: 18, lineHeight: 24, color: color.text },
  totalValue: { ...figures, fontSize: 20, lineHeight: 24, color: color.text },
  empty: { marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  indent: { paddingLeft: 16 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  dotPaid: { backgroundColor: color.accent, borderColor: color.accent },
  dotAsked: { borderColor: color.accent },
  dotOff: { borderColor: stoneAt(0.4) },
});
