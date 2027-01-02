// The ticket pocket (APP54 S17): what they're going to next, at Home's foot with the tabs over it, and the deck that's pulled
// up from it: the front ticket with its QR, and the rest lying under it. The pocket follows the finger up and a tap opens it
// too; with less motion the deck fades in. At the door the screen is at its brightest for as long as the deck is open.
import { alpha, palette } from '@orbit/tokens';
import { type Href, router, useNavigation } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, PanResponder, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useBright } from '../bright';
import { Round } from '../look/Button';
import { LyingTicket } from '../look/Lying';
import { EASE, time } from '../look/motion';
import { SHADE } from '../look/Pass';
import type { Picture } from '../look/Photo';
import { corner, gap, grownBy, TAP, tone } from '../look/sizes';
import { T } from '../look/T';
import type { Part } from '../look/Ticket';
import { QrCode } from '../qrCode';
import { color } from '../theme';
import { useLessMotion, useMove } from '../useLayout';
import { deckWhen, isAtDoor, type Plan, type pocketOf, startsIn, ticketTone, under } from './plans';

const QR = 248;
const RISE = 212; // how far the deck comes up
const PULL = 40; // drawn up this far and let go, it opens

/** What opens and closes the deck. `up` goes from 0, the pocket at the foot, to 1. */
export function useDeck() {
  const still = useLessMotion();
  const [open, setOpen] = useState(false);
  const [there, setThere] = useState(false); // from the first touch till it's gone again
  const [up] = useState(() => new Animated.Value(0));
  const go = useCallback(
    (to: boolean) => {
      setOpen(to);
      if (to) setThere(true);
      // It fades with less motion too, as drawn; only the rise is left out.
      Animated.timing(up, { toValue: to ? 1 : 0, duration: time.open, easing: Easing.bezier(...EASE), useNativeDriver: true }).start(({ finished }) => finished && !to && setThere(false));
    },
    [up],
  );
  const drag = useMemo(() => {
    const at = (dy: number) => Math.min(1, Math.max(0, -dy / RISE));
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => setThere(true),
      onPanResponderMove: (_, g) => up.setValue(at(g.dy)),
      onPanResponderRelease: (_, g) => go(-g.dy > PULL || g.vy < -0.5),
      onPanResponderTerminate: () => go(false),
    }).panHandlers;
  }, [go, up]);
  return { open, there, up, drag, go, still };
}
type Deck = ReturnType<typeof useDeck>;

/** `away`: the page is scrolled, and the ticket is in the tab bar instead. */
export function Pocket({ says, deck, top, left, right, rail, away, label }: { says: ReturnType<typeof pocketOf>; deck: Deck; top: number; left: number; right: number; rail: boolean; away: boolean; label: string }) {
  const move = useMove();
  const c = tone[says.on];
  const [gone] = useState(() => new Animated.Value(away ? 1 : 0));
  useEffect(() => move(gone, away ? 1 : 0, time.move), [away, gone, move]);
  const night = says.on === 'pearl';
  return (
    <Animated.View
      {...deck.drag}
      pointerEvents={away ? 'none' : 'auto'}
      importantForAccessibility={away || deck.open ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={away || deck.open}
      style={[
        styles.pocket,
        {
          top, left, right, backgroundColor: c.fill,
          opacity: gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: gone.interpolate({ inputRange: [0, 1], outputRange: [0, 120] }) }, { translateY: deck.up.interpolate({ inputRange: [0, 1], outputRange: [0, deck.still ? 0 : -RISE] }) }],
        },
      ]}>
      <Pressable onPress={() => deck.go(true)} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens your tickets" style={[styles.face, rail && styles.faceRail]}>
        <View style={[styles.grabber, { backgroundColor: alpha(c.text, 0.33) }]} />
        <View style={styles.grow}>
          <View style={styles.row}>
            <T strong size={night || rail ? 'name' : 'body'} line={1.2} ink={c.text} numberOfLines={1} style={styles.shrink}>
              {says.big}
            </T>
            {says.time !== undefined && (
              <T size="name" line={1.2} ink={c.text}>
                , {says.time}
              </T>
            )}
            {!rail && says.side !== undefined && (
              <T strong line={1.45} ink={c.text} style={styles.side}>
                {says.side}
              </T>
            )}
          </View>
          {!rail && (
            <T size={night ? 'body' : 'small'} line={1.3} ink={c.soft} numberOfLines={1} style={styles.small}>
              {says.small}
            </T>
          )}
        </View>
        {rail && <T line={1.2} ink={c.soft} numberOfLines={1}>{night ? `${says.side}, ${says.small[0]!.toLowerCase()}${says.small.slice(1)}` : says.small}</T>}
      </Pressable>
    </Animated.View>
  );
}

/** The deck, over the whole page. `pictureOf` and `placeOf` are what the page knows of each. */
export function DeckOver({ plans, deck, now, top, left, width, bottom, pictureOf, placeOf }: { plans: readonly Plan[]; deck: Deck; now: number; top: number; left: number; width: number; bottom: number; pictureOf: (p: Plan) => Picture; placeOf: (p: Plan) => string }) {
  const grown = grownBy(useWindowDimensions().fontScale);
  const front = plans[0]!;
  useBright(deck.open && !!front.qr && isAtDoor(front, now));
  const { open, go } = deck;
  useBackCloses(open, () => go(false));
  const on = ticketTone(front);
  const c = tone[on];
  const show = (to: string) => router.push(to as Href);
  const parts: Part[] = front.qr
    ? [{
        key: 'qr',
        height: 340 + Math.round(10 * grown),
        body: (
          <View style={styles.qr}>
            <View style={styles.box}>
              <QrCode value={front.qr} size={QR + 24} ink={palette.charcoal} />
            </View>
            <View style={styles.ends}>
              <T strong line={1.12} ink={c.text} numberOfLines={1}>{startsIn(front, now)}</T>
              <T strong line={1.12} ink={c.text} numberOfLines={1}>{sideOf(front)}</T>
            </View>
          </View>
        ),
      }]
    : [];
  return (
    <Animated.View accessibilityViewIsModal={open} style={[styles.over, { opacity: deck.up }]} pointerEvents={open ? 'auto' : 'none'}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: top + TAP + 12, paddingLeft: left, paddingBottom: bottom }}>
        <Animated.View style={[styles.deck, { width, transform: [{ translateY: deck.up.interpolate({ inputRange: [0, 1], outputRange: [deck.still ? 0 : RISE, 0] }) }] }]}>
          <Open onPress={() => show(front.href)} label={`${front.title}, ${deckWhen(front, now)}, ${placeOf(front)}. ${startsIn(front, now)}`}>
            <LyingTicket deck picture={pictureOf(front)} name={front.title} when={deckWhen(front, now)} place={placeOf(front)} on={on} width={width} parts={parts} />
          </Open>
          {under(plans, now).map((u) =>
            'more' in u ? (
              <Open key="more" onPress={() => show('/account/tickets')} label={`${u.more} more. ${u.when}. See all`}>
                <LyingTicket picture={pictureOf(u.plan)} name={`${u.more} more`} when={u.when} on="iris" width={width} height={72} end={{ big: 'See all' }} />
              </Open>
            ) : (
              <Open key={u.plan.id} onPress={() => show(u.plan.href)} label={`${u.plan.title}, ${u.when}, ${u.end.big} ${u.end.small}`}>
                <LyingTicket picture={pictureOf(u.plan)} name={u.plan.title} when={u.when} on={ticketTone(u.plan)} width={width} height={72} end={u.end} />
              </Open>
            ),
          )}
        </Animated.View>
      </ScrollView>
      <View style={[styles.head, { top, left, width }]}>
        <T size="title" line={1} accessibilityRole="header">
          Your tickets
        </T>
        <Round icon="close" label="Close" onPress={() => go(false)} />
      </View>
    </Animated.View>
  );
}

const sideOf = (p: Plan) => (p.slot ? `${p.slot.count > 1 ? `${p.slot.count} booked` : 'Booked'}` : `Admits ${p.ticket.team ? 1 : p.ticket.quantity}`);

function Open({ onPress, label, children }: { onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens it" style={({ pressed }) => pressed && styles.pressed}>
      {children}
    </Pressable>
  );
}

/** Android's back button closes what's open over the page before it does anything else, while this page is the one in view. */
export function useBackCloses(open: boolean, close: () => void) {
  const navigation = useNavigation();
  const now = useRef(close);
  useEffect(() => {
    now.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      now.current();
      return true;
    });
    return () => sub.remove();
  }, [navigation, open]);
}

const styles = StyleSheet.create({
  pocket: {
    position: 'absolute', bottom: -RISE, // as it's drawn up it never leaves the foot
    borderTopLeftRadius: corner.pass, borderTopRightRadius: corner.pass, borderCurve: 'continuous',
    boxShadow: `0px -14px 34px ${alpha(SHADE, 0.4)}, inset 0px 1px 0px rgba(255, 255, 255, 0.4)`,
  },
  face: { paddingTop: gap.block, paddingHorizontal: gap.wide, paddingBottom: gap.small, flexDirection: 'row', alignItems: 'flex-start', gap: gap.part, minHeight: 84 },
  faceRail: { paddingTop: 28, alignItems: 'baseline', gap: gap.block },
  grabber: { position: 'absolute', top: 8, left: '50%', width: 36, height: 5, marginLeft: -18, borderRadius: 3 },
  grow: { flex: 1 },
  row: { flexDirection: 'row' },
  shrink: { flexShrink: 1 },
  side: { marginLeft: 'auto', paddingLeft: gap.part },
  small: { marginTop: 2 },
  over: { ...StyleSheet.absoluteFill, backgroundColor: color.ground },
  deck: { gap: gap.small },
  head: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: TAP, backgroundColor: color.ground },
  qr: { alignItems: 'center', gap: gap.row, paddingTop: gap.part, paddingHorizontal: gap.wide },
  box: { borderRadius: corner.qr, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.pearl },
  ends: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', gap: gap.part },
  pressed: { opacity: 0.85 },
});
