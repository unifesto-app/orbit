// An event's page in the new look (EVENT5, plan NB31; boards Event and EventMore in
// docs/context/artifacts/event-partner-canvas, approved 23 Dec 2026), from a row or Tonight's title in Events. Top down:
// - Back, the title, Edit (src/app/edit.tsx) and the menu: View page (heyorbit.in in the phone's browser), Share, and
//   Cancel event (src/app/cancel.tsx) while it's published and not ended;
// - the tickets sold, with what sold today, "Sold of 120 · Filling fast" and the bar; when, at what time and where;
// - a pill for the refund asks that are the host's to answer, which opens their sheet (src/app/refund.tsx, EVENT11);
// - Tickets sold: the running total since sales opened, its moments marked, or By day (the last 14); Sold a day alone
//   without a total (one day, no sales, an API without moments);
// - once its door has closed, the share of people who loved it and the reasons they picked (EVENT32), between Tickets and Money;
// - Tickets per type, then Money (the Money tab) and Messages (src/app/messages.tsx).
// Between them, Answers (src/app/answers.tsx, EVENT18) once a buyer has answered the host's questions.
// From GET /events/:id, /events/:id/stats and /events/:id/tickets, /hosts/:id/money (this event's entry),
// /hosts/:id/refund-requests?event= and /events/:id/announcements.
// An Event lead's own event (EVENT13; board LeadEvent and EventMore role lead, approved 8 Dec) is where they land: their
// account circle in place of Back (Back when it was opened over something, from a push or the Inbox), no tabs, a menu without Cancel event, a Door pill (the scanner), Money as the event's
// own statement (src/app/lead-money.tsx, from GET /events/:id/money), no refund asks (the host's), and the Inbox circle.
// A draft has no page yet: an Admin sent here (a venue's yes or no to its ask, src/notices.ts) goes on to its editor.
// Until API1 is deployed a lead's reads answer 404: the page's failed state.
import { type EventAnnouncements, type EventAnswers, type EventMoney, type EventStats, type HostEventMoney, indiaDay, type RefundAsk, soldTotal, type TeamEvent, type TicketType } from '@orbit/contract';
import { useAmounts } from '@orbit/mobile/amounts';
import { Bars, TotalChart } from '@orbit/mobile/charts';
import { clock, dayLabel, plural, rupeesWhole, whole } from '@orbit/mobile/format';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { markOf } from '@orbit/mobile/mark';
import { Amount, Figures, GraphCard, Header, layout, PagePill, Section, Segments, styles as ui } from '@orbit/mobile/parts';
import { Failed, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { Redirect, router, useFocusEffect, useLocalSearchParams, useNavigation, useRoute } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { useHostMoney } from '../../hostMoney';
import { InboxButton } from '../../inboxButton';
import { PushAsk } from '../../push';
import { canCancel, capacityOf, factsLine, hostRefunds, soldLine, soldOf, ticketRow, todayCount } from '../../launch/cancel';
import { adminHosts, eventSeats, toEditor } from '../../launch/hosts';
import { lovedView } from '../../launch/loved';
import { answersLine } from '../../launch/questions';
import { sawEvent } from '../../launch/widgets';
import { api, useSession } from '../../session';

const CHEVRON = require('../../../assets/tabs/chevron.png');
const WEB = 'https://heyorbit.in';
const back = () => (router.canGoBack() ? router.back() : router.replace('/events'));
const SIDE = 16;

export default function EventPage() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useSession()?.me;
  // Their lead seat on this event; null for an Admin of its host (eventSeats leaves those out): the page as before.
  const lead = (me && eventSeats(me).find((x) => x.eventId === id && x.role === 'lead')) || null;
  // Opened over another screen, not landed on. Its own place in the stack, not canGoBack: that is also true under a sheet.
  const { key } = useRoute();
  const over = (useNavigation().getState()?.routes.findIndex((r) => r.key === key) ?? 0) > 0;
  // No Admin seat and no seat on this event (it ended, with another still held): Try again lands them where they are now.
  const gone = !!me && !lead && !adminHosts(me).length;
  const [retrying, setRetrying] = useState(false); // Try again, until the event and its stats answer: the skeleton shows
  const answered = <T,>(r: T) => (setRetrying(false), r);
  const event = useLoad<TeamEvent>(id ? `event|${id}` : null, () => api.authed<TeamEvent>('GET', `/events/${id}`).then(answered));
  const stats = useLoad<EventStats>(id ? `eventStats|${id}` : null, () => api.authed<EventStats>('GET', `/events/${id}/stats`).then(answered));
  const tickets = useLoad<TicketType[]>(id ? `tickets|${id}` : null, () => api.authed<TicketType[]>('GET', `/events/${id}/tickets`));
  const notes = useLoad<EventAnnouncements>(id ? `announcements|${id}` : null, () => api.authed<EventAnnouncements>('GET', `/events/${id}/announcements`));
  const e = event.data;
  // The host's own reads (refund asks, its money) are an Admin's; a lead reads the event's statement instead.
  const hostId = lead ? null : e?.hostId;
  const asks = useLoad<RefundAsk[]>(hostId ? `asks|${hostId}|${id}` : null, () => api.authed<RefundAsk[]>('GET', `/hosts/${hostId}/refund-requests?event=${id}`));
  const money = useHostMoney(hostId); // read again on focus by itself
  const own = useLoad<EventMoney>(lead && id ? `eventMoney|${id}` : null, () => api.authed<EventMoney>('GET', `/events/${id}/money`));
  // The Answers row's line alone; the answers aren't kept here. Not in `all`: a failed read leaves the row as it
  // was, nothing else. Not read where the event says it has no questions, stopped ones too; one that doesn't say is asked.
  const told = useLoad<string>(e && e.questions?.length !== 0 ? `answers|${id}` : null, async () => {
    const r = await api.authed<EventAnswers>('GET', `/events/${id}/answers`);
    return r.ok ? { ok: true, data: answersLine(r.data) } : r;
  });
  const [menu, setMenu] = useState(false);
  // The widgets on the home and lock screens show the same (src/widgets.ts).
  const at = stats.asOf;
  const led = !!lead;
  useEffect(() => {
    if (e && stats.data && at) sawEvent(e, stats.data, at, led);
  }, [e, stats.data, at, led]);

  const all = [event, stats, tickets, notes, asks, own];
  const reloadAll = () => {
    for (const l of all) l.reload();
    money.reload();
    told.reload();
  };
  // Back from Edit, Cancel or Messages, what changed shows; the first view is the load itself.
  const seen = useRef(false);
  const again = useRef(reloadAll);
  again.current = reloadAll;
  useFocusEffect(
    useCallback(() => {
      if (seen.current) again.current();
      seen.current = true;
    }, []),
  );

  // In place of this page, so Back from the editor doesn't come here again. A lead's draft stays: it's where they land.
  if (e && me && toEditor(me, e)) return <Redirect href={{ pathname: '/edit', params: { id: e.id } }} />;

  const now = Date.now();
  const st = stats.data;
  const broken = [...all, money].filter((l) => l.error);
  const offline = broken.some((l) => l.status === 0);
  const oldest = broken.reduce<Date | null>((at, l) => (l.asOf && (!at || l.asOf < at) ? l.asOf : at), null);
  const retry = () => {
    if (gone) return router.replace('/');
    setRetrying(true);
    reloadAll();
  };
  const link = e ? `${WEB}/event/${e.slug}` : WEB;
  const right = e && (
    <>
      {e.status !== 'cancelled' && (
        <Pressable onPress={() => router.push({ pathname: '/edit', params: { id: e.id } })} accessibilityRole="button" style={({ pressed }) => pressed && ui.pressed}>
          <Glass style={s.edit}>
            <Text style={s.buttonText}>Edit</Text>
          </Glass>
        </Pressable>
      )}
      <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="More" style={({ pressed }) => pressed && ui.pressed}>
        <Glass style={s.round}>
          <Svg width={18} height={18} viewBox="0 0 18 18">
            {[3.5, 9, 14.5].map((cx) => (
              <Circle key={cx} cx={cx} cy={9} r={1.6} fill={color.text} />
            ))}
          </Svg>
        </Glass>
      </Pressable>
    </>
  );

  return (
    <View style={ui.page}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big + (lead ? 72 : 0) }}>
        {(lead || gone) && me && !over ? (
          <View style={ui.header}>
            <You id={me.id} name={me.name} />
            <Text style={[ui.title, ui.titleBack]} accessibilityRole="header" numberOfLines={1}>
              {e?.title ?? ''}
            </Text>
            {right}
          </View>
        ) : (
          <Header title={e?.title ?? ''} onBack={back} right={right} />
        )}
        {lead && <PushAsk />}

        {!retrying && ((!e && event.error) || (!st && stats.error)) ? (
          <Failed title="Couldn’t load this event" onRetry={retry} />
        ) : !e || !st || retrying ? (
          <Skeletons />
        ) : (
          <>
            {broken.length > 0 && (offline ? <NoSignal asOf={oldest} /> : <Failed title="Couldn’t load this event" line={oldest ? `As of ${clock(oldest)}` : ''} onRetry={retry} />)}
            <Body e={e} st={st} tickets={tickets.data ?? []} asks={asks.data} entry={lead ? own.data : money.data?.events.find((m) => m.eventId === e.id)} notes={notes.data} told={told.status === 404 ? null : told.data} now={now} lead={!!lead} />
          </>
        )}
      </ScrollView>
      {lead && <InboxButton style={[s.inbox, { bottom: Math.max(insets.bottom, 22) }]} />}

      {e && (
        <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
          <Pressable style={s.shade} onPress={() => setMenu(false)} accessibilityRole="button" accessibilityLabel="Close menu" />
          <Glass style={[s.menu, { top: insets.top + 12 + 52 }]}>
            <View accessibilityRole="menu" accessibilityLabel={`More for ${e.title}`}>
              <Item label="View page" onPress={() => (setMenu(false), void Linking.openURL(link).catch(() => {}))} />
              <Item label="Share" onPress={() => (setMenu(false), void Share.share({ message: `${e.title} ${link}` }).catch(() => {}))} />
              {!lead && canCancel(e, now) && (
                <>
                  <View style={s.menuLine} />
                  <Item label="Cancel event" onPress={() => (setMenu(false), router.push({ pathname: '/cancel', params: { id: e.id, title: e.title } }))} />
                </>
              )}
            </View>
          </Glass>
        </Modal>
      )}
    </View>
  );
}

function Item({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="menuitem" style={({ pressed }) => [s.item, pressed && s.itemOn]}>
      <Text style={s.itemText}>{label}</Text>
    </Pressable>
  );
}

function Body({
  e,
  st,
  tickets,
  asks,
  entry,
  notes,
  told,
  now,
  lead,
}: {
  e: TeamEvent;
  st: EventStats;
  tickets: TicketType[];
  asks: RefundAsk[] | null;
  entry: Pick<HostEventMoney, 'earningsPaise' | 'opensAt'> | null | undefined;
  notes: EventAnnouncements | null;
  told: string | null;
  now: number;
  lead: boolean;
}) {
  const { seen, said } = useAmounts();
  const sold = soldOf(st.types);
  const cap = capacityOf(st.types);
  const today = todayCount(st.days, now);
  const days = st.days.slice(-14).map((d) => ({ day: d.day, count: d.tickets }));
  const total = soldTotal(st.days, st.moments, now);
  const [show, setShow] = useState<'Total' | 'By day'>('Total');
  const refunds = asks ? hostRefunds(asks) : 0;
  const price = new Map(tickets.map((t) => [t.id, t.pricePaise]));
  const facts = factsLine(e);
  const opens = entry?.opensAt && Date.parse(entry.opensAt) > now ? entry.opensAt : null;
  const moneySub = entry ? `${rupeesWhole(entry.earningsPaise)} earned${opens ? ` · payout opens ${indiaDay(opens)}` : ''}` : '';
  const on = notes ? Object.values(notes.autoMessages).filter(Boolean).length : 0;
  const messagesSub = notes ? `${on} automatic on · ${notes.items.length} sent` : '';
  const loved = lovedView(st.loved);

  return (
    <>
      <View style={s.hero}>
        <View style={s.heroTop}>
          <Text style={s.big}>{whole(sold)}</Text>
          {today > 0 && (
            <View style={s.today}>
              <Text style={s.todayText}>{`+${today} today`}</Text>
            </View>
          )}
        </View>
        <Text style={s.sub}>
          <Figures>{soldLine(e, st.types, tickets, now)}</Figures>
        </Text>
        {cap !== null && cap > 0 && (
          <View style={s.track} accessible accessibilityRole="image" accessibilityLabel={`${sold} of ${cap} sold`}>
            <View style={[s.fill, { width: `${Math.min(100, (sold / cap) * 100)}%` }]} />
          </View>
        )}
      </View>
      {!!facts && (
        <Text style={s.facts}>
          <Figures>{facts}</Figures>
        </Text>
      )}
      {lead && e.status !== 'cancelled' && (
        <View style={s.pills}>
          <PagePill label="Door" onPress={() => router.push({ pathname: '/scan', params: { hostId: e.hostId, eventId: e.id, title: e.title } })} />
        </View>
      )}
      {refunds > 0 && (
        <View style={s.pills}>
          <PagePill count={String(refunds)} label={plural(refunds, 'refund request')} onPress={() => router.push({ pathname: '/refund', params: { host: e.hostId, event: e.id } })} />
        </View>
      )}

      {days.length > 0 && (
        <View style={s.chart}>
          <GraphCard>
            <View style={s.chartHead}>
              <Text style={s.chartTitle}>{total ? 'Tickets sold' : 'Sold a day'}</Text>
              {total && <Segments label="Show" options={['Total', 'By day']} value={show} onChange={setShow} />}
            </View>
            {total && show === 'Total' ? <TotalChart total={total} /> : <Bars days={days} label={`Tickets sold a day since ${dayLabel(days[0]!.day)}`} />}
          </GraphCard>
        </View>
      )}

      {st.types.length > 0 && (
        <>
          <Section title="Tickets" />
          <View style={s.rows}>
            {st.types.map((t) => {
              const r = ticketRow(t, price.get(t.id));
              return (
                <View key={t.id} style={s.ticket} accessible accessibilityLabel={said(`${t.name}, ${r.price ? `${r.price}, ` : ''}${r.value}`)}>
                  <View style={s.rowText}>
                    <Text style={s.rowTitle} numberOfLines={1}>
                      {seen(t.name)}
                    </Text>
                    {!!r.price && (
                      <Amount style={s.sub} numberOfLines={1}>
                        {r.price}
                      </Amount>
                    )}
                  </View>
                  <View style={s.mini}>{r.share !== null && <View style={[s.fill, { width: `${r.share * 100}%` }]} />}</View>
                  <Text style={s.value}>{r.value}</Text>
                </View>
              );
            })}
          </View>
        </>
      )}

      {loved && (
        <View style={s.loved}>
          <View style={s.lovedHead} accessible accessibilityLabel={loved.spoken}>
            <Text style={s.lovedShare}>{loved.share}</Text>
            <Text style={s.sub}>
              <Figures>{loved.words}</Figures>
            </Text>
          </View>
          {loved.reasons.length > 0 && (
            <View style={s.rows}>
              {loved.reasons.map((r) => (
                <View key={r.label} style={s.ticket} accessible accessibilityLabel={`${r.label}, picked by ${whole(r.count)}`}>
                  <View style={s.rowText}>
                    <Text style={s.rowTitle}>{r.label}</Text>
                  </View>
                  <View style={s.mini}>
                    <View style={[s.fill, { width: `${r.share * 100}%` }]} />
                  </View>
                  <Text style={[s.value, s.lovedCount]}>{whole(r.count)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      <View style={[s.rows, s.more]}>
        <Opens title="Money" sub={moneySub} onPress={() => (lead ? router.push({ pathname: '/lead-money', params: { id: e.id } }) : router.dismissTo('/earnings'))} />
        {!!told && <Opens title="Answers" sub={told} onPress={() => router.push({ pathname: '/answers', params: { id: e.id } })} />}
        <Opens title="Messages" sub={messagesSub} onPress={() => router.push({ pathname: '/messages', params: { id: e.id, title: e.title } })} />
      </View>
    </>
  );
}

// The lead's account circle, where Back is for an Admin: their initials, opening Account (Sign out, Delete account).
function You({ id, name }: { id: string; name: string | null }) {
  const m = markOf({ id, name: name ?? '' });
  return (
    <Pressable onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel={`${name ? `${name}, ` : ''}Event lead. Account`} style={({ pressed }) => pressed && ui.pressed}>
      <View style={s.you}>
        <View style={[s.youIn, { backgroundColor: m.bg }]}>
          <Text style={[s.youText, { color: m.fg }]}>{m.initials}</Text>
        </View>
      </View>
    </Pressable>
  );
}

// A row that opens a page: its title, its line in figures, and a >.
function Opens({ title, sub, onPress }: { title: string; sub: string; onPress: () => void }) {
  const { said } = useAmounts();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={said(sub ? `${title}, ${sub}` : title)} style={({ pressed }) => [s.row, pressed && ui.pressed]}>
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {!!sub && (
          <Amount style={s.sub} numberOfLines={1}>
            {sub}
          </Amount>
        )}
      </View>
      <Image source={CHEVRON} style={s.chevron} />
    </Pressable>
  );
}

// Loading: the number and its line, the chart, the ticket rows, as soft blocks.
function Skeletons() {
  return (
    <Loading label="Loading this event" style={s.skeleton}>
      <View style={s.skGap}>
        <Skeleton width={96} height={52} />
        <Skeleton width={160} height={14} />
        <Skeleton width="100%" height={6} />
        <Skeleton width={220} height={16} />
      </View>
      <Skeleton width="100%" height={196} />
      {[140, 120, 160].map((w) => (
        <View key={w} style={s.skGap}>
          <Skeleton width={w} height={16} />
          <Skeleton width={72} height={12} />
        </View>
      ))}
    </Loading>
  );
}

const s = StyleSheet.create({
  you: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: stoneAt(0.24), backgroundColor: stoneAt(0.14), alignItems: 'center', justifyContent: 'center' },
  youIn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  youText: { ...figures, fontSize: 14 },
  inbox: { position: 'absolute', right: SIDE },
  edit: { height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', overflow: 'hidden' },
  round: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  buttonText: { fontFamily: font.label, fontSize: 14, color: color.text },
  hero: { marginTop: layout.block, marginHorizontal: layout.side, gap: space.small },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  big: { ...figures, fontSize: 52, lineHeight: 52, letterSpacing: -1.5, color: color.text },
  today: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: color.accent },
  todayText: { ...figures, fontSize: 12, lineHeight: 16, color: color.onAccent },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  track: { marginTop: 4, height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: color.accent },
  facts: { marginTop: 16, marginHorizontal: layout.side, fontFamily: font.text, fontSize: 15, lineHeight: 22, color: color.text },
  pills: { marginTop: 16, marginHorizontal: layout.side, flexDirection: 'row', gap: space.small },
  chart: { marginTop: layout.block, marginHorizontal: layout.side },
  chartHead: { marginBottom: 16, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  chartTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  rows: { gap: layout.block },
  more: { marginTop: layout.section },
  loved: { marginTop: layout.section, gap: layout.block },
  lovedHead: { marginHorizontal: layout.side, gap: space.small },
  lovedCount: { width: 48 }, // counts alone, so the reason gets the room
  lovedShare: { ...figures, fontSize: 40, lineHeight: 40, letterSpacing: -1.2, color: color.text },
  ticket: { paddingHorizontal: layout.side, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16 },
  mini: { width: 72, height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' },
  value: { ...figures, width: 80, textAlign: 'right', fontSize: 16, lineHeight: 22, color: color.text },
  row: { paddingHorizontal: layout.side, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  chevron: { width: 16, height: 16, tintColor: color.secondary },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8,8,10,0.45)' },
  menu: { position: 'absolute', right: layout.side, width: 232, padding: 6, borderRadius: layout.corner, borderCurve: 'continuous', overflow: 'hidden' },
  menuLine: { marginVertical: 4, marginHorizontal: 14, height: StyleSheet.hairlineWidth, backgroundColor: color.border },
  item: { height: 48, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center' },
  itemOn: { backgroundColor: stoneAt(0.08) },
  itemText: { fontFamily: font.text, fontSize: 16, color: color.text },
  skeleton: { marginTop: layout.block, marginHorizontal: layout.side, gap: layout.block },
  skGap: { gap: space.small },
});
