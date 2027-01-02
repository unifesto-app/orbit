// The events under Home's stack (APP54 S19): the next one from each of your hosts, as three posters with one in front, and one
// event a day after tonight. A tap brings a poster forward, and so does its row's own button for a screen reader.
import { formatPrice } from '@orbit/contract';
import { alpha, palette } from '@orbit/tokens';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ageTag, type Event, type Host } from '../events';
import { passNote } from '../labels';
import { Button } from '../look/Button';
import { time } from '../look/motion';
import { SHADE } from '../look/Pass';
import { Photo, type Picture } from '../look/Photo';
import { corner, gap, grownBy } from '../look/sizes';
import { T } from '../look/T';
import { hidePick, needsAccount, tapSave, useSaved } from '../session';
import { bookAction, eventStatus, isNews, seatsLine } from '../status';
import { useLargeText, useMove } from '../useLayout';

import { Aside, type RowAct } from './Aside';
import { pictureOf, tappedOf } from './EventPass';
import { Section } from './Section';
import { dateOf } from './sections';
import { clock, startWords } from './words';

const LINE = alpha(palette.stone, 0.22);
const posterOf = (e: Event, host: Host): Picture => ({ source: (e.poster.source as { uri?: string }).uri ? e.poster.source : null, shape: 'tall', initials: host.initials });
const open = (e: Event) => router.push(`/event/${e.slug}`);
const newsOf = (e: Event, now: number) => {
  const st = eventStatus(e, now);
  return passNote({ age: ageTag(e), seats: seatsLine(e, st), status: isNews(st) ? st.short : undefined });
};

/** Who it's from, and the city too when it isn't near them. */
const byOf = (e: Event, host: Host) => [host.name, !e.near && e.city].filter(Boolean).join(', ');

/** The one button: book it, or its page when there's nothing to book. */
function Go({ event: e, now }: { event: Event; now: number }) {
  const act = bookAction(eventStatus(e, now), !e.pricePaise);
  const label = !act.can ? 'See it' : act.label === 'Book ticket' ? 'Book' : act.label;
  return <Button label={label} says={`${label}, ${e.title}`} main onPress={() => (act.can ? needsAccount(() => router.push(`/book/${e.slug}`), { verb: 'book', ...tappedOf(e) }) : open(e))} />;
}

type Row = { event: Event; host: Host };

/** `across`: on a tablet the posters stand side by side, each over its own words, and none is in front. */
export function Nights({ nights, now, width, across }: { nights: readonly Row[]; now: number; width: number; across: boolean }) {
  const title = `Next from your ${nights.length > 1 ? 'hosts' : 'host'}`;
  if (nights.length === 1) return <Section title={title}><One {...nights[0]!} now={now} /></Section>;
  return (
    <Section title={title}>
      {across ? <Across nights={nights} now={now} width={width} /> : <Posters nights={nights} now={now} width={width} />}
    </Section>
  );
}

function One({ event: e, host, now }: Row & { now: number }) {
  const large = useLargeText();
  return (
    <View style={[styles.one, large && styles.column]}>
      <Pressable onPress={() => open(e)} accessible={false}>
        <Photo picture={posterOf(e, host)} shape="tall" style={styles.onePoster} />
      </Pressable>
      <View style={!large && styles.grow}>
        <Pressable onPress={() => open(e)} accessibilityRole="button">
          <T size="big" line={1.08} numberOfLines={4}>
            {e.title}
          </T>
          <T strong style={styles.when}>
            {startWords(Date.parse(e.startsAt), now)}
          </T>
          <T quiet style={styles.by}>{[byOf(e, host), newsOf(e, now)].filter(Boolean).join(', ')}</T>
        </Pressable>
        <View style={styles.go}>
          <Go event={e} now={now} />
        </View>
      </View>
    </View>
  );
}

const FRONT = 206;
const BACK = 170;

function Posters({ nights, now, width }: { nights: readonly Row[]; now: number; width: number }) {
  const [front, setFront] = useState(0);
  const n = nights.length;
  const at = Math.min(front, n - 1);
  return (
    <>
      <View style={styles.posters}>
        {nights.map((r, i) => (
          <Poster key={r.event.id} {...r} place={((i - at + n) % n) as 0 | 1 | 2} width={width} onPress={() => (i === at ? open(r.event) : setFront(i))} />
        ))}
      </View>
      <View style={styles.rows}>
        {nights.map((r, i) => (
          <NightRow key={r.event.id} {...r} now={now} front={i === at} onFront={() => setFront(i)} />
        ))}
      </View>
    </>
  );
}

// In front, or behind it at the right or the left: smaller, its foot where the front one's is, and darker.
function Poster({ event: e, host, place, width, onPress }: Row & { place: 0 | 1 | 2; width: number; onPress: () => void }) {
  const move = useMove();
  const [side] = useState(() => new Animated.Value(place === 2 ? -1 : place));
  const [back] = useState(() => new Animated.Value(place ? 1 : 0));
  useEffect(() => {
    move(side, place === 2 ? -1 : place, time.move);
    move(back, place ? 1 : 0, time.move);
  }, [back, move, place, side]);
  const out = Math.min(150, (width - BACK) / 2); // a side one reaches the section's edge
  return (
    <Animated.View
      style={[
        styles.poster,
        {
          left: (width - FRONT) / 2, zIndex: 3 - place,
          transform: [{ translateX: side.interpolate({ inputRange: [-1, 0, 1], outputRange: [-out, 0, out] }) }, { scale: back.interpolate({ inputRange: [0, 1], outputRange: [1, BACK / FRONT] }) }],
        },
      ]}>
      <Pressable onPress={onPress} accessible={false}>
        <Photo picture={posterOf(e, host)} shape="tall" style={styles.posterArt} />
        <Animated.View style={[styles.darker, { opacity: back.interpolate({ inputRange: [0, 1], outputRange: [0, 0.38] }) }]} />
      </Pressable>
    </Animated.View>
  );
}

function NightRow({ event: e, host, now, front, onFront }: Row & { now: number; front: boolean; onFront: () => void }) {
  const large = useLargeText();
  const news = newsOf(e, now);
  const [day, hour] = startWords(Date.parse(e.startsAt), now).match(/^(.*?),? (\d+(?::\d+)? [AP]M)$/)!.slice(1) as [string, string];
  return (
    <View style={[styles.row, large && styles.column]}>
      <Pressable onPress={front ? () => open(e) : onFront} accessibilityRole="button" accessibilityHint={front ? 'Opens it' : 'Brings its poster forward'} style={!large && styles.grow} accessibilityLabel={[e.title, byOf(e, host), `${day} ${hour}`, news].filter(Boolean).join(', ')}>
        <T size="name" numberOfLines={2}>
          {e.title}
        </T>
        <T size="small" line={1.4} quiet numberOfLines={1} style={styles.by}>
          {byOf(e, host)}
        </T>
        {front && (
          <T size="small" line={1.4}>
            {startWords(Date.parse(e.startsAt), now)}
          </T>
        )}
        {news !== undefined && (
          <T size="small" line={1.4} quiet>
            {news}
          </T>
        )}
      </Pressable>
      {front ? (
        <Go event={e} now={now} />
      ) : (
        <T strong line={1.2} quiet style={!large && styles.right} accessible={false} importantForAccessibility="no">
          {large ? `${day}, ${hour}` : `${day}\n${hour}`}
        </T>
      )}
    </View>
  );
}

function Across({ nights, now, width }: { nights: readonly Row[]; now: number; width: number }) {
  const each = Math.floor((width - 3 * gap.part) / 4);
  return (
    <View style={styles.across}>
      {nights.map(({ event: e, host }) => (
        <Pressable key={e.id} onPress={() => open(e)} accessibilityRole="button" style={({ pressed }) => [{ width: each }, pressed && styles.pressed]}>
          <Photo picture={posterOf(e, host)} shape="tall" />
          <T size="name" numberOfLines={2} style={styles.under}>
            {e.title}
          </T>
          <T size="small" line={1.4} quiet numberOfLines={1} style={styles.by}>
            {byOf(e, host)}
          </T>
          <T size="small" line={1.4}>
            {startWords(Date.parse(e.startsAt), now)}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

/** One event a day, as rows under a line each. `city`: the page is about everywhere, so each says its city. `hides`: they can
 * say one isn't for them, which is while For you this week is on for them. */
export function Days({ title, days, now, city, hides, all }: { title: string; days: readonly Row[]; now: number; city: boolean; hides: boolean; all: { label: string; onPress: () => void } }) {
  return (
    <Section title={title}>
      <View style={styles.days}>
        {days.map((r) => (
          <Day key={r.event.id} {...r} now={now} city={city} hides={hides} />
        ))}
      </View>
      <View style={styles.all}>
        <Button {...all} />
      </View>
    </Section>
  );
}

function Day({ event: e, host, now, city, hides }: Row & { now: number; city: boolean; hides: boolean }) {
  const saved = useSaved(e.id);
  const acts: RowAct[] = [
    { label: saved ? 'Saved' : 'Save', aside: saved ? 'Saved' : 'Save', onPress: () => tapSave(e.id, !saved, false, tappedOf(e)) },
    ...(hides
      ? [
          { label: 'Not for me', aside: 'Not\nfor me', onPress: () => hidePick('events', e.id, { text: 'You won’t see this one' }) },
          { label: `Hide ${host.name}`, onPress: () => hidePick('hosts', host.id, { text: 'Hidden from Home', small: host.name }) },
        ]
      : []),
  ];
  const large = useLargeText();
  const grown = grownBy(useWindowDimensions().fontScale);
  const at = Date.parse(e.startsAt);
  const date = dateOf(at, now);
  const news = newsOf(e, now);
  const where = `${clock(at)}, ${city && e.city ? e.city : e.area}`;
  const what = [formatPrice(e.pricePaise), news && news[0]!.toLowerCase() + news.slice(1)].filter(Boolean).join(', ');
  const picture = pictureOf(e, host);
  const day = (
    <View style={{ width: 52 + Math.round(12 * grown) }}>
      <T size="title" line={1}>
        {date.big}
      </T>
      <T size="small" line={1.2} quiet style={styles.by}>
        {date.small}
      </T>
    </View>
  );
  const photo = (
    <View style={styles.photo}>
      <Photo picture={picture} style={picture.shape === 'tall' && picture.source ? styles.tall : styles.wide} shape={picture.source ? picture.shape : 'wide'} mark={40} />
    </View>
  );
  return (
    <Aside acts={acts}>
      {({ onLongPress, a11y }) => (
        <Pressable onPress={() => open(e)} onLongPress={onLongPress} {...a11y} accessibilityRole="button" accessibilityLabel={`${date.whole}, ${e.title}, ${where}, ${what}`} style={({ pressed }) => [styles.day, pressed && styles.pressed]}>
          <View style={styles.dayLine}>
            {day}
            {large && <View style={styles.grow} />}
            {!large && <DayWords title={e.title} where={where} what={what} />}
            {photo}
          </View>
          {large && <DayWords title={e.title} where={where} what={what} />}
        </Pressable>
      )}
    </Aside>
  );
}
const DayWords = ({ title, where, what }: { title: string; where: string; what: string }) => (
  <View style={styles.words}>
    <T size="name" line={1.12} numberOfLines={3}>
      {title}
    </T>
    <T size="small" line={1.4} quiet style={styles.by}>
      {where}
    </T>
    <T size="small" line={1.4}>{what}</T>
  </View>
);

const styles = StyleSheet.create({
  grow: { flex: 1 },
  column: { flexDirection: 'column', alignItems: 'flex-start' },
  one: { flexDirection: 'row', alignItems: 'flex-end', gap: gap.part },
  onePoster: { width: BACK },
  when: { marginTop: gap.small },
  by: { marginTop: gap.hair },
  go: { marginTop: gap.block, alignItems: 'flex-start' },
  posters: { height: Math.round((FRONT * 4) / 3), isolation: 'isolate' },
  poster: { position: 'absolute', bottom: 0, width: FRONT, transformOrigin: 'bottom', borderRadius: corner.photo, boxShadow: `0px 16px 36px ${alpha(SHADE, 0.55)}` },
  posterArt: { width: FRONT },
  darker: { ...StyleSheet.absoluteFill, borderRadius: corner.photo, backgroundColor: '#000' },
  rows: { marginTop: gap.wide },
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: gap.part, paddingVertical: gap.part, borderTopWidth: 1, borderTopColor: LINE },
  right: { textAlign: 'right' },
  across: { flexDirection: 'row', alignItems: 'flex-start', gap: gap.part },
  under: { marginTop: gap.row },
  days: { borderBottomWidth: 1, borderBottomColor: LINE },
  day: { paddingVertical: gap.part, borderTopWidth: 1, borderTopColor: LINE, gap: gap.row },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: gap.part },
  words: { flexGrow: 1, flexShrink: 1 },
  photo: { width: 96, alignItems: 'flex-end' },
  wide: { width: 96 },
  tall: { width: 54 },
  all: { marginTop: gap.wide, alignItems: 'flex-start' },
  pressed: { opacity: 0.7 },
});
