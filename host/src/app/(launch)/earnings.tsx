// Money, Event Partner's second tab (route `earnings`: Station has `/money`), in the new look (plan NB31 EVENT7; Event
// Partner canvas Money and MoneySign, approved 8 Dec, on Play Partner's Money). For the host's Admins, from GET
// /hosts/:id/money (X4, B8) and /stats (weeks), every figure the API's, arranged by launch/money.ts:
// - Hide amounts, one switch for every ₹ in the app (@orbit/mobile/amounts); the Fee plan row always shows.
// - Orbit's nudge while the host agreement isn't signed: payouts wait for it.
// - Ready to ask (the API's readyPaise) with one Request across the ready events (the payout sheet), its paise small
//   and grey, or Add where you get paid; after an ask, Request is off till something more is ready (no "Next ask" row: owner, Q2).
// - Your earnings split: in your bank, asked, ready, opens later; the parts add up to the earnings.
// - How it adds up, all time: ticket sales less refunds, commission and any included fee, to your earnings.
// - Earned a week, 12 bars, a tap reads one; Payouts with the UTR; Where you get paid (the bank sheet); Fee plan with
//   Change (the fee plan sheet).
// While a change of owner holds payouts or the bank account (EVENT27), Orbit says so at the top and those buttons go.
// A Venue host (readyPaise null) asks event by event, each open event's own Request (the sheet's per-event case).
// After a cancel (API2, B50; MoneyOwes, MoneyNetted): Ready less what its charge holds back, "You owe Orbit" in amber
// for what ready money doesn't cover, and the charge in How it adds up. Hidden while the API sends none of it.
import { type HostAgreement, type HostPage, type HostStats, moneyHeld } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { BarTag, TAG_ROOM } from '@orbit/mobile/charts';
import { dayLabel as axisDay } from '@orbit/mobile/format';
import { useLoad } from '@orbit/mobile/load';
import { OrbitSays } from '@orbit/mobile/orbitSays';
import { Amount, Figures, GraphCard, layout, PagePill, styles as ui, Wide } from '@orbit/mobile/parts';
import { Failed, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { functional } from '@orbit/tokens';
import { type Href, router } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';

import { useFresh, useHostMoney } from '../../hostMoney';
import { adminHosts, type Host, useHost } from '../../launch/host';
import { addsUp, askOf, dayLabel, istDate, type Part, payoutRows, planLine, whereItIs } from '../../launch/money';
import { Glow, Verified } from '../../launch/ui';
import { rupees } from '../../money';
import { api, useSession } from '../../session';
import { signed } from '../../station/money';
import { HideAmounts, Section } from '../../station/ui';

const CARET = require('../../../assets/tabs/caret.png');
const BAR_H = 120;

export default function Money() {
  const host = useHost();
  // Keyed by host: switching host starts the tab afresh.
  return host ? <MoneyTab key={host.id} host={host} /> : null;
}

function MoneyTab({ host }: { host: Host }) {
  const insets = useSafeAreaInsets();
  const onScroll = useTabBarScroll();
  const me = useSession()?.me;
  const { hidden, said } = useAmounts();
  const several = !!me && adminHosts(me).length > 1;
  const id = host.id;
  const money = useHostMoney(id);
  const stats = useFresh<HostStats>(`stats|${id}`, () => api.authed<HostStats>('GET', `/hosts/${id}/stats`));
  const page = useFresh<HostPage>(`host|${id}`, () => api.authed<HostPage>('GET', `/hosts/${id}`));
  const [week, setWeek] = useState<number | null>(null); // the bar tapped; none: this week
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
  const now = Date.now();
  const m = money.data;
  const a = m?.account ?? null;
  const bankSheet = (replace: boolean): Href => ({ pathname: '/bank', params: { hostId: id, name: host.name, ...(replace && { replace: '1' }) } });
  const held = moneyHeld(page.data?.ownership, now);
  const ask = m && askOf(m, now);
  const waits = !!held && (ask?.go === 'bank' || (ask?.go === 'payout' && held.payouts));
  const parts = m ? whereItIs(m, now) : [];
  const earned = parts.reduce((n, p) => n + p.paise, 0);
  const sum = m && addsUp(m);
  const plan = m && planLine(m.plan, m.feeIncluded);
  const outs = m ? payoutRows(m.payouts, a, now) : [];
  const weeks = stats.data?.weeks ?? [];
  const picked = week ?? weeks.length - 1;

  return (
    <View style={ui.page}>
      <Glow tint={host.bg} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              money.reload();
              stats.reload();
              page.reload(); // the tick
            }}
            tintColor={color.secondary}
          />
        }
      >
        <Pressable
          style={s.switcher}
          onPress={several ? () => router.push('/pick') : undefined}
          accessibilityRole={several ? 'button' : 'header'}
          accessibilityLabel={`${host.name}${page.data?.verified ? ', verified' : ''}${several ? '. Switch host' : ''}`}
        >
          <View style={[s.avatar, { backgroundColor: host.bg }]}>
            <Text style={[s.avatarText, { color: host.fg }]}>{host.initials}</Text>
          </View>
          <Text style={s.hostName} numberOfLines={1}>
            {host.name}
          </Text>
          {page.data?.verified && <Verified />}
          {several && <Image source={CARET} style={s.caret} />}
        </Pressable>
        <HideAmounts />
        {held && <OrbitSays title={held.title} text={held.line} />}
        <AgreementSays hostId={id} open={open} />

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

            {ask.byEvent ? (
              // A Venue host: its events are asked for one by one (the payout sheet's per-event case).
              <>
                {ask.byEvent.length > 0 && (
                  <View style={[s.lines, s.byEvent]}>
                    {ask.byEvent.map((e) => (
                      <Line
                        key={e.eventId}
                        label={e.title}
                        note={e.note}
                        value={rupees(e.paise)}
                        right={e.go && !held?.payouts ? <PagePill label="Request" onPress={() => open({ pathname: '/payout', params: { hostId: id, eventId: e.eventId, name: host.name } })} /> : undefined}
                      />
                    ))}
                  </View>
                )}
                {ask.go === 'bank' && !held && (
                  <View style={s.ask}>
                    <Wide label={ask.label} onPress={() => open(bankSheet(!!a))} />
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={s.ready}>
                  {ask.owes ? (
                    <Amount big style={s.big} accessibilityLabel={`You owe Orbit: ${rupees(ask.owes)}`}>
                      {signed(-ask.owes)}
                    </Amount>
                  ) : (
                    <Amount big style={s.big} words="Ready to ask: ">
                      {rupees(ask.ready)}
                    </Amount>
                  )}
                  <Amount style={[s.readyLine, !!ask.owes && s.amber]}>{ask.line}</Amount>
                </View>
                <View style={s.ask}>
                  <Wide
                    label={waits ? 'On hold' : hidden && ask.go === 'payout' ? 'Request' : ask.label}
                    disabled={!ask.go || waits}
                    onPress={() => open(ask.go === 'bank' ? bankSheet(!!a) : { pathname: '/payout', params: { hostId: id, name: host.name } })}
                  />
                </View>
              </>
            )}

            {parts.length > 0 && (
              <View style={s.card}>
                <GraphCard>
                  <View style={s.cardHead}>
                    <Text style={s.cardTitle}>Your earnings</Text>
                    <Amount style={s.cardTotal}>{signed(earned)}</Amount>
                  </View>
                  <View style={s.bar} accessible accessibilityRole="image" accessibilityLabel={said(parts.map((p) => `${p.label} ${signed(p.paise)}`).join(', '))}>
                    {parts.map((p) => p.paise > 0 && <Swatch key={p.part} part={p.part} id={`bar-${p.part}`} style={[s.segment, { flex: p.paise }]} />)}
                  </View>
                  <View style={s.parts}>
                    {parts.map((p) => (
                      <View key={p.part} style={s.part}>
                        {p.paise > 0 ? <Swatch part={p.part} id={`key-${p.part}`} style={s.key} /> : <View style={[s.key, p.part === 'owes' && s.owesKey]} />}
                        <View style={s.grow}>
                          <Text style={s.partLabel}>{p.label}</Text>
                          {p.note && <Amount style={s.note}>{p.note}</Amount>}
                        </View>
                        <Amount style={[s.partValue, p.part === 'owes' && s.amber]}>{signed(p.paise)}</Amount>
                      </View>
                    ))}
                  </View>
                </GraphCard>
              </View>
            )}

            {sum && sum.rows[0]!.paise > 0 && (
              <>
                <Section title="How it adds up" aside="All time" />
                <View style={s.lines}>
                  {sum.rows.map((r, i) => (
                    <Line key={r.label} label={r.label} note={r.note ?? undefined} value={signed(r.paise)} muted={i > 0} />
                  ))}
                  <View style={s.total}>
                    <Text style={s.totalLabel}>Your earnings</Text>
                    <Amount style={s.totalValue}>{signed(sum.total)}</Amount>
                  </View>
                </View>
              </>
            )}

            {weeks.some((w) => w.earningsPaise !== 0) && (
              <View style={[s.card, s.graph]}>
                <GraphCard>
                  <View style={s.cardHead}>
                    <Text style={s.cardTitle}>Earned a week</Text>
                    <Text style={s.aside}>
                      <Figures>{picked === weeks.length - 1 ? 'This week' : `Week of ${axisDay(weeks[picked]!.from)}`}</Figures>
                    </Text>
                  </View>
                  <WeekBars weeks={weeks} picked={picked} onPick={setWeek} />
                </GraphCard>
              </View>
            )}

            <Section title="Payouts" />
            {outs.length === 0 ? (
              <Text style={s.empty}>No payouts yet.</Text>
            ) : (
              <View style={s.lines}>
                {outs.map((p) => (
                  <View key={p.key} style={s.line}>
                    <View style={s.grow}>
                      <View style={s.titleRow}>
                        <View style={[s.dot, p.status === 'paid' ? s.dotPaid : p.status === 'requested' ? s.dotAsked : s.dotOff]} />
                        <Amount style={s.label}>{p.title}</Amount>
                      </View>
                      {!!p.line && (
                        <Amount style={[s.note, s.indent]}>{p.line}</Amount>
                      )}
                    </View>
                    <Amount style={s.value}>{rupees(p.paise)}</Amount>
                  </View>
                ))}
              </View>
            )}

            <Section title="Where you get paid" />
            <View style={s.lines}>
              {a ? (
                <Line
                  label={`${a.bankName} ••${a.last4}`}
                  note={
                    <>
                      <Figures>
                        {a.state === 'verified'
                          ? 'Verified'
                          : a.state === 'rejected'
                            ? `Not verified${a.reason ? `: ${a.reason}` : ''}`
                            : a.until
                              ? `Checking till ${dayLabel(istDate(Date.parse(a.until)))}`
                              : 'Checking'}
                      </Figures>
                      {` · ${a.holder}`}
                    </>
                  }
                  right={!held && <PagePill label="Replace" onPress={() => open(bankSheet(true))} />}
                />
              ) : (
                <Line label="No bank account yet" note="Orbit checks it within 72 hours." right={!held && <PagePill label="Add" onPress={() => open(bankSheet(false))} />} />
              )}
            </View>

            {plan && (
              <>
                <Section title="Fee plan" />
                <View style={s.lines}>
                  <Line label={plan.label} note={plan.note} show right={<PagePill label="Change" onPress={() => open({ pathname: '/feeplan', params: { hostId: id } })} />} />
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Orbit's nudge while the host agreement isn't signed (MoneySign): payouts wait for it. Read again on each view. */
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

/** Earned a week: 12 grey bars scaled to the highest, the one tapped (this week's, till one is) in Lilac with its amount on a tag. */
function WeekBars({ weeks, picked, onPick }: { weeks: HostStats['weeks']; picked: number; onPick: (i: number) => void }) {
  const { said } = useAmounts();
  const hi = Math.max(1, ...weeks.map((w) => w.earningsPaise));
  const heights = weeks.map((w) => Math.max(4, Math.round((Math.max(0, w.earningsPaise) / hi) * BAR_H)));
  const mid = weeks[Math.floor((weeks.length - 1) / 2)];
  return (
    <>
      <View style={s.weeks}>
        {weeks.map((w, i) => (
          <Pressable
            key={w.from}
            style={s.weekTap}
            onPress={() => onPick(i)}
            accessibilityRole="button"
            accessibilityLabel={said(`Week of ${axisDay(w.from)}: ${signed(w.earningsPaise)}`)}
            accessibilityState={{ selected: i === picked }}
          >
            <View style={[s.weekBar, { height: heights[i] }, i === picked && s.weekOn]} />
          </Pressable>
        ))}
        <BarTag heights={heights} i={picked} text={signed(weeks[picked]!.earningsPaise)} />
      </View>
      <View style={s.axis}>
        <Text style={s.axisText}>
          <Figures>{axisDay(weeks[0]!.from)}</Figures>
        </Text>
        {mid && (
          <Text style={s.axisText}>
            <Figures>{axisDay(mid.from)}</Figures>
          </Text>
        )}
        <Text style={s.axisText}>This week</Text>
      </View>
    </>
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

/** A part's colour in the split (Money): in your bank Lilac, ready Stone, asked a Lilac ring, opens later hatched. */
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

const AVATAR = 40;
const s = StyleSheet.create({
  switcher: { marginHorizontal: layout.side, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontFamily: font.title, fontSize: 17 },
  hostName: { flexShrink: 1, fontFamily: font.title, fontSize: 24, lineHeight: 30, color: color.text },
  caret: { width: 12, height: 12, tintColor: color.secondary },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  loading: { marginTop: 32, marginHorizontal: layout.side, gap: 12 },
  ready: { marginTop: 32, marginHorizontal: layout.side, gap: space.small },
  big: { ...figures, fontSize: 52, lineHeight: 56, letterSpacing: -1.5, color: color.text },
  amber: { color: functional.amber },
  owesKey: { borderWidth: 1.5, borderColor: functional.amber },
  readyLine: { fontFamily: font.text, fontSize: 15, lineHeight: 20, color: color.secondary },
  ask: { marginTop: 20, marginHorizontal: layout.side },
  byEvent: { marginTop: 32 },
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
  weeks: { height: BAR_H + TAG_ROOM, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  weekTap: { flex: 1, minWidth: 0, height: '100%', justifyContent: 'flex-end' },
  weekBar: { width: '100%', borderRadius: 3, backgroundColor: stoneAt(0.24) },
  weekOn: { backgroundColor: color.accent },
  axis: { marginTop: 8, flexDirection: 'row', justifyContent: 'space-between' },
  axisText: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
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
