// Play Partner's Week (PLAY15, Take 21, approved 29 Dec 2026), from Today by an Admin or Desk, for the venue they're on: seven
// days to pick from, and the picked day's bookings, walk-ins and blocks on its own hours. To read only: a tap says who, what
// and when in a sheet. What a day says is station/week.ts; the lanes are the Console's too (contract/src/week.ts).
// - It opens on the week the venue is in, on today (past midnight, still the day that opened).
// - Fetched on opening, on a pull and back to the front. A failed fetch keeps that week under No signal and its time; a
//   week not loaded says it couldn't, never another week's blocks.
// - The seat ending or the venue changing closes it, as the scanner.
import { dayKey, dayWords, hoursLine, hourWord, type Look, mondayOf, nowAt, rangeWords, VenueWeek, type WeekDay } from '@orbit/contract';
import { styles as parts } from '@orbit/mobile/parts';
import { Failed, Loading, NoSignal, Skeleton } from '@orbit/mobile/states';
import { color, font, groundAt, space, stoneAt } from '@orbit/mobile/theme';
import { alpha, palette } from '@orbit/tokens';
import { Redirect, useFocusEffect } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { AppState, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useFresh } from '../hostMoney';
import { CardFace, Circle, ICON } from '../scanner';
import { api } from '../session';
import { readAs, useStation } from '../station/state';
import { close, figs, whatFigs } from '../station/ui';
import { whyNot } from '../station/venue';
import { dayOf, type Drawn, HOUR_PX, linesUnder, type Live, midnight, MOST, namesOf, sevenDays, spanOver, turn, wordsOf } from '../station/week';

const CHEVRON = require('../../assets/tabs/chevron.png');
const HATCH = require('../../assets/tabs/hatch.png');
// Today's glow from the top.
const GLOW = `linear-gradient(180deg, ${alpha(palette.iris, 0.28)} 0%, ${alpha(palette.iris, 0.08)} 50%, ${alpha(palette.iris, 0)} 100%)`;

export default function Week() {
  const { seat, load: day, now } = useStation();
  const [hostId] = useState(seat?.hostId); // the venue it opened on
  const moved = seat?.hostId !== hostId;
  useFocusEffect(
    useCallback(() => {
      if (moved) close();
    }, [moved]),
  );
  const insets = useSafeAreaInsets();
  const [from, setFrom] = useState<string | null>(null); // a week's Monday; null is the one the venue is in now
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<readonly string[]>([]); // the claims in the sheet, read from the day so a fetch redraws them
  const [pulling, setPulling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const week = useFresh<VenueWeek>(hostId && !moved ? `week|${hostId}|${from ?? ''}` : null, () =>
    api.authed<unknown>('GET', `/venues/${hostId}/week${from ? `?from=${from}` : ''}`).then(readAs(VenueWeek, 'a week')),
  );
  const { reload } = week;
  // Kept while another week loads: Today's own day stops being fetched under this screen, so it can be yesterday's.
  const [told, setTold] = useState<string>();
  useEffect(() => {
    if (week.data) setTold(week.data.today);
  }, [week.data]);
  useEffect(() => {
    const front = AppState.addEventListener('change', (s) => s === 'active' && reload());
    return () => front.remove();
  }, [reload]);
  // The spinner and Try again's blocks stay until the fetch settles, as Today's.
  useEffect(() => {
    setPulling(false);
    setRetrying(false);
  }, [week.data, week.error]);
  // The seat may have ended: the day's fetch reads the account again on its 404 (state.tsx).
  const reloadDay = day.reload;
  useEffect(() => {
    if (week.status === 404) reloadDay();
  }, [week.status, week.error, reloadDay]);
  if (!seat) return <Redirect href="/" />;
  if (moved) return null;

  // The API says which day is today; until it has, Today's own day does, then the calendar.
  const today = dayKey(week.data?.today ?? told ?? day.data?.opening.day ?? new Date(now).toISOString());
  const start = from ?? (week.data ? dayKey(week.data.days[0]!.opening.day) : mondayOf(today));
  const { days, on } = sevenDays(start, today, picked);
  const go = (n: number) => {
    setFrom(turn(start, n, today));
    setPicked(null);
    setOpen([]);
    setPulling(false);
    setRetrying(false);
  };
  const live: Live = new Map(week.data?.stations.filter((s) => !s.archived).map((s) => [s.id, s]));
  const d = week.data?.days[days.indexOf(on)];
  const shown = d && dayOf(d, live, now);
  const inSheet = shown?.claims.filter((c) => open.includes(c.id)) ?? [];
  const retry = () => (setRetrying(true), reload());
  const trouble = !week.error ? null : d && (week.status === 0 || week.status >= 500) ? <NoSignal asOf={week.asOf} /> : <Failed title="Couldn’t load this week" line={whyNot(week)} onRetry={retry} />;

  return (
    <View style={parts.page}>
      <View pointerEvents="none" style={[styles.glow, { backgroundImage: GLOW }]} />
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Circle label="Close" onPress={close}>
          <Image source={ICON.close} style={styles.x} />
        </Circle>
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header">
          {rangeWords(days.map((k) => ({ opening: { day: midnight(k) } })))}
        </Text>
        <Circle label="The week before" onPress={() => go(-1)}>
          <Image source={CHEVRON} style={[styles.chevron, styles.back]} />
        </Circle>
        <Circle label="The week after" onPress={() => go(1)}>
          <Image source={CHEVRON} style={styles.chevron} />
        </Circle>
      </View>
      <View style={styles.days}>
        {days.map((k) => (
          <DayButton key={k} at={midnight(k)} today={k === today} on={k === on} onPress={() => (setPicked(k), setOpen([]))} />
        ))}
      </View>
      {/* Keyed by day, so another day starts at its top. */}
      <ScrollView
        key={on}
        contentContainerStyle={{ paddingBottom: insets.bottom + space.big }}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={() => (setPulling(true), reload())} tintColor={color.secondary} />}
      >
        {d && shown && !retrying ? (
          <>
            <View style={styles.head}>
              <Text style={styles.count} accessibilityRole="header">
                {shown.head}
              </Text>
              <Text style={styles.hours}>{figs(hoursLine(d.opening))}</Text>
            </View>
            {trouble}
            {shown.grid && <Grid d={d} grid={shown.grid} live={live} now={now} onOpen={setOpen} />}
          </>
        ) : week.error && !retrying ? (
          trouble
        ) : (
          <Loading label="Loading this week" style={styles.loading}>
            <Skeleton width={140} height={20} />
            {[104, 56, 104].map((h, i) => (
              <View key={i} style={styles.skBlock}>
                <Skeleton width="100%" height={h} />
              </View>
            ))}
          </Loading>
        )}
      </ScrollView>
      {inSheet.length > 0 && (
        <DaySheet title={dayWords(midnight(on))} onClose={() => setOpen([])}>
          {inSheet.map((c) => {
            const w = wordsOf(c, live.get(c.stationId)!, now);
            return (
              <View key={c.id} style={styles.row} accessible>
                <Text style={styles.name}>{w.who}</Text>
                <Text style={styles.line}>
                  {whatFigs(w.what, c.count)} · {figs([w.when, w.stands].filter(Boolean).join(' · '))}
                </Text>
              </View>
            );
          })}
        </DaySheet>
      )}
    </View>
  );
}

function DayButton({ at, today, on, onPress }: { at: string; today: boolean; on: boolean; onPress: () => void }) {
  const [weekday, n] = dayWords(at).split(' ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${dayWords(at)}${today ? ', today' : ''}`}
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [styles.day, on && styles.dayOn, today && styles.dayToday, today && on && styles.dayBoth, pressed && styles.pressed]}
    >
      <Text maxFontSizeMultiplier={1.2} style={[styles.dayNum, today && styles.ink]}>
        {n}
      </Text>
      <Text maxFontSizeMultiplier={1.2} style={[styles.weekday, today && styles.ink]}>
        {weekday}
      </Text>
    </Pressable>
  );
}

function Grid({ d, grid, live, now, onOpen }: { d: WeekDay; grid: { first: number; last: number; drawn: Drawn[] }; live: Live; now: number; onOpen: (ids: string[]) => void }) {
  const line = nowAt(d, grid.first, now);
  return (
    <View style={[styles.grid, { height: (grid.last - grid.first) * HOUR_PX }]}>
      {Array.from({ length: Math.ceil(grid.last - grid.first) }, (_, i) => (
        <View key={i} style={[styles.hour, { top: i * HOUR_PX }]}>
          <Text maxFontSizeMultiplier={1.1} style={styles.hourWord}>
            {figs(hourWord(grid.first + i))}
          </Text>
        </View>
      ))}
      <View style={styles.lanes}>
        {line !== null && (
          <View pointerEvents="none" style={[styles.now, { top: line * HOUR_PX - 1 }]}>
            <View style={styles.nowDot} />
          </View>
        )}
        {grid.drawn.map((b) => (
          <Block key={b.claims[0]!.id} b={b} live={live} now={now} onPress={() => onOpen(b.claims.map((c) => c.id))} />
        ))}
      </View>
    </View>
  );
}

// One claim, or "3 more". Its face says what it is and its words say it too, so nothing hangs on the colour.
function Block({ b, live, now, onPress }: { b: Drawn; live: Live; now: number; onPress: () => void }) {
  const { fontScale } = useWindowDimensions();
  const lines = linesUnder(b.height, fontScale);
  const [c] = b.claims;
  const more = b.claims.length > 1;
  const w = more ? null : wordsOf(c!, live.get(c!.stationId)!, now);
  const names = more ? namesOf(b.claims, live, now) : '';
  const look = w?.look ?? 'more';
  const faint = look === 'released' && styles.faint;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={w ? [w.who, w.what, w.when, w.stands].filter(Boolean).join(', ') : `${b.claims.length} more, ${names}, ${spanOver(b.claims)}`}
      style={({ pressed }) => [
        styles.block,
        { top: b.top * HOUR_PX + 1, height: b.height * HOUR_PX - 3, left: `${(b.lane * 100) / b.lanes}%`, right: `${100 - ((b.lane + 1) * 100) / b.lanes}%` },
        b.lanes > 1 && styles.half,
        EDGE[look],
        lines === 0 && styles.short,
        pressed && styles.pressed,
      ]}
    >
      <View style={[StyleSheet.absoluteFill, FACE[look]]} />
      {(look === 'block' || look === 'event') && <Image source={HATCH} resizeMode="repeat" style={StyleSheet.absoluteFill} />}
      <Text numberOfLines={1} maxFontSizeMultiplier={MOST} style={[styles.who, faint]}>
        {w ? (
          <>
            {lines === 0 && w.flag ? `${w.flag} · ` : ''}
            <Text style={look === 'released' && styles.struck}>{w.who}</Text>
          </>
        ) : (
          `${b.claims.length} more`
        )}
      </Text>
      {lines > 0 && (
        <Text numberOfLines={1} maxFontSizeMultiplier={MOST} style={[styles.what, faint]}>
          {w ? (
            <>
              {w.flag ? `${w.flag} · ` : ''}
              {whatFigs(w.what, c!.count)}
            </>
          ) : (
            names
          )}
        </Text>
      )}
      {lines > 1 && w && (
        <Text numberOfLines={1} maxFontSizeMultiplier={MOST} style={[styles.what, faint]}>
          {figs(w.when)}
        </Text>
      )}
    </Pressable>
  );
}

function DaySheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.dim} onPress={onClose} accessible={false} />
      <View style={styles.sheet} accessibilityViewIsModal>
        <CardFace />
        <View style={styles.grab} />
        <View style={styles.sheetHead}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          <Circle label="Close" onPress={onClose}>
            <Image source={ICON.close} style={styles.x} />
          </Circle>
        </View>
        <ScrollView style={styles.sheetScroll} bounces={false} contentContainerStyle={[styles.rows, { paddingBottom: Math.max(insets.bottom, space.big) + space.small }]}>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

// Booking: Indigo. Held: a dashed edge. Released: an empty face, its name struck through. Walk-in and "3 more": grey. Block
// and event: hatched. Each sits on the ground, so the now line stays behind its words.
const FACE: Record<Look | 'more', { backgroundColor: string } | null> = {
  booking: { backgroundColor: palette.indigo },
  held: null,
  released: null,
  walkin: { backgroundColor: stoneAt(0.2) },
  more: { backgroundColor: stoneAt(0.12) },
  block: { backgroundColor: stoneAt(0.05) },
  event: { backgroundColor: stoneAt(0.05) },
};
const grey = { borderColor: stoneAt(0.24) };
const EDGE: Record<Look | 'more', object> = {
  booking: { borderColor: alpha(palette.lilac, 0.34) },
  held: { borderColor: color.secondary, borderStyle: 'dashed' },
  released: grey,
  walkin: grey,
  more: grey,
  block: grey,
  event: grey,
};

const styles = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
  pressed: { opacity: 0.7 },
  top: { paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, minWidth: 0, marginLeft: 4, fontFamily: font.headline, fontSize: 22, lineHeight: 28, color: color.text },
  x: { width: 14, height: 14, tintColor: color.text },
  chevron: { width: 16, height: 16, tintColor: color.text },
  back: { transform: [{ scaleX: -1 }] },
  days: { marginTop: 24, marginHorizontal: 12, flexDirection: 'row', gap: 2 },
  day: { flex: 1, minWidth: 0, height: 64, borderRadius: 32, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayOn: { backgroundColor: stoneAt(0.16), borderColor: stoneAt(0.4) },
  dayToday: { backgroundColor: color.accent, borderColor: color.accent },
  dayBoth: { borderColor: color.text },
  dayNum: { fontFamily: font.headline, fontSize: 26, lineHeight: 28, color: color.text },
  weekday: { fontFamily: font.label, fontSize: 12, lineHeight: 16, color: color.secondary },
  ink: { color: color.onAccent },
  head: { marginTop: 26, marginHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  count: { fontFamily: font.headline, fontSize: 18, lineHeight: 22, color: color.text },
  hours: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
  loading: { marginTop: 26, marginHorizontal: 20, gap: space.big },
  skBlock: { marginLeft: 56 },
  grid: { marginTop: 20, marginHorizontal: 20 },
  hour: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderTopColor: stoneAt(0.1) },
  hourWord: { marginTop: 6, fontFamily: font.text, fontSize: 12, lineHeight: 16, color: color.secondary },
  lanes: { position: 'absolute', left: 56, right: 0, top: 0, bottom: 0 },
  now: { position: 'absolute', left: -8, right: 0, height: 2, borderRadius: 1, backgroundColor: color.text },
  nowDot: { position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: 4, backgroundColor: color.text },
  block: { position: 'absolute', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, overflow: 'hidden', backgroundColor: color.ground },
  half: { marginRight: 3 }, // the gap between the lanes
  short: { paddingVertical: 0, justifyContent: 'center' },
  who: { fontFamily: font.title, fontSize: 14, lineHeight: 18, color: color.text },
  what: { fontFamily: font.text, fontSize: 12, lineHeight: 16, color: stoneAt(0.86) },
  faint: { color: color.secondary },
  struck: { textDecorationLine: 'line-through' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: groundAt(0.55) },
  sheet: { marginTop: 'auto', maxHeight: '80%', paddingTop: 10, borderTopLeftRadius: 33, borderTopRightRadius: 33, borderTopWidth: 1, borderColor: stoneAt(0.14), overflow: 'hidden' },
  grab: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: stoneAt(0.3) },
  sheetHead: { marginTop: 14, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetTitle: { flex: 1, minWidth: 0, fontFamily: font.headline, fontSize: 20, lineHeight: 26, color: color.text },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  rows: { paddingTop: 16, paddingHorizontal: 20, gap: 20 },
  row: { gap: 2 },
  name: { fontFamily: font.title, fontSize: 16, lineHeight: 22, color: color.text },
  line: { fontFamily: font.text, fontSize: 13, lineHeight: 18, color: color.secondary },
});
