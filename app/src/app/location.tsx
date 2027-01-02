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
import { FindingActs, findingSays, useFinding } from '../location/Finding';
import { boxRoom, First, nowSays, PAD, Twelve } from '../location/First';
import { Found } from '../location/Found';
import { forgetOpener, openedFrom } from '../location/open';
import { useWhatsOn } from '../location/whatsOn';
import { useKeyboard } from '../look/Bar';
import { Round } from '../look/Button';
import { Grow } from '../look/Grow';
import { time } from '../look/motion';
import { fade, gap, TAP } from '../look/sizes';
import { T } from '../look/T';
import { holdPlace, letPlaceGo, setPlace, usePlace } from '../place';
import { useLessMotion, useMove } from '../useLayout';

const FOUND_MS = 900;

export default function Location() {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { host, lift, onLayout } = useKeyboard();
  const place = usePlace();
  const on = useWhatsOn();
  const navigation = useNavigation();
  const [from] = useState(openedFrom);
  useEffect(forgetOpener, []);
  // The pages have the new place once the panel's gone, whether it was picked or found.
  useEffect(() => {
    holdPlace();
    return letPlaceGo;
  }, []);
  const [open, setOpen] = useState(true);
  const [every, setEvery] = useState(() => opensWide(width));
  const [typing, setTyping] = useState(false);
  const [slides, setSlides] = useState(false); // the twelve go up from where they were, as the box is first tapped
  const [query, setQuery] = useState('');
  const [tall, setTall] = useState<number>();
  const box = useRef<ComponentRef<typeof TextInput>>(null);

  const finding = useFinding();
  const { now, find } = finding;
  const shut = () => {
    finding.stop();
    Keyboard.dismiss();
    setOpen(false);
  };
  // They've gone to pick for themselves, where nothing says it's looking and there's no Stop: a place found now would take
  // the panel from under their finger.
  const onward = () => now !== 'ask' && now !== 'off' && finding.stop(); // those two keep their words
  const pick = (c: City) => {
    setPlace(placeOf(c));
    shut();
  };
  const mine = cityOf(place);
  const marked = (c: City) => c === mine && (place?.source === 'pick' || now === 'found');
  // Found: said for a moment, and then it closes by itself.
  useEffect(() => {
    if (now !== 'found') return;
    const t = setTimeout(() => setOpen(false), FOUND_MS);
    return () => clearTimeout(t);
  }, [now]);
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
              onward();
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
                  onAll={() => (onward(), setEvery(true))}
                  says={findingSays(now)}
                  marked={marked}
                  act={<FindingActs {...finding} />}
                />
              </View>
            </ScrollView>
          )}
          {view === 'twelve' && (
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.twelve, { paddingBottom: room }]}>
              <Twelve on={on} marked={marked} onPick={pick} onAll={() => (setEvery(true), box.current?.blur())} />
            </ScrollView>
          )}
          {view === 'every' && <Every on={on} mine={mine} tall={height - edges.top - edges.bottom} wide={wide > 600} short={up} onPick={pick} />}
          {view === 'finds' && <Found query={query} hits={hits} on={on} room={room} onPick={pick} />}
          {(view === 'twelve' || view === 'finds') && <Shade />}
        </Arrive>
        {view !== 'first' && <Head place={place} still={still || tall === undefined} />}
        <View style={styles.right}>
          {/* A wide window opens on every city, where the button that finds you isn't. */}
          {view === 'every' && opensWide(width) && <Round icon="locate" label="Use my current location" onPress={() => (box.current?.blur(), setEvery(false), void find())} />}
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

const UNDER = '#1d1c25';
const styles = StyleSheet.create({
  screen: { flex: 1 },
  measure: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
  fill: { flex: 1 },
  twelve: { paddingTop: 84, paddingHorizontal: PAD.side, alignItems: 'flex-start' },
  cover: { position: 'absolute', left: 0, right: 0, top: 0, height: 86, pointerEvents: 'none', backgroundImage: `linear-gradient(180deg, ${fade(UNDER, 1, 0, (t) => `${74 + t * 12}px`, 4)})` },
  head: { marginTop: PAD.top, height: TAP, marginLeft: PAD.side, marginRight: PAD.side + TAP + gap.part, flexDirection: 'row', alignItems: 'center', gap: gap.row, transformOrigin: 'left center' },
  name: { flexShrink: 1 },
  right: { position: 'absolute', top: PAD.top, right: PAD.side, flexDirection: 'row', gap: gap.small },
});
