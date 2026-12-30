// Events, Event Partner's first tab, in the new look (plan NB31, EVENT4; approved 23 Dec 2026, boards in
// docs/context/artifacts/event-partner-canvas: Main, EventsNew, EventsLoading, EventsOffline, EventsFailed). Top down:
// - the host switcher, with the verified tick, and New event (the sheet, src/app/new.tsx);
// - Tonight (or Today, Tomorrow) while an event's check-in is open: who's in of the tickets sold, Scan and Find someone
//   (src/app/scan.tsx; check-in is open from 24 hours before the start until 3 hours after the end, launch/day.ts);
// - This week: tickets sold and earned against last week; the 30-day charts once anything has sold;
// - Needs you: refund requests that are the host's to answer (the sheet, src/app/refund.tsx), a payout ready, accepted
//   invites waiting for this Admin to confirm;
// - Coming up and Drafts as open rows (an event opens its page, a draft the editor), and Past folded into one row that opens in place.
// - Shows you’re on (EVENT25, launch/shows.ts), after Coming up: other hosts' events with this host on them, each opening
//   its sheet (launch/showSheet.tsx); the past ones fold into a row in Past. With no event of the host's own, they come
//   first, without This week and the empty Coming up.
// A new host gets "Nothing coming up yet" and no charts; while loading, a skeleton; offline, "No signal · As of" over the
// page as last loaded; nothing loaded, "Couldn’t load your events" with Try again.
// From GET /hosts/:id/events, /shows, /stats, /money (readyPaise), /team (invites), /refund-requests and /hosts/:id (verified),
// each per host.
import { type HostEvents, type HostPage, type HostShow, type HostShows, type HostStats, moneyHeld, type RefundAsk } from '@orbit/contract';
import { Charts, type Series, Sparkline } from '@orbit/mobile/charts';
import { clock, plural, rupees, short } from '@orbit/mobile/format';
import { Glass } from '@orbit/mobile/glass';
import { useLoad } from '@orbit/mobile/load';
import { ChangePill, Figures, layout, PagePill, Stat, styles as ui } from '@orbit/mobile/parts';
import { Failed, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, font, space } from '@orbit/mobile/theme';
import { router, useFocusEffect } from 'expo-router';
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHostMoney } from '../../hostMoney';
import { hostRefunds } from '../../launch/cancel';
import { anySales, asks, doorLine, doorOf, draftLine, pastLine, sections, soldLine } from '../../launch/day';
import { adminHosts, type Host, onPick, useHost } from '../../launch/host';
import { asRead, noEvents, showLine, showsOn } from '../../launch/shows';
import { ShowSheet } from '../../launch/showSheet';
import { sawHost } from '../../launch/widgets';
import { Glow, Verified } from '../../launch/ui';
import { PushAsk } from '../../push';
import { api, refreshMe, useSession } from '../../session';

const CARET = require('../../../assets/tabs/caret.png');
const SCAN = require('../../../assets/tabs/scan.png');
const FIND = require('../../../assets/tabs/find.png');
const CHEVRON = require('../../../assets/tabs/chevron.png');

type Row = HostEvents['upcoming'][number];
type Listed = Row & { startsAt: string };
type TeamList = { invites: { accepted: boolean; addedBy: string }[] }; // GET /hosts/:id/team, the part read here
const edit = (id: string) => router.push({ pathname: '/edit', params: { id } });
const open = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });
const ASK_TO = { payout: '/earnings', invites: '/team' } as const;

export default function Events() {
  const host = useHost();
  const me = useSession()?.me;
  // Keyed by host: switching host starts afresh, Past folded again.
  return host && me ? <EventsOf key={host.id} host={host} me={me.id} several={adminHosts(me).length > 1} /> : null;
}

function EventsOf({ host, me, several }: { host: Host; me: string; several: boolean }) {
  const insets = useSafeAreaInsets();
  const onScroll = useTabBarScroll();
  const [pulled, setPulled] = useState(false); // a pull, until the events answer
  const [retrying, setRetrying] = useState(false); // Try again, until the events answer: the skeleton shows
  const [pastOpen, setPastOpen] = useState(false);
  const [showsOpen, setShowsOpen] = useState(false); // Past shows
  const [show, setShow] = useState<HostShow | null>(null); // the one whose sheet is open
  const id = host.id;
  const page = useLoad<HostPage>(`host|${id}`, () => api.authed<HostPage>('GET', `/hosts/${id}`));
  const events = useLoad<HostEvents>(`events|${id}`, () => api.authed<HostEvents>('GET', `/hosts/${id}/events`).then((r) => (setPulled(false), setRetrying(false), r)));
  const shows = useLoad<HostShows>(`shows|${id}`, () => api.authed<HostShows>('GET', `/hosts/${id}/shows`));
  const stats = useLoad<HostStats>(`stats|${id}`, () => api.authed<HostStats>('GET', `/hosts/${id}/stats`));
  const team = useLoad<TeamList>(`team|${id}`, () => api.authed<TeamList>('GET', `/hosts/${id}/team`));
  const refunds = useLoad<RefundAsk[]>(`asks|${id}|`, () => api.authed<RefundAsk[]>('GET', `/hosts/${id}/refund-requests`));
  const money = useHostMoney(id); // read again on focus by itself
  const { reload: reloadPage } = page; // the tick beside the name
  const { reload: reloadEvents } = events;
  const { reload: reloadShows } = shows;
  const { reload: reloadStats } = stats;
  const { reload: reloadTeam } = team;
  const { reload: reloadRefunds } = refunds;
  const again = useCallback(() => {
    reloadPage();
    reloadEvents();
    reloadShows();
    reloadStats();
    reloadTeam();
    reloadRefunds();
  }, [reloadPage, reloadEvents, reloadShows, reloadStats, reloadTeam, reloadRefunds]);
  const seen = useRef(false);
  // Back from the editor or the door, its changes show; the first view is the load itself. While it's open, the app
  // coming back to the front reads it again, and so does a push that opens it (onPick).
  useFocusEffect(
    useCallback(() => {
      if (seen.current) again();
      seen.current = true;
      const front = AppState.addEventListener('change', (st) => st === 'active' && again());
      const off = onPick(again);
      return () => {
        front.remove();
        off();
      };
    }, [again]),
  );
  const reloadAll = () => {
    again();
    money.reload();
  };
  const retry = () => {
    setRetrying(true);
    reloadAll();
  };

  const now = Date.now();
  const d = events.data;
  const rows = d ? [...d.upcoming, ...d.past] : [];
  const sec = sections(rows.filter((e): e is Listed => !!e.startsAt), now);
  const waiting = asks({ readyPaise: money.data?.readyPaise, held: moneyHeld(page.data?.ownership, now)?.payouts, invites: team.data?.invites ?? [], me });
  const toAnswer = refunds.data ? hostRefunds(refunds.data) : 0;
  // The widgets on the home and lock screens show the same (src/widgets.ts), as of when the events came.
  const payout = waiting.some((a) => a.key === 'payout');
  const at = events.asOf;
  useEffect(() => {
    if (d && at) sawHost(id, d, at, { asks: refunds.data, payout, money: money.data });
  }, [id, d, at, refunds.data, payout, money.data]);
  const st = stats.data;
  const series: Series[] =
    st && anySales(st.days)
      ? [
          { id: 'sold', title: 'Tickets sold', days: st.days.map((x) => ({ day: x.day, count: x.tickets })), show: short },
          { id: 'earned', title: 'Earned', days: st.days.map((x) => ({ day: x.day, count: x.earningsPaise })), show: rupees },
        ]
      : [];
  const { missing, upcoming: on, past: wasOn, first: showsFirst } = showsOn(shows, d);
  // Any load that failed (Needs you would be quietly short without money or team): offline says so with the oldest
  // answer's time; any other error says it couldn't load.
  const broken = [events, ...(missing ? [] : [shows]), stats, money, team, refunds].filter((l) => l.error);
  const offline = broken.some((l) => l.status === 0);
  const oldest = broken.reduce<Date | null>((at, l) => (l.asOf && (!at || l.asOf < at) ? l.asOf : at), null);

  const showRows = on.length > 0 && (
    <>
      <Heading title="Shows you’re on" first={showsFirst} />
      <View style={s.rows}>
        {on.map((x) => (
          <Line key={x.eventId} title={x.title} sub={showLine(x, now)} onPress={() => setShow(x)}>
            <Chevron down={false} />
          </Line>
        ))}
      </View>
    </>
  );

  return (
    <View style={ui.page}>
      <Glow tint={host.bg} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + space.big }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={pulled}
            onRefresh={() => {
              setPulled(true);
              reloadAll();
              void refreshMe();
            }}
            tintColor={color.secondary}
          />
        }
      >
        <View style={s.head}>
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
          <Pressable onPress={() => router.push('/new')} accessibilityRole="button" style={({ pressed }) => pressed && ui.pressed}>
            <Glass style={s.newEvent}>
              <Text style={s.buttonText}>New event</Text>
            </Glass>
          </Pressable>
        </View>
        <PushAsk />

        {!d && events.error ? (
          <Failed title="Couldn’t load your events" onRetry={retry} />
        ) : !d || retrying || (noEvents(d) && shows.loading && !shows.data) ? ( // no event of its own: whether shows come first isn't known yet
          <Skeletons />
        ) : (
          <>
            {broken.length > 0 &&
              (offline ? <NoSignal asOf={oldest} /> : <Failed title="Couldn’t load your events" line={oldest ? `As of ${clock(oldest)}` : ''} onRetry={retry} />)}

            {sec.tonight.map((g, gi) => (
              <Fragment key={g.word}>
                <Heading title={g.word} first={gi === 0} />
                <View style={s.tonight}>
                  {g.events.map((e) => (
                    <Tonight key={e.id} event={e} hostId={id} now={now} />
                  ))}
                </View>
              </Fragment>
            ))}

            {showsFirst && showRows}

            {st && !showsFirst && (
              <>
                <Heading title="This week" first={!sec.tonight.length} />
                <View style={s.grid}>
                  <View style={s.cell}>
                    <Stat value={short(st.week.tickets)} label="Sold" change={<ChangePill now={st.week.tickets} last={st.lastWeek.tickets} />} />
                  </View>
                  <View style={s.cell}>
                    <Stat
                      value={rupees(st.week.earningsPaise)}
                      label="Earned"
                      change={<ChangePill now={st.week.earningsPaise} last={st.lastWeek.earningsPaise} />}
                    />
                  </View>
                </View>
                <Charts series={series} />
              </>
            )}

            {(toAnswer > 0 || waiting.length > 0) && (
              <>
                <Heading title="Needs you" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.asks}>
                  {toAnswer > 0 && (
                    <PagePill count={short(toAnswer)} label={plural(toAnswer, 'refund request')} onPress={() => router.push({ pathname: '/refund', params: { host: id } })} />
                  )}
                  {waiting.map((a) => (
                    <PagePill key={a.key} count={short(a.n)} label={a.what} onPress={() => router.push(ASK_TO[a.key])} />
                  ))}
                </ScrollView>
              </>
            )}

            {!showsFirst && (
              <>
                <Heading title="Coming up" />
                {sec.coming.length === 0 && <Text style={s.empty}>Nothing coming up yet</Text>}
                <View style={s.rows}>
                  {sec.coming.map((e) => (
                    <Line key={e.id} title={e.title} sub={soldLine(e)} onPress={e.status === 'cancelled' ? undefined : () => open(e.id)}>
                      {(e.soldDays ?? []).length > 0 && <Sparkline days={(e.soldDays ?? []).map((count, i) => ({ day: String(i), count }))} />}
                    </Line>
                  ))}
                </View>
                {showRows}
              </>
            )}

            {d.drafts.length > 0 && (
              <>
                <Heading title="Drafts" />
                <View style={s.rows}>
                  {d.drafts.map((e) => (
                    <Line key={e.id} title={e.title} sub={draftLine(e.startsAt)} onPress={() => edit(e.id)} spoken="Continue">
                      <Glass style={s.continue}>
                        <Text style={s.buttonText}>Continue</Text>
                      </Glass>
                    </Line>
                  ))}
                </View>
              </>
            )}

            {(sec.past.length > 0 || wasOn.length > 0) && (
              <>
                <Heading title="Past" />
                <View style={s.rows}>
                  {sec.past.length > 0 && (
                    <Line title="Past events" sub={pastLine(sec.past)} onPress={() => setPastOpen((o) => !o)} open={pastOpen}>
                      <Chevron down={pastOpen} />
                    </Line>
                  )}
                  {pastOpen && sec.past.map((e) => <Line key={e.id} title={e.title} sub={soldLine(e)} />)}
                  {wasOn.length > 0 && (
                    <Line title="Past shows" sub={pastLine(wasOn, 'show')} onPress={() => setShowsOpen((o) => !o)} open={showsOpen}>
                      <Chevron down={showsOpen} />
                    </Line>
                  )}
                  {showsOpen && wasOn.map((x) => <Line key={x.eventId} title={x.title} sub={showLine(x, now)} />)}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>
      {show && <ShowSheet hostId={id} show={asRead(on, show)} onClose={() => setShow(null)} onChanged={reloadShows} />}
    </View>
  );
}

// A section heading: 40 above, 24 for the first under the header.
function Heading({ title, first = false }: { title: string; first?: boolean }) {
  return (
    <Text style={[ui.h2, first && s.first]} accessibilityRole="header">
      {title}
    </Text>
  );
}

// An open event's door: who's in of whom, the bar, Scan and Find someone.
function Tonight({ event: e, hostId, now }: { event: Listed; hostId: string; now: number }) {
  const of = doorOf(e);
  const scan = (find: boolean) => router.push({ pathname: '/scan', params: { hostId, eventId: e.id, title: e.title, ...(find ? { find: '1' } : {}) } });
  return (
    <View>
      <Pressable onPress={() => open(e.id)} accessibilityRole="button" accessibilityLabel={`${e.title}, ${doorLine(e.startsAt, now)}`} style={({ pressed }) => [s.tonightHead, pressed && ui.pressed]}>
        <Text style={s.tonightTitle} numberOfLines={2}>
          {e.title}
        </Text>
        <Text style={s.sub}>
          <Figures>{doorLine(e.startsAt, now)}</Figures>
        </Text>
      </Pressable>
      <View style={s.door}>
        <Stat value={String(e.checkedIn)} label={<Figures>{`In of ${of}`}</Figures>} />
      </View>
      {of > 0 && (
        <View style={s.track} accessible accessibilityRole="image" accessibilityLabel={`${e.checkedIn} of ${of} checked in`}>
          <View style={[s.fill, { width: `${Math.min(100, (e.checkedIn / of) * 100)}%` }]} />
        </View>
      )}
      <View style={s.buttons}>
        <DoorButton label="Scan" icon={SCAN} onPress={() => scan(false)} />
        <DoorButton label="Find someone" icon={FIND} onPress={() => scan(true)} />
      </View>
    </View>
  );
}

function DoorButton({ label, icon, onPress }: { label: string; icon: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => pressed && ui.pressed}>
      <Glass style={s.doorButton}>
        <Image source={icon} style={s.doorIcon} />
        <Text style={s.buttonText}>{label}</Text>
      </Glass>
    </Pressable>
  );
}

// An open row: its title, its line in figures, and what sits at its end (Continue, a >, later a sparkline).
function Line({
  title,
  sub,
  onPress,
  open,
  spoken,
  children,
}: {
  title: string;
  sub: string;
  onPress?: () => void;
  open?: boolean;
  spoken?: string;
  children?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${title}, ${sub}${spoken ? `. ${spoken}` : ''}`}
      accessibilityState={open === undefined ? undefined : { expanded: open }}
      style={({ pressed }) => [s.row, pressed && ui.pressed]}
    >
      <View style={s.rowText}>
        <Text style={s.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={s.sub} numberOfLines={1}>
          <Figures>{sub}</Figures>
        </Text>
      </View>
      {children}
    </Pressable>
  );
}

function Chevron({ down }: { down: boolean }) {
  return <Image source={CHEVRON} style={[s.chevron, down && s.turned]} />;
}

// EventsLoading: This week's two numbers, the chart, Coming up's rows, as soft blocks.
function Skeletons() {
  const { width } = useWindowDimensions();
  return (
    <Loading label="Loading your events">
      <Heading title="This week" first />
      <View style={s.grid}>
        <View style={[s.cell, s.skCell]}>
          <Skeleton width={64} height={40} />
          <Skeleton width={96} height={14} />
        </View>
        <View style={[s.cell, s.skCell]}>
          <Skeleton width={88} height={40} />
          <Skeleton width={108} height={14} />
        </View>
      </View>
      <Skeleton width={width - 2 * layout.side - 32} height={214} style={s.skChart} />
      <Heading title="Coming up" />
      <View style={s.rows}>
        {[
          [160, 120],
          [132, 128],
          [176, 112],
        ].map(([a, b]) => (
          <View key={a} style={s.row}>
            <View style={[s.rowText, s.skCell]}>
              <Skeleton width={a!} height={16} />
              <Skeleton width={b!} height={12} />
            </View>
            <Skeleton width={72} height={28} />
          </View>
        ))}
      </View>
    </Loading>
  );
}

const AVATAR = 40;
const s = StyleSheet.create({
  head: { marginHorizontal: layout.side, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  switcher: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontFamily: font.title, fontSize: 17 },
  hostName: { flexShrink: 1, fontFamily: font.title, fontSize: 24, lineHeight: 30, color: color.text },
  caret: { width: 12, height: 12, tintColor: color.secondary },
  newEvent: { height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', overflow: 'hidden' },
  buttonText: { fontFamily: font.label, fontSize: 14, color: color.text },
  first: { marginTop: layout.block },
  tonight: { marginHorizontal: layout.side, gap: layout.block },
  tonightHead: { gap: 2 },
  tonightTitle: { fontFamily: font.title, fontSize: 20, lineHeight: 26, color: color.text },
  door: { marginTop: 16 },
  track: { marginTop: 12, height: 6, borderRadius: 3, backgroundColor: color.track, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: color.accent },
  buttons: { marginTop: 16, flexDirection: 'row', gap: space.small },
  doorButton: { height: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: space.small, overflow: 'hidden' },
  doorIcon: { width: 18, height: 18, tintColor: color.text },
  grid: { marginHorizontal: layout.side, flexDirection: 'row', columnGap: 16 },
  cell: { flex: 1 },
  asks: { paddingHorizontal: layout.side, gap: space.small },
  empty: { marginHorizontal: layout.side, fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  rows: { gap: layout.block },
  row: { paddingHorizontal: layout.side, minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  sub: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  continue: { height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', overflow: 'hidden' },
  chevron: { width: 16, height: 16, tintColor: color.secondary },
  turned: { transform: [{ rotate: '90deg' }] },
  skCell: { gap: 10 },
  skChart: { marginTop: layout.block, marginHorizontal: layout.side, borderRadius: layout.corner },
});
