// Home (APP54, docs/design/app/home): a stack of passes, each an event in its hour's colour, soonest first, the sections
// under it, and at the foot the pocket with what they're going to next. What it reads is src/home/useHome.ts, what's in the
// stack src/home/passes.ts, and each part has its own file beside them.
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Event } from '../../events';
import { AfterPass, afterTitle } from '../../home/AfterPass';
import { HoldPage } from '../../home/Aside';
import { EventPass } from '../../home/EventPass';
import { ForYou } from '../../home/ForYou';
import { FromOrbit, Mood } from '../../home/FromOrbit';
import { Header, headerHeight } from '../../home/Header';
import { MorePass, moreTitle } from '../../home/MorePass';
import { MeetHost } from '../../home/Hosts';
import { Likes } from '../../home/Likes';
import { Days, Nights } from '../../home/Nights';
import { homeStack, type Item, passHeight } from '../../home/passes';
import { PlanPass } from '../../home/PlanPass';
import { Play } from '../../home/Play';
import { isToday, type Plan, pocketOf } from '../../home/plans';
import { DeckOver, Pocket, useDeck } from '../../home/Pocket';
import { LINE, LoadingPass, SaysLine, SaysPass } from '../../home/Says';
import { Stack } from '../../home/Stack';
import { useHome } from '../../home/useHome';
import { useSections } from '../../home/useSections';
import { dayWord, startWords } from '../../home/words';
import { edge, gap, grownBy, hourOf } from '../../look/sizes';
import { useViewer } from '../../session';
import { slotOf } from '../../slots';
import { type BarTicket, onTabAgain, setBarTicket, useTabBarScroll, useTabBarSmall } from '../../tabBar';
import { color } from '../../theme';
import { useLargeText, useLayout } from '../../useLayout';

const SHORT = 700; // a phone's screen under this has no room for the pocket, so the ticket stands in the tab bar

/** Where things stand on Home: the header, the stack, the columns on a wide tablet, and the pocket at the foot. `line`:
 * something's said over the stack. `held`: there's a ticket, and whether it's the day. */
function useRoom(line: boolean, held: 'day' | 'later' | null) {
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const { width, rail, start, margin, columns } = useLayout();
  const grown = grownBy(fontScale);
  const two = columns === 2;
  const row = insets.top + (rail ? gap.row : Platform.OS === 'android' ? gap.small : gap.hair);
  const head = row + headerHeight(fontScale);
  const inner = width - start - margin;
  const pass = rail ? (two ? Math.min(600, Math.round(inner * 0.54)) : inner) : width - 2 * edge.pass;
  const front = head + gap.row + (line ? LINE : 0) + 20; // the front pass: the two behind stand out over it
  // Under the tabs the bottom safe area has the bar in it, and on the left edge only the phone's own.
  const bar = rail ? height : height - insets.bottom;
  const pocket = held !== null && (rail || height >= SHORT);
  const sill = bar - (rail ? 84 + Math.round(10 * grown) : (held === 'day' ? 81 : 73) + Math.round(16 * grown)); // the pocket's top
  const tall = passHeight({ top: front, foot: pocket ? sill : bar, pocket, grown, beside: two });
  return { rail, two, line: head + gap.row, start, margin, inner, row, head, pass, front, tall, pocket, sill, side: rail ? start : edge.pass, bottom: (pocket ? height - sill : insets.bottom) + gap.apart, over: insets.bottom + gap.block };
}

/** What stands in front of the events: a ticket for today, or last night's. */
type Lead = { plan: Plan; after?: undefined } | { after: NonNullable<ReturnType<typeof useHome>['after']>; plan?: undefined };

const placeOf = (p: Plan) => (p.slot ? [slotOf(p.slot), p.slot.area].join(', ') : p.event.place ? [...new Set([p.event.place.venue, p.event.place.area])].join(', ') : 'Online');

export default function Home() {
  const home = useHome();
  const { after, says, plans, planPicture, planKm, now, place, page, events, everywhere, hostOf, mine, promoted } = home;
  const me = useViewer();
  const large = useLargeText();
  const next = plans[0];
  const today = plans.filter((p) => isToday(p, now));
  const room = useRoom(says !== undefined, next ? (isToday(next, now) ? 'day' : 'later') : null);
  const fold = useTabBarScroll(); // folds the tab bar on the way down
  const folded = useTabBarSmall();
  const top = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const [y] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true, listener: fold }), [fold, y]);
  const under = useMemo(() => y.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: 'clamp' }), [y]);

  // Today's own lead the stack, then last night's to say thanks for. Neither is in it again.
  const ours = new Set(today.flatMap((p) => p.event?.id ?? []));
  const lead: Lead[] = [...today.map((plan) => ({ plan })), ...(after ? [{ after }] : [])];
  const stack: Item<Event, Lead>[] = page.data ? homeStack(lead, events.filter((e) => !ours.has(e.id)), now, promoted) : [];
  const items = stack.map((p) =>
    p.kind === 'lead'
      ? p.lead.plan
        ? { key: p.lead.plan.id, on: hourOf(p.lead.plan.start), says: `${p.lead.plan.title}, ${startWords(p.lead.plan.start, now)}` }
        : { key: `after ${p.lead.after.event.id}`, on: 'over' as const, says: afterTitle(p.lead.after.event) }
      : p.kind === 'event'
        ? { key: p.event.id, on: hourOf(Date.parse(p.event.startsAt)), says: `${p.event.title}, ${startWords(Date.parse(p.event.startsAt), now)}` }
        : { key: `more ${p.day}`, on: 'ink' as const, says: moreTitle(p.rest, now) },
  );
  const size = { width: room.pass, height: room.tall };

  // The pocket at the foot; once the page is scrolled the same ticket is in the tab bar.
  const deck = useDeck();
  const pocket = next && pocketOf(next, now, !page.loading && !stack.length);
  const label = next && pocket && `Your tickets: ${next.title}, ${[pocket.small, pocket.side].filter(Boolean).join(', ')}`;
  useInBar(next && pocket && !room.rail ? { pearl: pocket.on === 'pearl', open: deck.open, beside: !room.pocket, says: label!, ...(room.pocket ? { big: pocket.big, small: large ? dayWord(next.start, now) : pocket.small } : pocket.brief) } : null, deck.go);
  const close = deck.go;
  // The last ticket's over, or they've signed out: there's no deck to be open.
  const held = next !== undefined;
  useEffect(() => {
    if (!held) close(false);
  }, [close, held]);
  useEffect(() => onTabAgain('index', () => (close(false), top.current?.scrollTo({ y: 0 }))), [close, top]);

  // Under the stack, each 112 from the next. On a wide tablet they stand in two columns, the first of them beside the stack.
  const start = (p: (typeof stack)[number]) => (p.kind === 'lead' ? p.lead.plan?.start : Date.parse(p.kind === 'event' ? p.event.startsAt : p.rest[0]!.startsAt));
  const inStack = new Set([...ours, ...stack.flatMap((p) => (p.kind === 'event' ? p.event.id : p.kind === 'more' ? p.rest.map((e) => e.id) : []))]);
  const s = useSections(home, inStack, stack.map(start).find((at) => at !== undefined), room.rail && !room.two ? 4 : 3);
  const width = room.two ? room.inner - room.pass - gap.far : room.inner;
  const bare = stack.length === 0; // nothing's on: the places are a list, to be seen without a scroll
  const meet = s.meet.length > 0 && <MeetHost key={`meet ${place?.area}`} hosts={s.meet} follows={s.follows} first={s.starting} near={!everywhere} now={now} />;
  const play = s.places.length > 0 && <Play key="play" places={s.places} as={room.two || bare ? 'list' : room.rail ? 'across' : 'large'} part={s.part} now={now} fresh={home.freshPlaces} width={width} />;
  const nights = s.nights.length > 0 && <Nights key="nights" nights={s.nights} now={now} width={room.two ? room.pass : width} across={room.rail && !room.two} />;
  const days = s.days.length > 0 && <Days key="days" title={s.daysTitle} days={s.days} now={now} city={everywhere} hides={s.hides} all={{ label: s.seeAll, onPress: () => router.navigate({ pathname: '/search', params: { when: 'all' } }) }} />;
  const forYou = s.forYou.length > 0 && <ForYou key="for you" picks={s.forYou} hidden={s.hidden} gone={s.gone} now={now} onHide={s.hide} onUndo={s.undo} />;
  // As wide as a pass, so it stands out past the section's own edge.
  const likes = s.asks && <View key="likes" style={{ marginHorizontal: room.side - room.start }}><Likes width={room.pass} /></View>;
  const orbit = s.slide && <FromOrbit key="orbit" slide={s.slide} />;
  const mood = s.slide && <Mood key="mood" />;
  const middle = [nights, forYou, likes, orbit, mood];
  const all = page.data ? (s.starting ? [meet, play, ...middle, days] : [play, ...middle, days, meet]).filter(Boolean) : [];
  // The days go beside the stack too, unless nothing else would be under it.
  const alone = !middle.some(Boolean) && (!meet || s.starting);
  const beside = room.two ? all.filter((x) => x === play || (x === days && !alone) || (x === meet && s.starting)) : [];
  const below = all.filter((x) => !beside.includes(x));
  return (
    <HoldPage>
      <View style={styles.screen}>
        <Animated.ScrollView
          ref={top}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          importantForAccessibility={deck.open ? 'no-hide-descendants' : 'auto'}
          contentContainerStyle={{ paddingTop: room.line, paddingBottom: room.bottom }}>
          {says !== undefined && <SaysLine text={says} left={room.start} right={room.margin} />}
          <View style={room.two && { flexDirection: 'row', gap: gap.far }}>
            <View style={{ marginLeft: room.side, width: room.pass }}>
              {stack.length > 0 ? (
                // Another place is another stack, from its first pass.
                <Stack key={`${place?.area} ${place?.city}`} {...size} items={items}>
                  {stack.map((p, i) => {
                    if (p.kind === 'lead') {
                      const { plan, after: last } = p.lead;
                      return plan ? <PlanPass key={plan.id} {...size} plan={plan} picture={planPicture(plan)} km={planKm(plan)} now={now} /> : <AfterPass key={`after ${last.event.id}`} {...size} {...last} now={now} />;
                    }
                    if (p.kind === 'event')
                      return (
                        <EventPass key={p.event.id} {...size} event={p.event} host={hostOf(p.event)} now={now} city={everywhere} ticket={mine.get(p.event.id)?.id} promoted={promoted(p.event)} offline={!!page.offline} quiet={!place} />
                      );
                    const after = stack[i + 1];
                    return <MorePass key={`more ${p.day}`} {...size} rest={p.rest} now={now} after={after?.kind === 'event' ? Date.parse(after.event.startsAt) : undefined} />;
                  })}
                </Stack>
              ) : page.loading && !page.data ? (
                <LoadingPass {...size} />
              ) : (
                <View style={styles.alone}>
                  <SaysPass width={room.pass} {...whyNot(home)} />
                </View>
              )}
              {/* Set in from the pass's own edge, which is nearer the screen's than the page's. */}
              <View style={[styles.sections, { marginHorizontal: room.start - room.side }]}>{below}</View>
            </View>
            {beside.length > 0 && <View style={[styles.sections, styles.beside, { width }]}>{beside}</View>}
          </View>
        </Animated.ScrollView>
        <Header place={place} signedIn={me.signedIn} initial={me.initial} top={room.row} left={room.start} right={room.margin} under={under} covered={deck.open} />
        {next && pocket && room.pocket && <Pocket says={pocket} deck={deck} label={label!} top={room.sill} left={room.side} right={room.rail ? room.margin : room.side} rail={room.rail} away={folded && !deck.there} />}
        {next && deck.there && (
          <DeckOver plans={plans} deck={deck} now={now} top={room.row + 2} left={room.start} width={Math.min(DECK, room.inner)} bottom={room.over} pictureOf={planPicture} placeOf={placeOf} />
        )}
      </View>
    </HoldPage>
  );
}

const DECK = 440; // the opened deck is never wider

// The ticket the tab bar has while this page is there, told only when its words change.
function useInBar(ticket: Omit<BarTicket, 'onPress'> | null, go: (open: boolean) => void) {
  const said = ticket && JSON.stringify(ticket);
  useEffect(() => {
    setBarTicket(said ? { ...(JSON.parse(said) as Omit<BarTicket, 'onPress'>), onPress: () => go(true) } : null);
  }, [go, said]);
  useEffect(() => () => setBarTicket(null), []);
}

// With nothing for the stack: nothing's on anywhere, the phone can't reach Orbit, or Orbit itself is in trouble.
function whyNot({ page, plans }: ReturnType<typeof useHome>) {
  const act = (label: string) => ({ label, onPress: page.reload });
  if (page.data) return { title: 'Nothing’s on yet', line: 'New events show here as soon as a host lists one.', act: act('Look again') };
  if (page.status) return { title: 'Something went wrong on our side', line: 'It isn’t your phone or your signal.', act: act('Try again') };
  const tickets = plans.length ? ` Your ${plans.length > 1 ? 'tickets work' : 'ticket works'} without signal.` : '';
  return { title: 'Can’t reach Orbit', line: `Check your connection.${tickets}`, act: act('Try again') };
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: color.ground }, alone: { paddingTop: 20 }, sections: { marginTop: gap.apart, gap: gap.section }, beside: { marginTop: 20 } });
