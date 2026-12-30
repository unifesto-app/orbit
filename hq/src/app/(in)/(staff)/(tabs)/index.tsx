import { type DashboardStats, type DayCount, type InboxPage } from '@orbit/contract';
import { Charts, type Series, Sparkline } from '@orbit/mobile/charts';
import { changeOf, plural, rupees, short } from '@orbit/mobile/format';
import { DARK_TINT, Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { ChangePill, Header, MEDIUM, PagePill, Pill, Section, Stat, layout, styles as ui } from '@orbit/mobile/parts';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, figures, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ActivityIndicator, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { openPage } from '../../../../page';
import { homeSections } from '../../../../sections/model';
import { api, refreshMe, useSession } from '../../../../session';


// "Needs you": each count in `waiting` with its words and its Galaxy list (galaxy/src/app/(console)/).
const WAITING: { key: keyof NonNullable<DashboardStats['waiting']>; one: string; many?: string; href: string }[] = [
  { key: 'requests', one: 'event request', href: '/requests' },
  { key: 'verifyRequests', one: 'host to verify', many: 'hosts to verify', href: '/requests?kind=verify' },
  { key: 'ownerRequests', one: 'change of owner to answer', many: 'changes of owner to answer', href: '/requests?kind=owner' },
  { key: 'support', one: 'support thread', href: '/support' },
  { key: 'reports', one: 'report', href: '/reports' },
  { key: 'refundAsks', one: 'refund ask to answer', many: 'refund asks to answer', href: '/money/refunds' },
  { key: 'refunds', one: 'failed refund', href: '/money/refunds' },
  { key: 'payouts', one: 'payout', href: '/money/payouts' },
  { key: 'payoutAccounts', one: 'payout account to check', many: 'payout accounts to check', href: '/money/payout-accounts' },
  { key: 'tickets', one: 'ticket for you', many: 'tickets for you', href: '/tickets' },
  // Papers staff asked others to sign, still out; not the viewer's own (those are Account's My papers).
  { key: 'papers', one: 'paper out for signing', many: 'papers out for signing', href: '/documents' },
];

type Facts = { value: string; sub: string; days?: DayCount[]; now?: number; last?: number };

// A section row's number, line and change, from the dashboard (the plan's "Section screens" table). None for Content and
// Company, and none when the section's block isn't in the answer.
function factsFor(title: string, d: DashboardStats): Facts | null {
  const { people, events, bookings, revenue } = d;
  switch (title) {
    case 'Insights':
      return people ? { value: short(people.active.day), sub: 'Active today', days: people.active.days, now: people.active.week, last: people.active.prevWeek } : null;
    case 'Community':
      return people ? { value: short(people.week), sub: 'Sign-ups this week', days: people.days, now: people.week, last: people.prevWeek } : null;
    case 'Hosts and events':
      if (bookings)
        return { value: short(bookings.week), sub: 'Bookings this week', days: bookings.days, now: bookings.week, last: bookings.prevWeek };
      return events ? { value: short(events.upcoming), sub: 'Events to come' } : null;
    case 'Money':
      return revenue ? { value: rupees(revenue.week), sub: 'Paid this week', days: revenue.days, now: revenue.week, last: revenue.prevWeek } : null;
    default:
      return null;
  }
}

// Home (Take 1, hq-canvas/Home.dc.html): today's numbers, 30-day charts, what waits on this person and their sections.
// GET /galaxy/dashboard is read on open and on pull to refresh only: each read writes an audit row, so no polling and no
// reading again on focus. Every block is gated by a feature, so each part shows only when its block is in the answer.
// Only staff get here: (staff)/_layout.tsx shows No access to everyone else.
export default function Home() {
  const insets = useSafeAreaInsets();
  const me = useSession()?.me;
  const [pulled, setPulled] = useState(false); // a pull or Try again, until its answer lands
  const onTabScroll = useTabBarScroll(); // shrinks the tab bar on the way down
  const { data, error, reload } = useLoad<DashboardStats>(me?.staff ? `dashboard|${me.id}` : null, () =>
    api.authed<DashboardStats>('GET', '/galaxy/dashboard').then((r) => (setPulled(false), r)),
  );
  // The bell's dot: HQ's inbox count, read on coming into view (opening too) and on a pull. Only the count, so no audit
  // row and fine to read on focus, unlike the dashboard. A failed read leaves the dot as it was; a 404 is staff access
  // ended, so the dot goes and the account is read again for the staff gate to show No access.
  const [unread, setUnread] = useState(0);
  const readUnread = useCallback(() => {
    void api.authed<InboxPage>('GET', '/me/inbox?app=hq').then((r) => {
      if (r.ok) setUnread(r.data.unread);
      else if (r.status === 404) {
        setUnread(0);
        void refreshMe();
      }
    });
  }, []);
  useFocusEffect(readUnread);
  if (!me?.staff) return null; // the gates above never let this happen
  const refresh = () => {
    setPulled(true);
    reload();
    readUnread();
  };
  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={{ paddingTop: insets.top + space.big, paddingBottom: insets.bottom + layout.block }}
      scrollEventThrottle={16}
      onScroll={onTabScroll}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={refresh} tintColor={color.secondary} />}
    >
      <Svg style={s.wash} height={WASH + WASH_OVER} pointerEvents="none">
        <Defs>
          <LinearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.accent} stopOpacity={0.16} />
            <Stop offset="0.5" stopColor={color.accent} stopOpacity={0.05} />
            <Stop offset="1" stopColor={color.accent} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={WASH_OVER} fill={color.accent} fillOpacity={0.16} />
        <Rect y={WASH_OVER} width="100%" height={WASH} fill="url(#wash)" />
      </Svg>
      <Header
        title="Orbit HQ"
        right={
          <View style={s.buttons}>
            <Pressable
              onPress={() => router.push('/notifications')}
              accessibilityRole="button"
              accessibilityLabel={unread > 0 ? 'Notifications, unread' : 'Notifications'}
              style={({ pressed }) => pressed && ui.pressed}
            >
              <Glass tint={DARK_TINT} style={ui.round}>
                <Svg width={20} height={20} viewBox="0 0 20 20">
                  <Path d="M10 2.75a5 5 0 0 0-5 5v3.1l-1.5 2.4h13l-1.5-2.4v-3.1a5 5 0 0 0-5-5Z" fill="none" stroke={color.text} strokeWidth={1.6} strokeLinejoin="round" />
                  <Path d="M8 16a2.1 2.1 0 0 0 4 0" fill="none" stroke={color.text} strokeWidth={1.6} strokeLinecap="round" />
                </Svg>
                {unread > 0 && <View style={s.dot} />}
              </Glass>
            </Pressable>
            <Pressable onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel="Your account" style={({ pressed }) => [s.me, pressed && ui.pressed]}>
              <View style={s.meInner}>
                {me.photo ? (
                  <Image source={{ uri: me.photo }} style={s.meInner} accessibilityIgnoresInvertColors />
                ) : (
                  <Text style={s.meText}>{initials(me.name)}</Text>
                )}
              </View>
            </Pressable>
          </View>
        }
      />

      {data ? (
        <Glance d={data} />
      ) : error && !pulled ? (
        <View style={s.state}>
          <Text style={s.stateText}>Couldn’t load today’s numbers.</Text>
          <Pill label="Try again" onPress={refresh} />
        </View>
      ) : (
        <View style={s.state}>
          <ActivityIndicator color={color.secondary} />
        </View>
      )}
      {data && error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}

      <Section title="Sections" />
      <View style={s.rows}>
        {homeSections(me.staff).map(({ section, key }) => {
          const facts = data && factsFor(section.title, data);
          const change = facts?.now !== undefined ? changeOf(facts.now, facts.last) : null;
          return (
            <Pressable
              key={section.title}
              onPress={() => router.push(`/section/${key}`)}
              accessibilityRole="button"
              accessibilityLabel={facts ? `${section.title}, ${facts.sub}, ${facts.value}${change ? `, ${change.text}` : ''}` : section.title}
              style={({ pressed }) => [s.row, pressed && ui.pressed]}
            >
              <View style={s.rowText}>
                <Text style={s.rowTitle} numberOfLines={1}>
                  {section.title}
                </Text>
                {facts && (
                  <Text style={s.rowSub} numberOfLines={1}>
                    {facts.sub}
                  </Text>
                )}
              </View>
              {facts?.days && facts.days.length > 0 && <Sparkline days={facts.days} down={change?.dir === 'down'} />}
              {facts && (
                <View style={s.rowEnd}>
                  <Text style={s.rowValue} numberOfLines={1}>
                    {facts.value}
                  </Text>
                  {facts.now !== undefined && <ChangePill now={facts.now} last={facts.last} />}
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

/** Today's grid, the charts and Needs you, from whichever blocks the answer holds. */
function Glance({ d }: { d: DashboardStats }) {
  const { people, bookings, revenue, waiting } = d;
  const today = [
    people && { label: 'Active', value: short(people.active.day), now: people.active.week, last: people.active.prevWeek },
    people && { label: 'Sign-ups', value: short(people.today), now: people.week, last: people.prevWeek },
    bookings?.today !== undefined && { label: 'Bookings', value: short(bookings.today), now: bookings.week, last: bookings.prevWeek },
    revenue?.today !== undefined && { label: 'Paid', value: rupees(revenue.today), now: revenue.week, last: revenue.prevWeek },
  ].filter((t) => !!t);
  const series: Series[] = [
    people?.active.days?.length && { id: 'active', title: 'Active people', days: people.active.days, show: short },
    people?.days?.length && { id: 'signups', title: 'Sign-ups', days: people.days, show: short },
    bookings?.days?.length && { id: 'bookings', title: 'Bookings', days: bookings.days, show: short },
    revenue?.days?.length && { id: 'paid', title: 'Paid by buyers', days: revenue.days, show: rupees },
  ].filter((x): x is Series => !!x);
  const asks = waiting ? WAITING.filter((w) => (waiting[w.key] ?? 0) > 0) : [];
  return (
    <>
      {today.length > 0 && (
        <View style={s.grid}>
          {today.map((t) => (
            <View key={t.label} style={s.cell}>
              <Stat value={t.value} label={t.label} change={<ChangePill now={t.now} last={t.last} />} />
            </View>
          ))}
        </View>
      )}
      <Charts series={series} />
      {asks.length > 0 && waiting && (
        <>
          <Section title="Needs you" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.asks}>
            {asks.map((w) => {
              const n = waiting[w.key]!;
              return <PagePill key={w.key} count={short(n)} label={plural(n, w.one, w.many)} onPress={() => openPage(w.href)} />;
            })}
          </ScrollView>
        </>
      )}
    </>
  );
}

const ME = 44;
const WASH = 360; // the accent wash at the top, which scrolls with the page
const WASH_OVER = 400; // its top shade carried on above the page, so a pull down never bares the band behind the status bar
const s = StyleSheet.create({
  wash: { position: 'absolute', top: -WASH_OVER, left: 0, right: 0 },
  me: { width: ME, height: ME, borderRadius: ME / 2, borderWidth: 2, borderColor: color.border, backgroundColor: color.raised, justifyContent: 'center', alignItems: 'center' },
  meInner: { width: ME - 6, height: ME - 6, borderRadius: (ME - 6) / 2, backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: space.small },
  dot: { position: 'absolute', top: 9, right: 10, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.ground, backgroundColor: color.accent },
  meText: { fontFamily: font.title, fontSize: 16, color: color.text },
  state: { marginTop: layout.block, marginHorizontal: layout.side, minHeight: 120, justifyContent: 'center', alignItems: 'center', gap: layout.heading },
  stateText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  grid: { marginTop: layout.block, marginHorizontal: layout.side, flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.block, columnGap: 16 },
  cell: { width: '47%', flexGrow: 1 },
  asks: { paddingHorizontal: layout.side, gap: space.small },
  rows: { gap: layout.block },
  row: { paddingHorizontal: layout.side, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 16 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: MEDIUM, fontSize: 16, lineHeight: 22, color: color.text },
  rowSub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  rowEnd: { width: 76, alignItems: 'flex-end', gap: 4 },
  rowValue: { ...figures, fontSize: 17, lineHeight: 22, color: color.text },
});
