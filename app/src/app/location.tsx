// Location (APP55, docs/design/app/location): a panel that grows out of what opened it, over the page. The place now, finding
// you, the twelve biggest cities, every other one, and a box that finds a city by its name, an area or its state. A city
// tapped is the place at once, and the panel goes back into the button, which says it.
import type { City } from '@orbit/contract';
import { palette } from '@orbit/tokens';
import { router, useNavigation } from 'expo-router';
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Platform, ScrollView, StyleSheet, type TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Place } from '../home/layout';
import { Icon } from '../icons';
import { Box, Shade } from '../location/Box';
import { opensWide, panelEdges, panelWidth, placeOf } from '../location/cities';
import { Every } from '../location/Every';
import { cityOf, findCities } from '../location/find';
import { boxRoom, First, nowSays, PAD, Twelve } from '../location/First';
import { Found } from '../location/Found';
import { forgetOpener, openedFrom } from '../location/open';
import { useWhatsOn } from '../location/whatsOn';
import { useKeyboard } from '../look/Bar';
import { Button, Round } from '../look/Button';
import { Grow } from '../look/Grow';
import { time } from '../look/motion';
import { fade, gap, TAP } from '../look/sizes';
import { T } from '../look/T';
import { Blocked, locate, locationStatus, setPlace, usePlace } from '../place';
import { useLessMotion, useMove } from '../useLayout';

export default function Location() {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { host, lift, onLayout } = useKeyboard();
  const place = usePlace();
  const on = useWhatsOn();
  const navigation = useNavigation();
  const [from] = useState(openedFrom);
  useEffect(forgetOpener, []);
  const [open, setOpen] = useState(true);
  const [every, setEvery] = useState(() => opensWide(width));
  const [typing, setTyping] = useState(false);
  const [slides, setSlides] = useState(false); // the twelve go up from where they were, as the box is first tapped
  const [query, setQuery] = useState('');
  const [tall, setTall] = useState<number>();
  const box = useRef<ComponentRef<typeof TextInput>>(null);

  const { status, find, stop } = useFind();
  const shut = () => {
    stop();
    Keyboard.dismiss();
    setOpen(false);
  };
  const choose = (next: Place) => {
    setPlace(next);
    shut();
  };
  const pick = (c: City) => choose(placeOf(c));
  const mine = cityOf(place);
  const still = useLessMotion();

  const finds = query.trim() !== '';
  const hits = finds ? findCities(query, on) : [];
  const up = lift !== undefined;
  // The keyboard put away with nothing typed: the box lets go of it too, and what was there is back.
  const was = useRef(up);
  useEffect(() => {
    if (was.current && !up && !finds) box.current?.blur();
    was.current = up;
  }, [finds, up]);

  // This screen and no other: a push may have opened one over it as it closed. Without `target` the top one would go.
  const gone = () => (navigation.canGoBack() ? navigation.dispatch({ type: 'GO_BACK', target: navigation.getState()?.key }) : router.replace('/'));

  const edges = panelEdges(width, insets, Platform.OS === 'ios');
  // What it shows: the twelve under the place, or under its name alone while the box has the keyboard, every city, or finds.
  const view = finds ? 'finds' : every ? 'every' : typing ? 'twelve' : 'first';
  const room = boxRoom(fontScale);
  const wide = panelWidth(width);
  return (
    <View style={styles.screen}>
      <View ref={host} onLayout={onLayout} style={styles.measure} />
      <Grow
        from={from}
        seed={from?.face?.(place)}
        width={wide}
        height={finds || every || up ? height : tall}
        edges={{ ...edges, bottom: up ? lift + edges.side : edges.bottom }}
        ms={typing ? time.step : time.move}
        open={open}
        onShut={shut}
        onGone={gone}
        foot={(cut) => (
          <Box
            at={box}
            shade={cut && view === 'first'}
            value={query}
            onChange={(now) => {
              setQuery(now);
              setSlides(false);
            }}
            onFocus={() => {
              setSlides(view === 'first');
              setTyping(true);
            }}
            onBlur={() => setTyping(false)}
            onReturn={() => hits[0] && pick(hits[0].city)}
          />
        )}>
        <Arrive key={view} still={still || tall === undefined || view === 'first'} slides={slides && view === 'twelve'}>
          {view === 'first' && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View onLayout={(e) => setTall(Math.ceil(e.nativeEvent.layout.height))}>
                <First
                  place={place}
                  on={on}
                  onPick={pick}
                  onAll={() => setEvery(true)}
                  act={
                    <>
                      <Button main label={status === 'locating' ? 'Locating…' : 'Use my current location'} disabled={status === 'locating'} onPress={() => void find((name) => choose({ ...name, source: 'gps', nearAreas: [] }))} />
                      {status === 'failed' && (
                        <T accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failed}>
                          Couldn’t find where you are. Try again, or pick your city.
                        </T>
                      )}
                    </>
                  }
                />
              </View>
            </ScrollView>
          )}
          {view === 'twelve' && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.twelve, { paddingBottom: room }]}>
              <Twelve on={on} marked={(c) => place?.source === 'pick' && c === mine} onPick={pick} onAll={() => (setEvery(true), box.current?.blur())} />
            </ScrollView>
          )}
          {view === 'every' && <Every on={on} mine={mine} tall={height - edges.top - edges.bottom} wide={wide > 600} short={up} onPick={pick} />}
          {view === 'finds' && <Found query={query} hits={hits} on={on} room={room} onPick={pick} />}
          {(view === 'twelve' || view === 'finds') && <Shade />}
        </Arrive>
        {view !== 'first' && <Head place={place} still={still || tall === undefined} />}
        <View style={styles.right}>
          {/* A wide window opens on every city, where the button that finds you isn't. */}
          {view === 'every' && opensWide(width) && <Round icon="locate" label="Use my current location" onPress={() => (setEvery(false), void find((name) => choose({ ...name, source: 'gps', nearAreas: [] })))} />}
          <Round icon="close" label="Close" onPress={shut} />
        </View>
      </Grow>
    </View>
  );
}

// The place's name alone, over a list that goes dark under it. It folds into that from the big one.
function Head({ place, still }: { place: Place | null; still: boolean }) {
  const move = useMove();
  const [folded] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => move(folded, 1, time.change), [folded, move]);
  return (
    <View style={styles.cover}>
      <Animated.View style={[styles.head, { transform: [{ translateY: folded.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] }) }, { scale: folded.interpolate({ inputRange: [0, 1], outputRange: [1 / FOLD, 1] }) }] }]}>
        {place && <Icon name="pin" size={20} color={palette.lilac} />}
        <T size="name" line={1.04} numberOfLines={1} accessibilityRole="header" style={styles.name}>
          {nowSays(place).big}
        </T>
      </Animated.View>
    </View>
  );
}

const FOLD = 0.62; // the small name's size against the big one's

// What comes in when the panel shows something else: up a little as it fades in. `still`: it's there already, as it is with
// less motion. `slides`: it's what was there, going up to its new place.
const RISE = 20;
const SLIDE = 82;
function Arrive({ still, slides, children }: { still: boolean; slides: boolean; children: ReactNode }) {
  const move = useMove();
  const [there] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => move(there, 1, time.move), [move, there]);
  const [rise] = useState(slides ? SLIDE : RISE);
  const [lit] = useState(slides);
  return <Animated.View style={[styles.fill, { opacity: lit ? 1 : there, transform: [{ translateY: there.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }] }]}>{children}</Animated.View>;
}

// Finding where the phone is. An answer that comes after it's been stopped, or after the panel has gone, is let go.
function useFind() {
  const [status, setStatus] = useState<'idle' | 'locating' | 'failed'>('idle');
  const turn = useRef(0);
  const stop = () => {
    turn.current++;
    setStatus('idle');
  };
  useEffect(() => () => void turn.current++, []);
  // Allowed already: find it now. Not yet, or blocked: Orbit's sheet says why first (src/app/allow.tsx).
  const allow = (kind: 'location' | 'location-off') => {
    stop();
    router.navigate({ pathname: '/allow', params: { kind, from: 'location' } });
  };
  const find = async (onFound: (name: Awaited<ReturnType<typeof locate>>) => void) => {
    const mine = ++turn.current;
    const late = () => mine !== turn.current;
    setStatus('locating');
    try {
      const now = await locationStatus();
      if (late()) return;
      if (now !== 'on') return allow(now === 'ask' ? 'location' : 'location-off');
      const name = await locate({ ask: false });
      if (!late()) onFound(name);
    } catch (e) {
      if (late()) return;
      if (e instanceof Blocked) allow('location-off'); // turned off between the two reads
      else setStatus('failed');
    }
  };
  return { status, find, stop };
}

const UNDER = '#1d1c25';
const styles = StyleSheet.create({
  screen: { flex: 1 },
  measure: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  fill: { flex: 1 },
  failed: { marginTop: gap.row },
  twelve: { paddingTop: 84, paddingHorizontal: PAD.side, alignItems: 'flex-start' },
  cover: { position: 'absolute', left: 0, right: 0, top: 0, height: 86, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(UNDER, 1, 0, (t) => `${74 + t * 12}px`, 4)})` },
  head: { marginTop: PAD.top, height: TAP, marginLeft: PAD.side, marginRight: PAD.side + TAP + gap.part, flexDirection: 'row', alignItems: 'center', gap: gap.row, transformOrigin: 'left center' },
  name: { flexShrink: 1 },
  right: { position: 'absolute', top: PAD.top, right: PAD.side, flexDirection: 'row', gap: gap.small },
});
