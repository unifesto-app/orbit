// Today, the venue's day at the counter (Play Partner's "New look" boards NewMain, NewDeskToday, NewTodayNew,
// NewTodayLoading, NewTodayOffline and NewTodayFailed, approved 23 Dec 2026; plan NB28 PLAY7):
// - Free now per kind and Open till, each a number with its label after it.
// - Orbit speaks up 15 minutes after a booking starts with nobody checked in: Release it (the booker is told, no
//   refund) or Wait. Release is a tap, never automatic.
// - Next up, with Week (app/week.tsx) at its right: bookings starting in the next two hours, soonest first, as open rows
//   with a dot (amber when late) and Check in by hand. A Check in that didn't reach Orbit keeps its row, with the amber line under it.
// - Walk-ins, a row per kind with − and +, and Block time.
// - The day's bars, the one carded graph: a card per kind in a swipe rail, a bar a step filled from the bottom with
//   booked, walk-ins, blocked and free; the line is now; tap a bar to read that time.
// - A new venue's first day (nothing on it yet): "Nothing booked yet", no nudge, no bars.
// The words name the things (PCs, pitches, courts), never "stations".
import { OrbitSays, Said } from '@orbit/mobile/orbitSays';
import { Figures, GraphCard, Section as Heading, Stat, styles as parts } from '@orbit/mobile/parts';
import { Failed, FailedLine, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { BAR, GAP, useTabBarScroll } from '@orbit/mobile/tabBar';
import { color, figures, font, space, stoneAt } from '@orbit/mobile/theme';
import { alpha, functional, palette } from '@orbit/tokens';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AppState, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type Claim, type StationType, type Venue, MIN, due, nextUp, noShow, nothingBooked, numbers, steps, taken, timeLabel } from '../../station/day';
import { PushAsk } from '../../push';
import { blank } from '../../station/live';
import { useStation, useToday } from '../../station/state';
import { ARCHIVED } from '../../station/seats';
import { whyNot } from '../../station/venue';
import { figs, Pill, Round, Section, Top, whatFigs } from '../../station/ui';
import { first, range, what } from '../../station/words';

const HATCH = require('../../../assets/tabs/hatch.png');
// The board's glow from the top: Iris at 28%, 8% halfway, gone by 360.
const GLOW = `linear-gradient(180deg, ${alpha(palette.iris, 0.28)} 0%, ${alpha(palette.iris, 0.08)} 50%, ${alpha(palette.iris, 0)} 100%)`;
const RAIL = 12; // the gap between the day's cards
const DOT = { in: { backgroundColor: color.accent }, soon: { borderWidth: 1.5, borderColor: color.accent }, late: { backgroundColor: functional.amber } } as const;
type RowSaid = { key: string; line: string } | null;
// The day is the API's: fetched again every 30 seconds while Today is open, when the app comes back to the front, and on
// a pull. A failed fetch keeps the last good day on screen under No signal and its time.
export default function Today() {
  const { today, load, seat, seats, setSeat, role } = useStation();
  const { reload } = load;
  // A booking's push opens Today on its venue (src/links.ts tapHref, `ask` new each time): that seat, read fresh even if Today is up.
  const { host, ask } = useLocalSearchParams<{ host?: string; ask?: string }>();
  useEffect(() => {
    if (!host) return;
    if (seats.some((x) => x.hostId === host)) setSeat(host);
    reload();
  }, [host, ask]); // eslint-disable-line react-hooks/exhaustive-deps -- once per push, not on every seat list
  useFocusEffect(
    useCallback(() => {
      reload(); // back on Today: fresh at once (useLoad drops an answer still on its way)
      const tick = setInterval(reload, 30_000);
      const front = AppState.addEventListener('change', (s) => s === 'active' && reload());
      return () => {
        clearInterval(tick);
        front.remove();
      };
    }, [reload]),
  );
  // The pull's spinner, and Try again's skeleton, stay until the fetch settles: each answer is a new day or a new error.
  const [pulling, setPulling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    setPulling(false);
    setRetrying(false);
  }, [load.data, load.error]);
  const retry = () => (setRetrying(true), reload());
  const insets = useSafeAreaInsets();
  const onScroll = useTabBarScroll();
  // What went wrong, said once: No signal over the last good day; else why it couldn't load.
  const trouble = !load.error ? null : today && (load.status === 0 || load.status >= 500) ? <NoSignal asOf={load.asOf} /> : <Failed title="Couldn’t load today" line={whyNot(load)} onRetry={retry} />;
  return (
    <View style={parts.page}>
      <View pointerEvents="none" style={[styles.glow, { backgroundImage: GLOW }]} />
      <ScrollView
        // An Admin's Scan sits over the Inbox (_layout.tsx): the last card scrolls clear of it too.
        contentContainerStyle={{ paddingBottom: insets.bottom + space.big + (role === 'admin' ? GAP + BAR : 0) }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => (setPulling(true), reload())} tintColor={color.secondary} />}
      >
        <Top venue={today?.venue ?? blank(seat!)} caret={role !== 'desk' || seats.length > 1} />
        <PushAsk />
        {seat?.status === 'archived' ? (
          // The API refuses every write on an archived venue: nothing to run here till it's restored.
          <OrbitSays text={ARCHIVED} />
        ) : today && !retrying ? (
          // Keyed by venue and opening, so a Wait, a row kept after Check in or a picked bar never carries over.
          <Day key={`${today.venue.id}:${today.hours.day}`} trouble={trouble} />
        ) : load.error && !retrying ? (
          <>
            {trouble}
            {load.status !== 404 && <WeekRow />}
          </>
        ) : (
          <Skeletons />
        )}
      </ScrollView>
    </View>
  );
}

// The way into the Week (PLAY15), for an Admin or Desk: beside Next up, or on its own row when Today has no Next up.
const WeekPill = () => <Pill label="Week" onPress={() => router.push('/week')} />;
const WeekRow = () => (
  <View style={styles.blockRow}>
    <WeekPill />
  </View>
);

function Skeletons() {
  return (
    <Loading label="Loading today">
      <View style={styles.numbers}>
        {[[48, 120], [40, 116], [44, 128], [72, 104]].map(([a, b], i) => (
          <View key={i} style={[styles.number, styles.skNum]}>
            <Skeleton width={a} height={40} />
            <Skeleton width={b} height={14} />
          </View>
        ))}
      </View>
      <Heading title="Next up" />
      <View style={styles.rows}>
        {[[120, 172], [112, 160], [128, 150]].map(([a, b], i) => (
          <View key={i} style={styles.row}>
            <View style={[styles.grow, styles.skLines]}>
              <Skeleton width={a} height={16} />
              <Skeleton width={b} height={12} />
            </View>
            <Skeleton width={96} height={40} round />
          </View>
        ))}
      </View>
    </Loading>
  );
}

function Day({ trouble }: { trouble: ReactNode }) {
  const { venue: v, claims, now, hours: h, release, closed, said } = useToday();
  const [waited, setWaited] = useState<ReadonlySet<string>>(new Set());
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set()); // checked in or released here: their rows stay to say so
  const touch = (id: string) => setTouched((s) => new Set(s).add(id));
  const quiet = nothingBooked(claims);
  const late = quiet ? undefined : noShow(v, claims, now, h.state === 'open', waited);
  const working = !closed && v.types.length > 0;
  // A refusal for a row (Check in or Release, a −) stays under that row while the row is there; any other (the walk-in
  // sheet's, or one whose row has gone) shows here.
  const rowSaid =
    working && said && (claims.some((c) => said.key === `claim:${c.id}`) || v.types.some((t) => said.key === `free:${t.id}`)) ? said : null;
  return (
    <>
      {trouble}
      {said && !rowSaid && <OrbitSays text={said.line} />}
      {v.types.length > 0 && (
        <View style={styles.numbers}>
          {numbers(v, claims, h, now).map((n, i) => (
            <View key={i} style={styles.number}>
              <Stat value={n.value} label={<Figures>{n.label}</Figures>} />
            </View>
          ))}
        </View>
      )}
      {closed ? <OrbitSays text="Closed today. Nothing to run at the counter." /> : v.types.length === 0 && <OrbitSays text="No stations set up yet. An Admin adds them in Venue." />}
      {late && (
        <NoShow
          claim={late}
          onWait={() => setWaited((s) => new Set(s).add(late.id))}
          onRelease={() => {
            release(late.id);
            touch(late.id);
          }}
        />
      )}
      {!working && <WeekRow />}
      {working && (
        <>
          <NextUp touched={touched} onTouch={touch} quiet={quiet} failed={rowSaid} />
          <WalkIns failed={rowSaid} />
          {!quiet && <TheDay />}
        </>
      )}
    </>
  );
}

// Orbit's nudge, its Wait and Release inside the bubble. A second Release while the first is on its way is dropped by
// the state's send.
function NoShow({ claim: c, onWait, onRelease }: { claim: Claim; onWait: () => void; onRelease: () => void }) {
  const { venue: v, now } = useToday();
  const mins = Math.round((now - c.start) / MIN);
  return (
    <View style={styles.nudge}>
      <Said>
        <Text style={styles.nudgeTitle}>{first(c.who)} hasn’t come</Text>
        <Text style={styles.nudgeText}>
          {whatFigs(what(v, c), c.count)} from {figs(`${timeLabel(c.start).slice(0, -3)} · ${mins} min late`)}. Release frees {c.count > 1 ? 'them' : 'it'}, with no refund.
        </Text>
        <View style={styles.answers}>
          <Pill label="Wait" onPress={onWait} />
          <Pill label="Release" onPress={onRelease} />
        </View>
      </Said>
    </View>
  );
}

function NextUp({ touched, onTouch, quiet, failed }: { touched: ReadonlySet<string>; onTouch: (id: string) => void; quiet: boolean; failed: RowSaid }) {
  const { venue: v, claims, now, hours: h, checkIn, busy } = useToday();
  const rows = nextUp(claims, now, Math.max(now, h.opens), touched);
  return (
    <>
      <Section title="Next up" aside="Next two hours" right={<WeekPill />} />
      <View style={styles.rows}>
        {rows.length === 0 && <Text style={styles.empty}>{quiet ? 'Nothing booked yet' : h.state === 'after' ? 'That’s the day done.' : 'Nobody’s due in the next two hours.'}</Text>}
        {rows.map((c) => {
          const d = due(c, now);
          const key = `claim:${c.id}`;
          return (
            <View key={c.id} style={styles.row}>
              <View style={styles.grow}>
                <Text style={styles.name}>{c.who}</Text>
                <View style={styles.sline}>
                  <View style={[styles.dot, DOT[d.dot]]} />
                  <Text style={[styles.meta, styles.grow]}>{whatFigs(what(v, c), c.count)} · {figs(`${range(c.start, c.end)} · ${d.line}`)}</Text>
                </View>
                {failed?.key === key && <FailedLine>{failed.line}</FailedLine>}
              </View>
              {d.check && (
                <Pill
                  label={busy.has(key) ? 'Checking in…' : 'Check in'}
                  disabled={busy.has(key)}
                  onPress={() => {
                    checkIn(c.id);
                    onTouch(c.id);
                  }}
                />
              )}
            </View>
          );
        })}
      </View>
    </>
  );
}

// A row per kind: − frees one walk-in early, + opens the walk-in sheet. Block time opens it as a block, on the first
// kind; the sheet picks another.
function WalkIns({ failed }: { failed: RowSaid }) {
  const { venue: v, claims, now, freeOne, busy } = useToday();
  return (
    <>
      <Section title="Walk-ins" />
      <View style={styles.walkins}>
        {v.types.map((t) => {
          const n = taken(claims, t, now).walkin;
          return (
            <View key={t.id}>
              <View style={styles.row}>
                <Text style={[styles.name, styles.grow]}>{t.name}</Text>
                <Round glyph="−" label={`Free a ${t.unit[0]} early`} disabled={!n || busy.has(`free:${t.id}`)} onPress={() => freeOne(t.id)} />
                <Text style={styles.count}>{n}</Text>
                <Round glyph="+" label={`Add a walk-in on ${t.name}`} onPress={() => router.push({ pathname: '/walkin', params: { type: t.id } })} />
              </View>
              {failed?.key === `free:${t.id}` && <FailedLine>{failed.line}</FailedLine>}
            </View>
          );
        })}
      </View>
      <View style={styles.blockRow}>
        <Pill label="Block time" onPress={() => router.push({ pathname: '/walkin', params: { type: v.types[0]!.id, mode: 'block' } })} />
      </View>
    </>
  );
}

// The day: a card per kind in a swipe rail, the dots under it saying which.
function TheDay() {
  const { venue: v } = useToday();
  const { width } = useWindowDimensions();
  const card = v.types.length > 1 ? width - 72 : width - 40; // 318 on a 390 phone: the next card peeks; one kind fills the width
  const [at, setAt] = useState(0);
  return (
    <>
      <Section title="The day" />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={card + RAIL}
        decelerationRate="fast"
        contentContainerStyle={styles.rail}
        accessibilityLabel="The day by kind, swipe for more"
        onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / (card + RAIL)))}
        scrollEventThrottle={32}
      >
        {v.types.map((t) => (
          <View key={`${v.id}:${t.id}`} style={{ width: card }}>
            <DayCard t={t} />
          </View>
        ))}
      </ScrollView>
      {v.types.length > 1 && (
        <View style={styles.dots}>
          {v.types.map((t, i) => (
            <View key={t.id} style={[styles.pager, i === at && styles.pagerOn]} />
          ))}
        </View>
      )}
    </>
  );
}

function Cell({ kind, style }: { kind: 'booking' | 'walkin' | 'block' | 'free'; style?: object }) {
  return <View style={[styles.cell, styles[kind], style]}>{kind === 'block' && <Image source={HATCH} resizeMode="repeat" style={StyleSheet.absoluteFill} />}</View>;
}

function DayCard({ t }: { t: StationType }) {
  const { venue: v, claims, now, hours: h } = useToday();
  const [sel, setSel] = useState<number>();
  const [width, setWidth] = useState(0);
  const at = steps(v, t, h.day);
  const step = t.step * MIN;
  const span = at.length * step;
  const open = h.state === 'open';
  const r = taken(claims, t, sel ?? (open ? now : at[0]!));
  const read = [r.booking && `${r.booking} booked`, r.walkin && `${r.walkin} walk-in${r.walkin > 1 ? 's' : ''}`, r.block && `${r.block} blocked`, `${r.free} free`].filter(Boolean).join(' · ');
  const ticks = [];
  for (let hr = v.open[0]; hr < v.open[1]; hr += 3) ticks.push(hr);
  return (
    <GraphCard>
      <View style={styles.card}>
        <Text style={styles.name}>{t.name}</Text>
        <View style={styles.strip} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {at.map((s) => {
            const n = taken(claims, t, s <= now && now < s + step ? now : s); // the step we're in reads as it is now
            // One cell a station while they fit the strip; more than 16, each kind as its share of the bar.
            const kinds = (['booking', 'walkin', 'block', 'free'] as const).map((k) => [k, n[k]] as const).filter(([, c]) => c > 0);
            const cells = t.count > 16 ? kinds : kinds.flatMap(([k, c]) => Array.from({ length: c }, () => [k, 1] as const));
            return (
              <Pressable
                key={s}
                onPress={() => setSel(sel === s ? undefined : s)}
                accessibilityRole="button"
                accessibilityLabel={`${timeLabel(s)}: ${n.booking} booked, ${n.walkin} walk-in, ${n.block} blocked, ${n.free} free`}
                style={[styles.col, s + step <= now && styles.past, sel === s && styles.sel]}
              >
                {cells.map(([k, c], i) => (
                  <Cell key={i} kind={k} style={{ flex: c }} />
                ))}
              </Pressable>
            );
          })}
          {open && width > 0 && <View pointerEvents="none" style={[styles.nowline, { left: (width * (now - at[0]!)) / span - 1 }]} />}
        </View>
        <View style={styles.axis}>
          {width > 0 &&
            ticks.map((hr, i) => (
              <Text key={hr} style={[styles.tick, i === 0 ? { left: 0, textAlign: 'left' } : { left: (width * (hr - v.open[0])) / (v.open[1] - v.open[0]) - 24 }]}>
                {timeLabel(h.day + hr * 60 * MIN).replace(':00', '')}
              </Text>
            ))}
        </View>
        <Text style={styles.meta}>
          <Text style={styles.readAt}>{sel !== undefined ? figs(`At ${timeLabel(sel)}`) : open ? 'Now' : figs(`At ${timeLabel(at[0]!)}`)}</Text> · {figs(read)}
        </Text>
        <View style={styles.legend}>
          {(['booking', 'walkin', 'block', 'free'] as const).map((k) => (
            <View key={k} style={styles.key}>
              <Cell kind={k} style={styles.swatch} />
              <Text style={styles.keyText}>{{ booking: 'Booked', walkin: 'Walk-in', block: 'Blocked', free: 'Free' }[k]}</Text>
            </View>
          ))}
        </View>
      </View>
    </GraphCard>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
  grow: { flex: 1, minWidth: 0 },
  numbers: { marginTop: space.big, marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.big, columnGap: 16 },
  number: { width: '46%', flexGrow: 1 },
  skNum: { gap: 10 },
  skLines: { gap: space.small },
  nudge: { marginTop: 32, marginHorizontal: 20 },
  nudgeTitle: { fontFamily: font.title, fontSize: 15, lineHeight: 20, color: color.text },
  nudgeText: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.text },
  answers: { marginTop: 4, flexDirection: 'row', gap: space.small },
  rows: { marginHorizontal: 20, gap: 20 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  meta: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  empty: { fontFamily: font.text, fontSize: 14, lineHeight: 20, color: color.secondary },
  sline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  walkins: { marginHorizontal: 20, gap: 16 },
  count: { minWidth: 22, textAlign: 'center', ...figures, fontSize: 17, color: color.text },
  blockRow: { marginTop: 20, marginHorizontal: 20, flexDirection: 'row' },
  rail: { paddingHorizontal: 20, gap: RAIL },
  dots: { marginTop: space.small, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  pager: { width: 6, height: 6, borderRadius: 3, backgroundColor: stoneAt(0.24) },
  pagerOn: { width: 18, backgroundColor: color.text },
  card: { gap: 12 },
  strip: { height: 72, flexDirection: 'row', gap: 1.5 },
  col: { flex: 1, flexDirection: 'column-reverse', gap: 1.5, borderRadius: 2 },
  past: { opacity: 0.45 },
  sel: { outlineWidth: 1, outlineColor: color.text, outlineOffset: 1 },
  cell: { flex: 1, minHeight: 2, borderRadius: 1.5, overflow: 'hidden' },
  booking: { backgroundColor: color.accent },
  walkin: { backgroundColor: stoneAt(0.62) },
  block: { backgroundColor: stoneAt(0.08) },
  free: { backgroundColor: stoneAt(0.07), borderWidth: StyleSheet.hairlineWidth, borderColor: stoneAt(0.16) },
  nowline: { position: 'absolute', top: -6, bottom: -6, width: 2, borderRadius: 1, backgroundColor: color.text },
  axis: { height: 14, marginTop: -4 },
  tick: { ...figures, position: 'absolute', top: 0, width: 48, textAlign: 'center', fontSize: 11, lineHeight: 14, color: color.secondary },
  readAt: { fontFamily: font.medium, color: color.text },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { flex: 0, width: 10, height: 10, borderRadius: 2 },
  keyText: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, color: color.secondary },
});
