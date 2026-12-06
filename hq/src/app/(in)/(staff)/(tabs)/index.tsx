import { type DashboardStats, type DayCount, navFor } from '@orbit/contract';
import { useLoad } from '@orbit/mobile/load';
import { color, font, space } from '@orbit/mobile/theme';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initials } from '../../../../account';
import { Charts, type Series, Sparkline } from '../../../../charts';
import { changeOf, plural, rupees, short } from '../../../../format';
import { api, useSession } from '../../../../session';
import { ChangePill, Header, MEDIUM, PagePill, Pill, Section, Stat, layout, styles as ui } from '../../../../ui';

const WEB = 'https://hq.heyorbit.in'; // Orbit HQ on the web, until each section is built here
const open = (path: string) => () => Linking.openURL(`${WEB}${path}`).catch(() => {});

// "Needs you": each count in `waiting` with its words and its Galaxy list (galaxy/src/app/(console)/).
const WAITING: { key: keyof NonNullable<DashboardStats['waiting']>; one: string; many?: string; href: string }[] = [
  { key: 'requests', one: 'event request', href: '/requests' },
  { key: 'support', one: 'support thread', href: '/support' },
  { key: 'reports', one: 'report', href: '/reports' },
  { key: 'refunds', one: 'failed refund', href: '/money/refunds' },
  { key: 'payouts', one: 'payout', href: '/money/payouts' },
  { key: 'payoutAccounts', one: 'payout account to check', many: 'payout accounts to check', href: '/money/payout-accounts' },
  { key: 'tickets', one: 'ticket', href: '/tickets' },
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
      return people ? { value: short(people.week), sub: `Sign-ups this week · ${short(people.total)} people`, days: people.days, now: people.week, last: people.prevWeek } : null;
    case 'Hosts and events':
      if (bookings)
        return { value: short(bookings.week), sub: events ? `Bookings this week · ${short(events.upcoming)} upcoming` : 'Bookings this week', days: bookings.days, now: bookings.week, last: bookings.prevWeek };
      return events ? { value: short(events.upcoming), sub: 'Events to come' } : null;
    case 'Money':
      return revenue ? { value: rupees(revenue.week), sub: `Paid this week · ${rupees(revenue.orbitWeek)} to Orbit`, days: revenue.days, now: revenue.week, last: revenue.prevWeek } : null;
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
  const dash = useLoad<DashboardStats>(me?.staff ? `dashboard|${me.id}` : null, () => api.authed<DashboardStats>('GET', '/galaxy/dashboard'));
  const [pulled, setPulled] = useState(false);
  const { data, error, reload } = dash;
  useEffect(() => setPulled(false), [data, error]); // each answer is a new object, so this runs once it lands
  if (!me?.staff) return null; // the gates above never let this happen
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
      <Header
        title="Orbit HQ"
        right={
          <Pressable onPress={() => router.push('/account')} accessibilityRole="button" accessibilityLabel="Your account" style={({ pressed }) => [s.me, pressed && ui.pressed]}>
            <View style={s.meInner}>
              <Text style={s.meText}>{initials(me.name)}</Text>
            </View>
          </Pressable>
        }
      />

      {data ? (
        <Glance d={data} />
      ) : error ? (
        <View style={s.state}>
          <Text style={s.stateText}>Couldn’t load today’s numbers.</Text>
          <Pill label="Try again" onPress={reload} />
        </View>
      ) : (
        <View style={s.state}>
          <ActivityIndicator color={color.secondary} />
        </View>
      )}
      {data && error && !pulled && <Text style={ui.note}>Couldn’t refresh. Pull down to try again.</Text>}

      <Section title="Sections" />
      <View style={s.rows}>
        {navFor(me.staff).map((section) => {
          const facts = data && factsFor(section.title, data);
          const change = facts?.now !== undefined ? changeOf(facts.now, facts.last) : null;
          return (
            <Pressable
              key={section.title}
              onPress={open(section.items[0]!.href)}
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
    people?.days?.length && { id: 'signups', title: 'Sign-ups', days: people.days, show: short },
    people?.active.days?.length && { id: 'active', title: 'Active people', days: people.active.days, show: short },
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
              return <PagePill key={w.key} count={short(n)} label={plural(n, w.one, w.many)} onPress={open(w.href)} />;
            })}
          </ScrollView>
        </>
      )}
    </>
  );
}

const ME = 44;
const s = StyleSheet.create({
  me: { width: ME, height: ME, borderRadius: ME / 2, borderWidth: 2, borderColor: color.border, backgroundColor: color.raised, justifyContent: 'center', alignItems: 'center' },
  meInner: { width: ME - 6, height: ME - 6, borderRadius: (ME - 6) / 2, backgroundColor: color.fill, justifyContent: 'center', alignItems: 'center' },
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
  rowValue: { fontFamily: MEDIUM, fontSize: 17, lineHeight: 22, color: color.text },
});
